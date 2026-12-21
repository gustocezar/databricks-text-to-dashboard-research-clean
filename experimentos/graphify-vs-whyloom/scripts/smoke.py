#!/usr/bin/env python3
"""Validação e simulação do smoke isolado, sem efeitos colaterais."""

from __future__ import annotations

import hashlib
import shutil
from collections import Counter
from pathlib import Path
from typing import Any

PILOT = Path(__file__).resolve().parents[1]
GATE_IDS = [f"G{index:02d}" for index in range(7)]
HARNESSES = ["copilot-cli", "vscode-copilot", "claude-code"]
CONDITIONS = ["baseline", "graphify", "whyloom"]
FORBIDDEN_KEYS = {"raw_prompt", "raw_response", "access_token", "refresh_token", "client_secret", "sql", "rows", "dataset"}


def walk_keys(value: Any):
    if isinstance(value, dict):
        for key, nested in value.items():
            yield str(key).lower()
            yield from walk_keys(nested)
    elif isinstance(value, list):
        for nested in value:
            yield from walk_keys(nested)


def validate_smoke(smoke: dict[str, Any], tasks: dict[str, Any]) -> list[str]:
    errors: list[str] = []

    def require(condition: bool, message: str) -> None:
        if not condition:
            errors.append(message)

    require(smoke.get("kind") == "GraphEngineSmokePlan", "Smoke: kind inválido")
    require(smoke.get("version") == 1, "Smoke: version inválida")
    require(smoke.get("mode") == "dry-run-only", "Smoke: somente dry-run")
    require(smoke.get("real_execution_implemented") is False, "Smoke: execução real não pode estar habilitada")
    require(smoke.get("campaign_results_allowed") is False, "Smoke não pode gerar resultados de campanha")
    require(smoke.get("required_gabarito_status") == "approved", "Smoke deve exigir gabaritos aprovados")
    retry = smoke.get("retry_policy", {})
    require(retry.get("deterministic") == 0 and retry.get("quality") == 0 and retry.get("security") == 0, "Smoke: retries proibidos divergentes")
    require(retry.get("transient") in {0, 1}, "Smoke: retry temporário deve ser zero ou um")
    stop = set(smoke.get("global_stop", []))
    for event in ["security_violation", "credential_detected", "write_outside_sandbox", "unapproved_external_call", "cleanup_failure"]:
        require(event in stop, f"Smoke: parada global ausente: {event}")

    gates = smoke.get("gates", [])
    require([gate.get("id") for gate in gates] == GATE_IDS, "Smoke: gates devem cobrir G00–G06 em ordem")
    for gate in gates:
        gate_id = gate.get("id", "<sem-id>")
        for field in ["input", "output", "proof", "stop"]:
            require(bool(gate.get(field)), f"Smoke {gate_id}: {field} vazio")
        attempts = gate.get("attempts", {})
        require(attempts.get("deterministic") == 0, f"Smoke {gate_id}: retry determinístico proibido")
        require(attempts.get("quality") == 0, f"Smoke {gate_id}: retry por qualidade proibido")
        require(attempts.get("transient") in {0, 1}, f"Smoke {gate_id}: retry temporário deve ser zero ou um")

    cases = smoke.get("cases", [])
    ids = [case.get("id") for case in cases]
    require(len(cases) == 9, f"Smoke: esperados nove casos; encontrados {len(cases)}")
    require(len(ids) == len(set(ids)), "Smoke: IDs de casos duplicados")
    tuples = [(case.get("harness"), case.get("condition")) for case in cases]
    expected = {(harness, condition) for harness in HARNESSES for condition in CONDITIONS}
    require(set(tuples) == expected and len(tuples) == len(set(tuples)), "Smoke: combinações harness/condição devem ser únicas e completas")
    task_ids = {task.get("id") for task in tasks.get("tasks", [])}
    for case in cases:
        case_id = case.get("id", "<sem-id>")
        harness = case.get("harness")
        condition = case.get("condition")
        task_id = case.get("task_id")
        require(task_id in task_ids, f"Smoke {case_id}: tarefa desconhecida")
        require(case.get("prompt_ref") == f"tarefas.json#{task_id}", f"Smoke {case_id}: prompt_ref divergente")
        expected_mode = "interactive-assisted" if harness == "vscode-copilot" else "headless"
        require(case.get("execution_mode") == expected_mode, f"Smoke {case_id}: modo de execução inválido")
        expected_skill = None if condition == "baseline" else condition
        require(case.get("expected_project_skill") == expected_skill, f"Smoke {case_id}: skill divergente")
        permissions = set(case.get("required_permissions", []))
        require("read-only" in permissions, f"Smoke {case_id}: read-only obrigatório")
        if condition != "baseline":
            require(f"{condition}-read-only-cli" in permissions, f"Smoke {case_id}: CLI candidato sem permissão delimitada")
        if condition == "graphify":
            require(case.get("local_environment", {}).get("GRAPHIFY_BACKEND") == "none", f"Smoke {case_id}: backend Graphify deve ser none")
            require(case.get("local_environment", {}).get("GRAPHIFY_QUERY_LOG_DISABLE") == "1", f"Smoke {case_id}: query log deve estar desativado")
        else:
            require(case.get("local_environment") == {}, f"Smoke {case_id}: ambiente local deve ser vazio")
        require("cleanup_proof" in case.get("output", []), f"Smoke {case_id}: prova de limpeza ausente")
    forbidden = FORBIDDEN_KEYS.intersection(walk_keys(smoke))
    require(not forbidden, f"Smoke: campos de conteúdo bruto proibidos: {sorted(forbidden)}")
    return errors


