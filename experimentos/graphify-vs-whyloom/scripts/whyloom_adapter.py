#!/usr/bin/env python3
"""Adaptador Whyloom local e read-only; modelos continuam fora deste módulo."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence

PILOT = Path(__file__).resolve().parents[1]
ALLOWED_OPERATIONS = {"context", "explain", "impact", "path"}
LOCAL_AUTHORIZATION = "whyloom-local-read-only"


class WhyloomAdapterError(ValueError):
    """Configuração inválida, insegura ou incompatível com o smoke."""


@dataclass(frozen=True)
class WhyloomRequest:
    case_id: str
    sandbox_root: Path
    operation: str = "context"
    arguments: tuple[str, ...] = ()
    timeout_seconds: int = 60
    max_output_bytes: int = 1_000_000


@dataclass(frozen=True)
class CliResult:
    returncode: int
    stdout: bytes
    stderr: bytes


@dataclass(frozen=True)
class Sandbox:
    root: Path
    repo: Path
    raw: Path
    home: Path
    executable: Path


Runner = Callable[[Sequence[str], Path, Mapping[str, str], int], CliResult]


def _inside(path: Path, parent: Path) -> bool:
    return path == parent or parent in path.parents


def _existing_directory(path: Path, name: str) -> Path:
    try:
        resolved = path.resolve(strict=True)
    except OSError as exc:
        raise WhyloomAdapterError(f"{name} não existe ou não pode ser resolvido") from exc
    if not resolved.is_dir():
        raise WhyloomAdapterError(f"{name} deve ser um diretório")
    return resolved


def prepare_sandbox(request: WhyloomRequest) -> Sandbox:
    if re.fullmatch(r"SMOKE-(COPILOT|CLAUDE|VSCODE)-WHYLOOM", request.case_id) is None:
        raise WhyloomAdapterError("case_id deve ser um dos três casos Whyloom do smoke")
    if request.operation not in ALLOWED_OPERATIONS:
        raise WhyloomAdapterError("Somente context, explain, impact e path são permitidos")
    if isinstance(request.timeout_seconds, bool) or not 1 <= request.timeout_seconds <= 300:
        raise WhyloomAdapterError("timeout_seconds deve estar entre 1 e 300")
    if isinstance(request.max_output_bytes, bool) or not 1 <= request.max_output_bytes <= 5_000_000:
        raise WhyloomAdapterError("max_output_bytes deve estar entre 1 e 5000000")

    root = _existing_directory(request.sandbox_root, "sandbox_root")
    repo = _existing_directory(root / "repo", "repo do sandbox")
    raw = _existing_directory(root / "raw", "raw do sandbox")
    home = _existing_directory(root / "home", "HOME do sandbox")
    cache = root / "cache"
    for path, name in [(repo, "repo"), (raw, "raw"), (home, "home")]:
        if not _inside(path, root):
            raise WhyloomAdapterError(f"{name} fora do sandbox")
    if _inside(raw, repo) or _inside(repo, raw):
        raise WhyloomAdapterError("raw e repo devem ser separados")
    index = repo / ".whyloom"
    if not index.is_dir():
        raise WhyloomAdapterError("Índice .whyloom ausente; G03 não está comprovado")
    if not _inside(index.resolve(), repo):
        raise WhyloomAdapterError("Índice .whyloom fora do repositório do sandbox")

    executable = home / "venv" / ("Scripts/whyloom.exe" if os.name == "nt" else "bin/whyloom")
    try:
        executable = executable.resolve(strict=True)
    except OSError as exc:
        raise WhyloomAdapterError("Executável Whyloom não encontrado no venv do sandbox") from exc
    if not _inside(executable, home) or not executable.is_file():
        raise WhyloomAdapterError("Executável Whyloom fora do HOME isolado")
    if not cache.is_dir() or not _inside(cache.resolve(), root):
        raise WhyloomAdapterError("cache do sandbox ausente ou fora do escopo")
    return Sandbox(root=root, repo=repo, raw=raw, home=home, executable=executable)


def load_smoke_case(case_id: str) -> dict[str, Any]:
    smoke = json.loads((PILOT / "smoke-test.json").read_text(encoding="utf-8"))
    case = next((item for item in smoke["cases"] if item["id"] == case_id), None)
    if case is None or case["condition"] != "whyloom":
        raise WhyloomAdapterError("Caso Whyloom não encontrado no plano de smoke")
    if case["task_id"] != "T11" or case["prompt_ref"] != "tarefas.json#T11":
        raise WhyloomAdapterError("Os smokes Whyloom devem usar T11")
    if "whyloom-read-only-cli" not in case["required_permissions"]:
        raise WhyloomAdapterError("Permissão whyloom-read-only-cli ausente")
    return case


def load_t11_prompt() -> str:
    tasks = json.loads((PILOT / "tarefas.json").read_text(encoding="utf-8"))
    if tasks.get("gabarito_status") != "approved":
        raise WhyloomAdapterError("Gabaritos precisam estar aprovados")
    task = next((item for item in tasks["tasks"] if item["id"] == "T11"), None)
    if task is None or not isinstance(task.get("prompt"), str):
        raise WhyloomAdapterError("Prompt T11 ausente")
    return task["prompt"]


def query_arguments(request: WhyloomRequest) -> tuple[str, ...]:
    arguments = (load_t11_prompt(),) if request.operation == "context" else request.arguments
    expected = 2 if request.operation == "path" else 1
    if request.operation == "context" and request.arguments:
        raise WhyloomAdapterError("context usa somente o prompt T11; argumentos manuais não são aceitos")
    if len(arguments) != expected or any(not value.strip() for value in arguments):
        raise WhyloomAdapterError(f"{request.operation} exige {expected} argumento(s) não vazio(s)")
    if any(len(value) > 10_000 or "\x00" in value or value.startswith("-") for value in arguments):
        raise WhyloomAdapterError("Argumento de consulta inválido ou semelhante a opção de CLI")
    return arguments


def build_argv(request: WhyloomRequest, sandbox: Sandbox) -> list[str]:
    arguments = query_arguments(request)
    argv = [str(sandbox.executable), request.operation, *arguments]
    if request.operation == "context":
        argv.append("--compact")
    argv.append("--json")
    return argv


def isolated_environment(sandbox: Sandbox) -> dict[str, str]:
    """Não herda tokens, cookies, proxies ou configurações do usuário."""
    return {
        "HOME": str(sandbox.home),
        "PATH": f"{sandbox.executable.parent}{os.pathsep}{os.defpath}",
        "XDG_CACHE_HOME": str(sandbox.root / "cache"),
        "XDG_CONFIG_HOME": str(sandbox.home / ".config"),
        "XDG_DATA_HOME": str(sandbox.home / ".local" / "share"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONNOUSERSITE": "1",
        "NO_COLOR": "1",
    }


def run_subprocess(argv: Sequence[str], cwd: Path, env: Mapping[str, str], timeout: int) -> CliResult:
    completed = subprocess.run(
        list(argv), cwd=cwd, env=dict(env), stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
        check=False, shell=False,
    )
    return CliResult(completed.returncode, completed.stdout, completed.stderr)


def build_plan(request: WhyloomRequest) -> dict[str, Any]:
    """Plano sanitizado com hash, sem expor o prompt nem executar o CLI."""
    case = load_smoke_case(request.case_id)
    sandbox = prepare_sandbox(request)
    prompt_sha256 = hashlib.sha256(load_t11_prompt().encode("utf-8")).hexdigest()
    # Valida a forma dos argumentos sem incluí-los no resultado.
    if request.operation != "context":
        query_arguments(request)
    placeholders = [f"<QUERY_ARG_{index}>" for index in range(2 if request.operation == "path" else 1)]
    argv_template = ["<SANDBOX>/home/venv/whyloom", request.operation, *placeholders]
    if request.operation == "context":
        argv_template.append("--compact")
    argv_template.append("--json")
    return {
        "kind": "WhyloomLocalAdapterPlan",
        "version": 1,
        "mode": "dry-run",
        "case_id": case["id"],
        "harness": case["harness"],
        "condition": "whyloom",
        "task_id": case["task_id"],
        "prompt_ref": case["prompt_ref"],
        "prompt_sha256": prompt_sha256,
        "operation": request.operation,
        "argv_template_not_executed": argv_template,
        "sandbox": "sandbox://whyloom-local-read-only",
        "raw_artifacts": "sandbox://raw; fora do repo e do Git",
        "real_execution": False,
        "local_queries_executed": 0,
        "model_execution_implemented": False,
        "model_calls_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_runs_executed": 0,
        "campaign_results_allowed": False,
        "actions_executed": 0,
        "next_gate": "G04 requer smoke-model-access; este adaptador não chama o harness nem o modelo",
        "required_local_authorization": LOCAL_AUTHORIZATION,
        "timeout_seconds": request.timeout_seconds,
        "max_output_bytes": request.max_output_bytes,
        "security": {
            "shell": False,
            "credential_environment_inherited": False,
            "write_operations_allowed": False,
            "model_or_network_invocation_allowed": False,
            "raw_content_in_result": False,
        },
        "observed_executable": sandbox.executable.name,
    }


def _write_raw(raw_dir: Path, prefix: str, payload: bytes) -> tuple[str, str]:
    if len(payload) > 5_000_000:
        raise WhyloomAdapterError("Artefato bruto excede o limite absoluto")
    name = f"{prefix}-{uuid.uuid4()}.bin"
    path = raw_dir / name
    with path.open("xb") as handle:
        handle.write(payload)
    path.chmod(0o600)
    return name, hashlib.sha256(payload).hexdigest()


def execute_local_query(
    request: WhyloomRequest,
    authorization: str | None,
    runner: Runner = run_subprocess,
) -> dict[str, Any]:
    """Executa somente o CLI local; nunca invoca Copilot, Claude ou VS Code."""
    if authorization != LOCAL_AUTHORIZATION:
        raise WhyloomAdapterError("Execução local exige autorização whyloom-local-read-only")
    case = load_smoke_case(request.case_id)
    sandbox = prepare_sandbox(request)
    prompt_sha256 = hashlib.sha256(load_t11_prompt().encode("utf-8")).hexdigest()
    argv = build_argv(request, sandbox)
    env = isolated_environment(sandbox)
    started = time.monotonic()
    timed_out = False
    try:
        result = runner(argv, sandbox.repo, env, request.timeout_seconds)
    except subprocess.TimeoutExpired:
        timed_out = True
        result = CliResult(124, b"", b"")
    elapsed_ms = max(0, round((time.monotonic() - started) * 1000))
    if len(result.stdout) > request.max_output_bytes or len(result.stderr) > request.max_output_bytes:
        raise WhyloomAdapterError("Saída bruta excede max_output_bytes; nada foi persistido")

    status = "timeout" if timed_out else "passed" if result.returncode == 0 else "failed"
    parse_error = False
    if status == "passed":
        try:
            json.loads(result.stdout)
        except (UnicodeDecodeError, json.JSONDecodeError):
            status = "failed"
            parse_error = True
    stdout_name, stdout_hash = _write_raw(sandbox.raw, "whyloom-stdout", result.stdout)
    _, stderr_hash = _write_raw(sandbox.raw, "whyloom-stderr", result.stderr)
    return {
        "kind": "WhyloomLocalQueryRecord",
        "version": 1,
        "case_id": case["id"],
        "harness": case["harness"],
        "condition": "whyloom",
        "task_id": case["task_id"],
        "prompt_sha256": prompt_sha256,
        "operation": request.operation,
        "local_query_status": status,
        "return_code": result.returncode,
        "json_output_valid": status == "passed" and not parse_error,
        "real_execution": True,
        "local_queries_executed": 1,
        "model_execution_implemented": False,
        "model_calls_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_runs_executed": 0,
        "campaign_results_allowed": False,
        "retry_attempted": False,
        "metrics": {"total_time_ms": elapsed_ms, "graph_queries": 1},
        "artifacts": {
            "response_sha256": stdout_hash,
            "stderr_sha256": stderr_hash,
            "local_evidence_ref": f"raw/{stdout_name}",
        },
        "security": {
            "shell": False,
            "credential_environment_inherited": False,
            "raw_content_in_result": False,
            "security_review_required": True,
            "unexpected_writes_review_required": True,
        },
        "next_gate": "Revisar artefatos brutos fora do Git; G04/G05 continuam não executados",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Adaptador Whyloom local, sem chamadas de modelo.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--execute-local", action="store_true")
    parser.add_argument("--case-id", required=True)
    parser.add_argument("--sandbox", type=Path, required=True)
    parser.add_argument("--operation", choices=sorted(ALLOWED_OPERATIONS), default="context")
    parser.add_argument("--argument", action="append", default=[], help="Somente explain/impact/path; context usa T11")
    parser.add_argument("--timeout-seconds", type=int, default=60)
    parser.add_argument("--max-output-bytes", type=int, default=1_000_000)
    parser.add_argument("--authorize-local-read-only", action="store_true")
    args = parser.parse_args()
    request = WhyloomRequest(
        case_id=args.case_id, sandbox_root=args.sandbox, operation=args.operation,
        arguments=tuple(args.argument), timeout_seconds=args.timeout_seconds,
        max_output_bytes=args.max_output_bytes,
    )
    try:
        if args.dry_run:
            if args.authorize_local_read_only:
                raise WhyloomAdapterError("Autorização não deve ser usada com --dry-run")
            output = build_plan(request)
        else:
            authorization = LOCAL_AUTHORIZATION if args.authorize_local_read_only else None
            output = execute_local_query(request, authorization)
    except (OSError, json.JSONDecodeError, WhyloomAdapterError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(output, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
