#!/usr/bin/env python3
"""Valida G04 sem autenticar, chamar modelos ou executar smoke."""

from __future__ import annotations

import argparse
import copy
import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Sequence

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
COUNTERS = (
    "model_calls_executed",
    "smoke_runs_executed",
    "campaign_runs_executed",
    "cleanup_actions_executed",
)


def evaluate(readiness: dict[str, Any], g03: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """Avalia uma cópia; nunca altera os objetos de entrada."""
    readiness = copy.deepcopy(readiness)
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
    for counter in COUNTERS:
        if counters.get(counter) != 0:
            blockers.append(f"preparação não pode ter execução: {counter}")

    ready = not blockers
    readiness["ready_for_execution"] = ready
    readiness["status"] = "ready-for-authorized-G04-execution" if ready else "blocked-human-decision-and-authorization"
    return readiness, blockers


def has_operational_values(readiness: dict[str, Any]) -> bool:
    authorization = readiness.get("authorization", {})
    if authorization.get("authorization_text") is not None:
        return True
    if any(authorization.get(field) for field in (
        "smoke_model_access_authorized", "processing_scope_approved",
        "cleanup_authorized", "pilot_execution_authorized",
    )):
        return True
    for harness in readiness.get("harnesses", []):
        if any(harness.get(field) is not None for field in ("fixed_model", "max_budget_usd_per_run", "token_limit", "timeout_seconds")):
            return True
        if any(harness.get(field) for field in BOOLEAN_CONTROLS):
            return True
    return any(readiness.get("execution_counters", {}).get(counter) != 0 for counter in COUNTERS)


def ensure_private_destination(manifest: Path, readiness: dict[str, Any]) -> str:
    """Impede valores reais no template e exige ignore para manifests no repo."""
    resolved = manifest.resolve()
    if resolved == READINESS.resolve():
        if has_operational_values(readiness):
            raise ValueError("valores operacionais não podem usar o template versionado; informe --manifest local")
        return "versioned-template"
    try:
        relative = resolved.relative_to(ROOT)
    except ValueError:
        return "external-local"
    ignored = subprocess.run(
        ["git", "check-ignore", "-q", str(relative)], cwd=ROOT,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, check=False, shell=False,
    )
    if ignored.returncode != 0:
        raise ValueError("manifesto dentro do repositório deve estar coberto pelo .gitignore")
    return "repository-ignored-local"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Valida G04 sem login, modelo, smoke ou escrita obrigatória.")
    parser.add_argument("--manifest", type=Path, default=READINESS, help="Template público ou cópia local ignorada")
    parser.add_argument("--no-write", action="store_true", help="Somente valida; não atualiza o manifesto")
    args = parser.parse_args(argv)
    try:
        readiness = json.loads(args.manifest.read_text(encoding="utf-8"))
        g03 = json.loads(G03.read_text(encoding="utf-8"))
        scope = ensure_private_destination(args.manifest, readiness)
        evaluated, blockers = evaluate(readiness, g03)
        if not args.no_write:
            args.manifest.write_text(json.dumps(evaluated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    counters = readiness["execution_counters"]
    print(json.dumps({
        "kind": "G04ReadinessValidation",
        "manifest_scope": scope,
        "write_back": not args.no_write,
        "ready_for_execution": evaluated["ready_for_execution"],
        "executed_by_this_validator": False,
        "model_calls_executed": counters["model_calls_executed"],
        "smoke_runs_executed": counters["smoke_runs_executed"],
        "blockers": blockers,
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
