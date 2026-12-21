#!/usr/bin/env python3
"""Núcleo do plano executável: validação e simulação sem efeitos colaterais."""

from __future__ import annotations

import hashlib
import json
import shutil
from collections import Counter
from pathlib import Path
from typing import Any

PILOT = Path(__file__).resolve().parents[1]
PHASE_IDS = [f"P{index:02d}" for index in range(10)]
COMMANDS = ["copilot", "claude", "code", "uv", "graphify", "whyloom"]


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def load_context(pilot: Path = PILOT) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any], bytes]:
    plan_path = pilot / "plano-execucao.json"
    raw = plan_path.read_bytes()
    return (
        json.loads(raw),
        load_json(pilot / "tarefas.json"),
        load_json(pilot / "criterios-decisao.json"),
        raw,
    )


def topological_phases(phases: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_id = {phase["id"]: phase for phase in phases}
    remaining = set(by_id)
    ordered: list[dict[str, Any]] = []
    while remaining:
        progressed = False
        for phase_id in PHASE_IDS:
            if phase_id not in remaining:
                continue
            phase = by_id[phase_id]
            if all(dependency not in remaining for dependency in phase["depends_on"]):
                ordered.append(phase)
                remaining.remove(phase_id)
                progressed = True
        if not progressed:
            raise ValueError(f"Ciclo ou dependência inválida: {sorted(remaining)}")
    return ordered


def validate_plan(plan: dict[str, Any], tasks: dict[str, Any], policy: dict[str, Any]) -> list[str]:
    errors: list[str] = []

    def require(condition: bool, message: str) -> None:
        if not condition:
            errors.append(message)

    require(plan.get("kind") == "GraphEngineExecutablePlan", "kind inválido")
    require(plan.get("version") == 1, "version inválida")
    require(plan.get("mode") == "dry-run-only", "Somente dry-run é permitido")
    require(plan.get("real_execution_implemented") is False, "Execução real não pode estar habilitada")
    require(plan.get("baseline_commit") == tasks.get("baseline_commit"), "Commit do plano diverge das tarefas")
    require(plan.get("required_gabarito_status") == "approved", "O plano deve exigir gabaritos aprovados")

    campaign = plan.get("campaign", {})
    conditions = campaign.get("conditions", [])
    harness_ids = campaign.get("official_harnesses", [])
    task_list = tasks.get("tasks", [])
    repeat_count = sum(bool(task.get("repeat_for_stability")) for task in task_list)
    mandatory = len(task_list) * len(conditions) * len(harness_ids)
    stability = repeat_count * len(conditions) * len(harness_ids)
    require(set(conditions) == set(policy.get("approved_conditions", [])), "Condições divergem da política")
    require(harness_ids == policy.get("official_harnesses", []), "Harnesses divergem da política")
    require(campaign.get("mandatory_runs") == mandatory, f"mandatory_runs deve ser {mandatory}")
    require(campaign.get("stability_runs") == stability, f"stability_runs deve ser {stability}")
    require(campaign.get("total_runs") == mandatory + stability, f"total_runs deve ser {mandatory + stability}")
    per_harness = (len(task_list) + repeat_count) * len(conditions)
    require(campaign.get("runs_per_harness") == per_harness, f"runs_per_harness deve ser {per_harness}")
    require(sum(stage.get("runs", 0) for stage in campaign.get("stages", [])) == mandatory + stability, "Soma dos estágios diverge do total")

    harnesses = plan.get("harnesses", [])
    require([item.get("id") for item in harnesses] == harness_ids, "Contratos de harness estão fora de ordem ou incompletos")
    modes = {item.get("id"): item.get("execution_mode") for item in harnesses}
    require(modes.get("vscode-copilot") == "interactive-assisted", "VS Code deve ser interativo-assistido")
    require(modes.get("copilot-cli") == "headless", "Copilot CLI deve ser headless")
    require(modes.get("claude-code") == "headless", "Claude Code deve ser headless")

    retry = plan.get("retry_policy", {})
    require(retry.get("deterministic") == 0, "Retry determinístico global deve ser zero")
    require(retry.get("quality") == 0, "Retry por qualidade deve ser zero")
    require(retry.get("security") == 0, "Retry de segurança deve ser zero")
    require(retry.get("transient") in {0, 1}, "Retry temporário global deve ser zero ou um")
    global_stop = set(plan.get("global_stop", []))
    require("security_violation" in global_stop, "Parada global de segurança ausente")
    require("unapproved_external_call" in global_stop, "Parada para chamada externa ausente")
    require("write_outside_sandbox" in global_stop, "Parada para escrita externa ausente")

    phases = plan.get("phases", [])
    ids = [phase.get("id") for phase in phases]
    require(ids == PHASE_IDS, f"Fases devem ser {PHASE_IDS}")
    ci_ids: list[str] = []
    for phase in phases:
        phase_id = phase.get("id", "<sem-id>")
        for field in ["input", "output", "proof", "stop", "ci"]:
            require(bool(phase.get(field)), f"{phase_id}: {field} não pode ser vazio")
        attempts = phase.get("attempts", {})
        require(attempts.get("deterministic") == 0, f"{phase_id}: retry determinístico proibido")
        require(attempts.get("quality") == 0, f"{phase_id}: retry por qualidade proibido")
        require(attempts.get("transient") in {0, 1}, f"{phase_id}: retry temporário deve ser zero ou um")
        ci_ids.extend(phase.get("ci", []))
    try:
        topological_phases(phases)
    except (KeyError, ValueError) as exc:
        errors.append(str(exc))
    return errors


def dry_run(
    plan: dict[str, Any],
    tasks: dict[str, Any],
    policy: dict[str, Any],
    raw_plan: bytes,
    simulated_passed: list[str] | None = None,
    execution_authorized: bool = False,
    compact: bool = False,
) -> dict[str, Any]:
    errors = validate_plan(plan, tasks, policy)
    if errors:
        raise ValueError("Plano inválido: " + "; ".join(errors))
    simulated = set(simulated_passed or [])
    unknown = simulated - set(PHASE_IDS)
    if unknown:
        raise ValueError(f"Fases simuladas desconhecidas: {sorted(unknown)}")
    approved = tasks.get("gabarito_status") == plan["required_gabarito_status"]
    passed: set[str] = set()
    phase_results: list[dict[str, Any]] = []
    for phase in topological_phases(plan["phases"]):
        phase_id = phase["id"]
        if phase_id in simulated:
            status = "passed-simulated"
            reason = "Transição simulada; não é evidência de execução ou prova real."
            passed.add(phase_id)
        elif not approved:
            status = "blocked"
            reason = "gabarito_status não é approved."
        else:
            missing = [dependency for dependency in phase["depends_on"] if dependency not in passed]
            if missing:
                status = "blocked"
                reason = f"Dependências não concluídas: {missing}."
            elif phase["authorization"] == "pilot-execution" and not execution_authorized:
                status = "blocked"
                reason = "Autorização pilot-execution ausente."
            else:
                status = "ready"
                reason = "Pronto para uma fase real futura; este runner não executa ações."
        if compact:
            view = {"id": phase_id, "status": status, "reason": reason, "dry_run": phase["dry_run"]}
        else:
            view = {
                "id": phase_id,
                "name": phase["name"],
                "status": status,
                "reason": reason,
                "authorization": phase["authorization"],
                "input": phase["input"],
                "output": phase["output"],
                "proof": phase["proof"],
                "commands_planned_not_executed": phase["commands"],
                "attempts": phase["attempts"],
                "stop": phase["stop"],
                "ci": phase["ci"],
                "dry_run": phase["dry_run"],
            }
        phase_results.append(view)
    next_phase = next((phase for phase in phase_results if phase["status"] == "ready"), None)
    return {
        "kind": "GraphEngineDryRun",
        "version": 1,
        "plan_id": plan["plan_id"],
        "mode": "dry-run",
        "real_execution": False,
        "actions_executed": 0,
        "campaign_runs_executed": 0,
        "quality_retries_executed": 0,
        "plan_sha256": hashlib.sha256(raw_plan).hexdigest(),
        "gabarito_status": tasks.get("gabarito_status"),
        "simulated_overrides_used": bool(simulated) or execution_authorized,
        "simulated_passed": sorted(simulated),
        "simulated_execution_authorized": execution_authorized,
        "campaign": plan["campaign"],
        "command_availability_observed_now": {command: shutil.which(command) is not None for command in COMMANDS},
        "status_counts": dict(Counter(phase["status"] for phase in phase_results)),
        "next_action": None if next_phase is None else {"phase": next_phase["id"], "description": next_phase["dry_run"]},
        "phases": phase_results,
        "warning": "Dry-run não instala, não cria arquivos, não chama modelos e não comprova nenhuma fase real.",
    }