def smoke_dry_run(
    smoke: dict[str, Any],
    tasks: dict[str, Any],
    raw_smoke: bytes,
    simulated_passed: list[str] | None = None,
    smoke_authorized: bool = False,
    compact: bool = False,
) -> dict[str, Any]:
    errors = validate_smoke(smoke, tasks)
    if errors:
        raise ValueError("Smoke inválido: " + "; ".join(errors))
    simulated = set(simulated_passed or [])
    unknown = simulated - set(GATE_IDS)
    if unknown:
        raise ValueError(f"Gates simulados desconhecidos: {sorted(unknown)}")
    approved = tasks.get("gabarito_status") == smoke["required_gabarito_status"]
    passed: set[str] = set()
    results: list[dict[str, Any]] = []
    for index, gate in enumerate(smoke["gates"]):
        gate_id = gate["id"]
        if gate_id in simulated:
            status = "passed-simulated"
            reason = "Transição simulada; não comprova smoke real."
            passed.add(gate_id)
        elif not approved:
            status = "blocked"
            reason = "gabarito_status não é approved."
        elif index > 0 and GATE_IDS[index - 1] not in passed:
            status = "blocked"
            reason = f"Dependência não concluída: {GATE_IDS[index - 1]}."
        elif gate["authorization"] == "smoke-model-access" and not smoke_authorized:
            status = "blocked"
            reason = "Autorização smoke-model-access ausente."
        else:
            status = "ready"
            reason = "Pronto para gate real futuro; este runner não executa ações."
        view = {"id": gate_id, "status": status, "reason": reason, "dry_run": gate["dry_run"]}
        if not compact:
            view.update({"name": gate["name"], "authorization": gate["authorization"], "input": gate["input"], "output": gate["output"], "proof": gate["proof"], "attempts": gate["attempts"], "stop": gate["stop"]})
        results.append(view)
    next_gate = next((gate for gate in results if gate["status"] == "ready"), None)
    cases = [
        {
            "id": case["id"],
            "harness": case["harness"],
            "condition": case["condition"],
            "task_id": case["task_id"],
            "execution_mode": case["execution_mode"],
            "status": "planned-not-executed",
        }
        for case in smoke["cases"]
    ]
    return {
        "kind": "GraphEngineSmokeDryRun",
        "version": 1,
        "plan_id": smoke["plan_id"],
        "mode": "dry-run",
        "real_execution": False,
        "real_execution_ready": False,
        "actions_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_runs_executed": 0,
        "campaign_results_allowed": False,
        "plan_sha256": hashlib.sha256(raw_smoke).hexdigest(),
        "gabarito_status": tasks.get("gabarito_status"),
        "simulated_overrides_used": bool(simulated) or smoke_authorized,
        "simulated_passed": sorted(simulated),
        "simulated_smoke_authorized": smoke_authorized,
        "command_availability_observed_now": {command: shutil.which(command) is not None for command in ["copilot", "claude", "code", "uv", "graphify", "whyloom"]},
        "status_counts": dict(Counter(gate["status"] for gate in results)),
        "next_action": None if next_gate is None else {"gate": next_gate["id"], "description": next_gate["dry_run"]},
        "gates": results,
        "cases": cases,
        "warning": "Dry-run não instala, não consulta contas, não chama modelos e não comprova nenhum gate real.",
    }
