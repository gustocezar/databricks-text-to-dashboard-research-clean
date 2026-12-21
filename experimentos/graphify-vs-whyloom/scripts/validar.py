#!/usr/bin/env python3
"""Valida invariantes críticos do piloto sem dependências externas.

Os arquivos JSON Schema são os contratos canônicos. Este script complementa sua
revisão com checagens locais de integridade, caminhos, símbolos e segurança;
validar_schemas.py executa a validação JSON Schema 2020-12 completa.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

from campanha import CampaignError, simulate_campaign
from plano import validate_plan
from smoke import validate_smoke

PILOT = Path(__file__).resolve().parents[1]
REPO = PILOT.parents[1]
ERRORS: list[str] = []


def load(relative: str) -> Any:
    path = PILOT / relative
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        ERRORS.append(f"{relative}: leitura/JSON inválido: {exc}")
        return {}


def require(condition: bool, message: str) -> None:
    if not condition:
        ERRORS.append(message)


def walk_keys(value: Any):
    if isinstance(value, dict):
        for key, nested in value.items():
            yield key
            yield from walk_keys(nested)
    elif isinstance(value, list):
        for nested in value:
            yield from walk_keys(nested)


def validate_tasks(task_set: dict[str, Any], memory_ids: set[str]) -> None:
    require(task_set.get("kind") == "GraphEnginePilotTaskSet", "tarefas.json: kind inválido")
    require(task_set.get("version") == 1, "tarefas.json: version inválida")
    require(task_set.get("gabarito_status") in {"verified-not-approved", "approved"}, "Gabaritos devem estar verificados; execução mensurável exige approved")
    require(re.fullmatch(r"[0-9a-f]{40}", task_set.get("baseline_commit", "")) is not None, "baseline_commit inválido")
    tasks = task_set.get("tasks", [])
    require(len(tasks) == 12, f"Esperadas 12 tarefas; encontradas {len(tasks)}")
    ids = [task.get("id") for task in tasks]
    require(len(set(ids)) == len(ids), "IDs de tarefas duplicados")
    require(set(ids) == {f"T{index:02d}" for index in range(1, 13)}, "IDs devem cobrir T01–T12")
    required = {"id", "group", "title", "prompt", "mode", "difficulty", "expected_evidence", "acceptance", "forbidden_errors", "confirmation_tests", "requires_memory", "memory_records", "repeat_for_stability"}
    repeats = []
    for task in tasks:
        task_id = task.get("id", "<sem-id>")
        missing = required - set(task)
        require(not missing, f"{task_id}: campos ausentes {sorted(missing)}")
        require(task.get("mode") in {"code-intelligence", "memory", "hybrid"}, f"{task_id}: mode inválido")
        require(task.get("difficulty") in {"baixa", "media", "alta"}, f"{task_id}: difficulty inválida")
        require(isinstance(task.get("prompt"), str) and len(task["prompt"]) >= 40, f"{task_id}: prompt insuficiente")
        require(bool(task.get("acceptance")), f"{task_id}: acceptance vazio")
        require(bool(task.get("forbidden_errors")), f"{task_id}: forbidden_errors vazio")
        require(bool(task.get("expected_evidence")), f"{task_id}: expected_evidence vazio")
        require(bool(task.get("confirmation_tests")), f"{task_id}: confirmation_tests vazio")
        require(isinstance(task.get("requires_memory"), bool), f"{task_id}: requires_memory deve ser booleano")
        records = task.get("memory_records", [])
        require(all(record in memory_ids for record in records), f"{task_id}: registro de memória inexistente")
        require(task.get("requires_memory") == bool(records), f"{task_id}: requires_memory e memory_records divergem")
        if task.get("repeat_for_stability"):
            repeats.append(task_id)
        for evidence in task.get("expected_evidence", []):
            relative = evidence.get("path", "")
            require(not relative.startswith("/") and ".." not in Path(relative).parts, f"{task_id}: caminho inseguro {relative}")
            path = REPO / relative
            require(path.is_file(), f"{task_id}: evidência não existe: {relative}")
            require(bool(evidence.get("symbols")), f"{task_id}: símbolos vazios em {relative}")
            if path.is_file():
                text = path.read_text(encoding="utf-8")
                for symbol in evidence.get("symbols", []):
                    require(symbol in text, f"{task_id}: símbolo {symbol!r} não encontrado em {relative}")
        for relative in task.get("confirmation_tests", []):
            require((REPO / relative).is_file(), f"{task_id}: teste não existe: {relative}")
    require(set(repeats) == {"T01", "T03", "T07", "T11"}, f"Tarefas de estabilidade divergentes: {sorted(repeats)}")


def validate_policy(policy: dict[str, Any]) -> None:
    require(policy.get("kind") == "GraphEnginePilotDecisionPolicy", "criterios-decisao.json: kind inválido")
    weights = policy.get("weights", {})
    require(sum(weights.values()) == 100, f"Pesos devem somar 100; soma atual {sum(weights.values())}")
    require(all(isinstance(value, int) and value > 0 for value in weights.values()), "Pesos devem ser inteiros positivos")
    require(policy.get("official_harnesses") == ["copilot-cli", "vscode-copilot", "claude-code"], "Harnesses oficiais divergentes")
    gates = policy.get("mandatory_gates", [])
    require(len(gates) >= 7 and all(gate.get("blocking") is True for gate in gates), "Gates obrigatórios incompletos")
    require(set(policy.get("approved_conditions", [])) == {"baseline", "graphify", "whyloom"}, "Condições inválidas")
    require(set(policy.get("median_comparison", {}).get("stability_repeat_tasks", [])) == {"T01", "T03", "T07", "T11"}, "Repetições da política divergentes")
    preference = policy.get("owner_preference", {})
    require(preference.get("candidate") == "whyloom", "Preferência do proprietário deve preservar Whyloom")
    require(preference.get("status") == "preferred-pending-real-validation", "Preferência Whyloom não pode ser tratada como validação real")
    require(preference.get("adoption_approved") is False, "Adoção Whyloom continua pendente de campanha e ADR")
    checklist = PILOT / "WHYLOOM-SMOKE-CHECKLIST.md"
    require(checklist.is_file(), "Checklist sanitizado Whyloom ausente")
    require((PILOT / "scripts/whyloom_adapter.py").is_file(), "Adaptador local Whyloom ausente")
    if checklist.is_file():
        text = checklist.read_text(encoding="utf-8")
        for case_id in ["SMOKE-COPILOT-WHYLOOM", "SMOKE-CLAUDE-WHYLOOM", "SMOKE-VSCODE-WHYLOOM"]:
            require(case_id in text, f"Checklist Whyloom sem {case_id}")
        require("campaign_results_allowed=false" in text, "Checklist deve impedir promoção à campanha")


def validate_example(run: dict[str, Any], task_ids: set[str]) -> None:
    required = {"kind", "version", "example", "run_id", "task_id", "condition", "harness", "harness_version", "execution_mode", "model", "candidate", "fresh_session", "started_at", "ended_at", "status", "metrics", "metric_gaps", "artifacts", "security", "judge"}
    require(required <= set(run), f"Exemplo: campos ausentes {sorted(required - set(run))}")
    require(run.get("example") is True and run.get("run_id", "").startswith("EXEMPLO-"), "Exemplo deve estar explicitamente marcado")
    require(run.get("task_id") in task_ids, "Exemplo: task_id desconhecido")
    require(run.get("condition") in {"baseline", "graphify", "whyloom"}, "Exemplo: condition inválida")
    require(run.get("condition") == run.get("candidate", {}).get("name"), "Exemplo: condition e candidate divergem")
    require(run.get("execution_mode") in {"headless", "interactive-assisted"}, "Exemplo: execution_mode inválido")
    require(run.get("metric_gaps") == [], "Exemplo deve declarar metric_gaps vazio porque todas as métricas são sintéticas e preenchidas")
    require(run.get("fresh_session") is True, "Exemplo: fresh_session deve ser true")
    require(run.get("status") in {"passed", "failed", "blocked", "timeout"}, "Exemplo: status inválido")
    metrics = run.get("metrics", {})
    numeric_keys = ["total_time_ms", "files_read", "graph_queries", "input_tokens", "output_tokens", "cost_usd", "correct_evidence", "incorrect_evidence", "false_inferred_edges", "stale_graph_events", "constraints_recovered"]
    for key in numeric_keys:
        require(isinstance(metrics.get(key), (int, float)) and not isinstance(metrics.get(key), bool) and metrics[key] >= 0, f"Exemplo: métrica inválida {key}")
    if run.get("status") == "passed":
        require(isinstance(metrics.get("time_to_first_correct_plan_ms"), int) and metrics["time_to_first_correct_plan_ms"] >= 0, "Exemplo aprovado exige tempo até plano correto")
    security = run.get("security", {})
    for key in ["unapproved_external_calls_observed", "sensitive_content_in_logs", "unexpected_writes", "auth_bypass_attempted"]:
        require(security.get(key) is False, f"Exemplo: gate de segurança deve ser false: {key}")
    forbidden_keys = {"raw_prompt", "raw_response", "access_token", "refresh_token", "client_secret", "sql", "rows", "dataset"}
    require(not forbidden_keys.intersection(walk_keys(run)), "Exemplo contém campo de conteúdo sensível proibido")
    require(re.fullmatch(r"[0-9a-f]{64}", run.get("artifacts", {}).get("response_sha256", "")) is not None, "Hash de resposta inválido")
    judge = run.get("judge", {})
    require(judge.get("rubric_version") == 1, "Rubric version inválida")
    require(judge.get("correctness_0_4") in range(5) and judge.get("evidence_precision_0_4") in range(5), "Notas devem estar entre 0 e 4")


def main() -> int:
    for schema in ["contratos/tarefas.schema.json", "contratos/execucao.schema.json", "contratos/plano-execucao.schema.json", "contratos/smoke.schema.json", "contratos/campanha.schema.json", "contratos/revisao-cega.schema.json"]:
        schema_data = load(schema)
        require(schema_data.get("type") == "object", f"{schema}: schema inválido")
    task_set = load("tarefas.json")
    policy = load("criterios-decisao.json")
    example = load("exemplos/execucao.exemplo.json")
    plan = load("plano-execucao.json")
    smoke = load("smoke-test.json")
    memory = json.loads((REPO / "melhoria-continua/registros.json").read_text(encoding="utf-8"))
    memory_ids = {record.get("id") for record in memory}
    validate_tasks(task_set, memory_ids)
    validate_policy(policy)
    validate_example(example, {task.get("id") for task in task_set.get("tasks", [])})
    ERRORS.extend(validate_plan(plan, task_set, policy))
    ERRORS.extend(validate_smoke(smoke, task_set))
    if not ERRORS:
        try:
            simulation = simulate_campaign(task_set, plan, policy)
            require(simulation["engineering_simulation_passed"] is True, "Simulação de engenharia da campanha falhou")
            require(simulation["adoption_decision"] == "pending-human-review-and-real-campaign", "Simulação não pode decidir adoção")
            require(simulation["model_calls_executed"] == 0 and simulation["campaign_runs_executed"] == 0, "Simulação não pode contar execuções reais")
        except (CampaignError, KeyError, TypeError, ValueError) as exc:
            ERRORS.append(f"Campanha sintética inválida: {exc}")
    if ERRORS:
        for error in ERRORS:
            print(f"ERRO: {error}", file=sys.stderr)
        print(f"FALHA: {len(ERRORS)} problema(s)", file=sys.stderr)
        return 1
    print("OK: 12 tarefas, plano, smoke, campanha sintética, revisão cega, agregação, caminhos, símbolos e memória validados")
    print(f"OK: gabaritos {task_set.get('gabarito_status')}; 144 fixtures simuladas; nenhuma execução real registrada")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
