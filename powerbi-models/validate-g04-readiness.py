#!/usr/bin/env python3
"""Valida o preenchimento de G04 sem autenticar, chamar modelos ou executar smoke."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ANALYSIS = ROOT / "analysis"
READINESS = ANALYSIS / "g04-readiness.json"
G03 = ANALYSIS / "g03-resumo-sanitizado.json"
EXPECTED_HARNESSES = {"copilot-cli", "claude-code", "vscode-copilot"}
BOOLEAN_CONTROLS = (
    "disposable_profile_ready",
    "skills_reviewed",
    "unapproved_mcps_disabled",
    "minimum_permissions_reviewed",
    "human_login_completed",
)


def main() -> None:
    readiness = json.loads(READINESS.read_text(encoding="utf-8"))
    g03 = json.loads(G03.read_text(encoding="utf-8"))
    blockers: list[str] = []

    if g03.get("status") != "G03-passed-local-memory-approved" or not g03.get("passed"):
        blockers.append("G03 não está íntegro e aprovado")
    if g03.get("human_memory_approval") != "approved":
        blockers.append("memória humana não aprovada")
    if g03.get("smoke_plan_cases") != 9:
        blockers.append("resumo sanitizado não contém exatamente nove smokes planejados")

    authorization = readiness["authorization"]
    if not authorization.get("processing_scope_approved"):
        blockers.append("escopo de processamento não aprovado")
    if not authorization.get("smoke_model_access_authorized"):
        blockers.append("smoke-model-access não autorizado")
    if authorization.get("smoke_model_access_authorized") and authorization.get("authorization_text") != "smoke-model-access":
        blockers.append("texto de autorização deve ser exatamente smoke-model-access")

    harnesses = {item["id"]: item for item in readiness["harnesses"]}
    if set(harnesses) != EXPECTED_HARNESSES:
        blockers.append("conjunto de harnesses divergente")
    for harness_id, item in sorted(harnesses.items()):
        model = item.get("fixed_model")
        if not isinstance(model, str) or not model.strip() or model.strip().lower() == "auto":
            blockers.append(f"{harness_id}: modelo fixo ausente ou auto")
        for field in ("max_budget_usd_per_run", "timeout_seconds"):
            value = item.get(field)
            if not isinstance(value, (int, float)) or isinstance(value, bool) or value <= 0:
                blockers.append(f"{harness_id}: {field} ausente ou inválido")
        token_limit = item.get("token_limit")
        if token_limit is not None and (not isinstance(token_limit, int) or isinstance(token_limit, bool) or token_limit <= 0):
            blockers.append(f"{harness_id}: token_limit inválido")
        for field in BOOLEAN_CONTROLS:
            if item.get(field) is not True:
                blockers.append(f"{harness_id}: {field} não comprovado")

    counters = readiness["execution_counters"]
    for counter in ("model_calls_executed", "smoke_runs_executed", "campaign_runs_executed", "cleanup_actions_executed"):
        if counters.get(counter) != 0:
            blockers.append(f"preparação não pode ter execução: {counter}")

    ready = not blockers
    readiness["ready_for_execution"] = ready
    readiness["status"] = "ready-for-authorized-G04-execution" if ready else "blocked-human-decision-and-authorization"
    READINESS.write_text(json.dumps(readiness, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "kind": "G04ReadinessValidation",
        "ready_for_execution": ready,
        "executed_by_this_validator": False,
        "model_calls_executed": counters["model_calls_executed"],
        "smoke_runs_executed": counters["smoke_runs_executed"],
        "blockers": blockers,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
