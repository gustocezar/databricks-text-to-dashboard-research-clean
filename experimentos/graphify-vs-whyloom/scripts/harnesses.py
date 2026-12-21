#!/usr/bin/env python3
"""Construtores de adaptadores headless, sem execução de subprocessos."""

from __future__ import annotations

import json
import re
import shutil
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping

PILOT = Path(__file__).resolve().parents[1]
SUPPORTED_HARNESSES = {"copilot-cli", "claude-code"}
CONDITIONS = {"baseline", "graphify", "whyloom"}
NULLABLE_METRICS = ["time_to_first_correct_plan_ms", "files_read", "graph_queries", "input_tokens", "output_tokens", "cost_usd"]
FORBIDDEN_KEYS = {"raw_prompt", "raw_response", "access_token", "refresh_token", "client_secret", "session_secret", "sql", "rows", "dataset", "authorization"}


class HarnessError(ValueError):
    """Configuração insegura ou incompatível com o dry-run."""


@dataclass(frozen=True)
class HarnessRequest:
    harness: str
    condition: str
    task_id: str
    run_id: str
    session_id: str
    model: str
    prompt_sha256: str
    budget: Mapping[str, float]


def _number(value: Any, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        raise HarnessError(f"{name} deve ser numérico e maior que zero")
    return float(value)


def validate_request(request: HarnessRequest) -> None:
    if request.harness not in SUPPORTED_HARNESSES:
        raise HarnessError(f"Harness headless não suportado: {request.harness}")
    if request.condition not in CONDITIONS:
        raise HarnessError(f"Condição inválida: {request.condition}")
    if re.fullmatch(r"T(0[1-9]|1[0-2])", request.task_id) is None:
        raise HarnessError("task_id deve estar entre T01 e T12")
    if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{2,119}", request.run_id) is None:
        raise HarnessError("run_id inválido ou inseguro")
    try:
        uuid.UUID(request.session_id)
    except ValueError as exc:
        raise HarnessError("session_id deve ser um UUID novo") from exc
    if not request.model.strip() or request.model.strip().lower() == "auto":
        raise HarnessError("Modelo fixo é obrigatório; auto não é permitido")
    if re.fullmatch(r"[0-9a-f]{64}", request.prompt_sha256) is None:
        raise HarnessError("prompt_sha256 deve conter 64 hexadecimais; prompt bruto não é aceito")
    expected = "max_ai_credits" if request.harness == "copilot-cli" else "max_budget_usd"
    if set(request.budget) != {expected}:
        raise HarnessError(f"Orçamento deve conter somente {expected}")
    _number(request.budget[expected], expected)


def _format_number(value: float) -> str:
    return str(int(value)) if value.is_integer() else str(value)


def _copilot_argv(request: HarnessRequest) -> list[str]:
    return [
        "copilot", "--no-auto-update", "--disable-client-telemetry", "--disable-builtin-mcps",
        "--sandbox", "--session-id", request.session_id, "--name", request.run_id,
        "--model", request.model, "--output-format", "json", "--sync-session=off", "--no-ask-user",
        "--deny-tool", "write", "--deny-tool", "shell(git push)", "--deny-tool", "shell(git commit)",
        "--log-dir", "<RAW>/logs", "--usage-output-file", "<RAW>/usage.json",
        "--max-ai-credits", _format_number(_number(request.budget["max_ai_credits"], "max_ai_credits")),
        "--prompt", "<PROMPT_STDIN>",
    ]


def _claude_argv(request: HarnessRequest) -> list[str]:
    return [
        "claude", "--print", "<PROMPT_STDIN>", "--session-id", request.session_id,
        "--model", request.model, "--output-format", "json", "--no-session-persistence",
        "--restricted", "--tools", "Read,Grep,Glob", "--permission-mode", "plan",
        "--disallowedTools", "Edit,Write,MultiEdit,NotebookEdit,WebFetch",
        "--setting-sources", "project", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
        "--debug-file", "<RAW>/claude-debug.log",
        "--max-budget-usd", _format_number(_number(request.budget["max_budget_usd"], "max_budget_usd")),
    ]


def build_harness_plan(request: HarnessRequest, command_available: bool | None = None) -> dict[str, Any]:
    """Produz somente um plano sanitizado; nunca executa o argv construído."""
    validate_request(request)
    executable = "copilot" if request.harness == "copilot-cli" else "claude"
    available = shutil.which(executable) is not None if command_available is None else command_available
    argv = _copilot_argv(request) if request.harness == "copilot-cli" else _claude_argv(request)
    environment: dict[str, str] = {}
    if request.condition == "graphify":
        environment = {"GRAPHIFY_BACKEND": "none", "GRAPHIFY_QUERY_LOG_DISABLE": "1"}
    expected_skill = None if request.condition == "baseline" else request.condition
    smoke_checks = [
        "autenticação e modelo aprovados pelo usuário",
        "HOME/profile e armazenamento bruto isolados",
        "skill baseline ausente ou skill candidata correta visível",
        "permissões mínimas para buscas e CLI candidato sem escrita",
        "nenhuma chamada externa além do provedor de modelo aprovado",
        "coleta de uso e sanitização de saída",
        "limpeza sem processos ou arquivos fora do sandbox",
    ]
    return {
        "kind": "GraphEngineHarnessDryRun",
        "version": 1,
        "real_execution": False,
        "real_execution_ready": False,
        "real_execution_blocker": "Adaptadores limitados a dry-run; preflight e smoke reais ainda não foram executados.",
        "actions_executed": 0,
        "harness": request.harness,
        "execution_mode": "headless",
        "condition": request.condition,
        "task_id": request.task_id,
        "run_id": request.run_id,
        "session_id": request.session_id,
        "model": request.model,
        "prompt_sha256": request.prompt_sha256,
        "expected_project_skill": expected_skill,
        "sandbox": f"sandbox://{request.run_id}",
        "command_available_observed_now": available,
        "static_dry_run_ready": available,
        "argv_planned_not_executed": argv,
        "environment_planned": environment,
        "prompt_transport_for_real_adapter": "stdin ou mecanismo equivalente validado no smoke; nunca persistir prompt no resultado",
        "permission_rules_for_smoke": [
            "permitir somente leitura e buscas nativas",
            "permitir somente o CLI da condição, se houver, com subcomandos de consulta",
            "negar escrita, deploy, git commit/push e instalação durante as tarefas",
        ],
        "remaining_smoke_checks": smoke_checks,
        "usage_collection": "<RAW>/usage.json" if request.harness == "copilot-cli" else "stdout JSON sanitizado",
        "raw_artifacts": "Somente dentro do sandbox aprovado e fora do Git",
        "cleanup_plan": ["encerrar sessão e processos", "preservar somente métricas e hashes", "remover skills, caches e sandbox"],
        "warning": "Plano não executável literalmente: placeholders devem ser resolvidos por um futuro runner autorizado após smoke.",
    }


def _walk_keys(value: Any):
    if isinstance(value, dict):
        for key, nested in value.items():
            yield str(key).lower()
            yield from _walk_keys(nested)
    elif isinstance(value, list):
        for nested in value:
            yield from _walk_keys(nested)


def sanitize_usage(raw: Mapping[str, Any]) -> dict[str, Any]:
    """Extrai somente números permitidos; ausência vira null + metric_gaps."""
    forbidden = FORBIDDEN_KEYS.intersection(_walk_keys(raw))
    if forbidden:
        raise HarnessError(f"Campos sensíveis proibidos: {sorted(forbidden)}")
    if "total_time_ms" not in raw:
        raise HarnessError("total_time_ms é obrigatório")
    metrics: dict[str, int | float | None] = {}
    for name in ["total_time_ms", *NULLABLE_METRICS]:
        value = raw.get(name)
        if value is None and name in NULLABLE_METRICS:
            metrics[name] = None
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
            raise HarnessError(f"Métrica inválida: {name}")
        metrics[name] = value
    return {
        "metrics": metrics,
        "metric_gaps": [name for name in NULLABLE_METRICS if metrics[name] is None],
        "raw_content_included": False,
    }


def canonical_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
