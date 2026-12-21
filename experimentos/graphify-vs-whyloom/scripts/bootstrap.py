#!/usr/bin/env python3
"""Bootstrap do gate G01: nove sandboxes locais, sem instalação ou modelos.

O caminho canônico usa somente a biblioteca padrão do Python. Nenhum modo
instala candidatos, consulta contas, executa harnesses ou remove sandboxes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from plano import load_json, validate_plan
from smoke import validate_smoke

PILOT = Path(__file__).resolve().parents[1]
REPO = PILOT.parents[1]
OVERLAY_ROOT = Path("experimentos/graphify-vs-whyloom")
EXCLUDED_PARTS = {".git", ".sandboxes", "resultados", "graphify-out", ".whyloom", "__pycache__", "node_modules", ".venv"}
ALLOWED_ENV_EXAMPLES = {".env.example", ".env.sample", ".env.template"}
SENSITIVE_EXTENSIONS = {".pbix", ".pbit", ".zip", ".pem", ".pfx", ".p12", ".key"}
SENSITIVE_NAMES = {"credentials.json", "credential.json", "secrets.json", "secret.json", "tokens.json", "token.json", ".netrc"}
EXPECTED_CASES = 9


class BootstrapError(RuntimeError):
    """Falha determinística de preparação; não deve ser repetida automaticamente."""


class SandboxDivergence(BootstrapError):
    """Um sandbox já existe e não será sobrescrito."""


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def sha256_bytes(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def sensitive_file_reason(relative: Path) -> str | None:
    """Política de nomes; não é um scanner semântico de credenciais."""
    name = relative.name.lower()
    if name in ALLOWED_ENV_EXAMPLES:
        return None
    if name == ".env" or name.startswith(".env."):
        return "arquivo de ambiente não permitido"
    if name in SENSITIVE_NAMES:
        return "arquivo de credenciais não permitido"
    if relative.suffix.lower() in SENSITIVE_EXTENSIONS:
        return "artefato sensível ou pacote Power BI não permitido"
    return None


def assert_file_policy(root: Path) -> int:
    count = 0
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root)
        if any(part in EXCLUDED_PARTS for part in relative.parts):
            continue
        if path.is_symlink():
            raise BootstrapError(f"Link simbólico não permitido no sandbox: {relative.as_posix()}")
        if not path.is_file():
            continue
        count += 1
        reason = sensitive_file_reason(relative)
        if reason:
            raise BootstrapError(f"Política de arquivos sensíveis bloqueou {relative.as_posix()}: {reason}.")
    return count


def hash_tree(root: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root)
        if relative == Path("manifest.json"):
            continue
        if path.is_symlink():
            raise BootstrapError(f"Link simbólico não permitido: {relative.as_posix()}")
        if path.is_dir():
            continue
        if not path.is_file():
            raise BootstrapError(f"Tipo de arquivo não suportado: {relative.as_posix()}")
        digest.update(relative.as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(bytes.fromhex(sha256_file(path)))
    return digest.hexdigest()


def load_and_validate(pilot: Path) -> dict[str, Any]:
    tasks = load_json(pilot / "tarefas.json")
    policy = load_json(pilot / "criterios-decisao.json")
    plan = load_json(pilot / "plano-execucao.json")
    smoke = load_json(pilot / "smoke-test.json")
    errors = validate_plan(plan, tasks, policy) + validate_smoke(smoke, tasks)
    if tasks.get("gabarito_status") != "approved":
        errors.append("G01 exige gabarito_status=approved")
    if len(smoke.get("cases", [])) != EXPECTED_CASES:
        errors.append(f"G01 exige {EXPECTED_CASES} casos")
    if errors:
        raise BootstrapError("Validação G00 falhou: " + "; ".join(errors))
    baseline = tasks.get("baseline_commit", "")
    if not re.fullmatch(r"[0-9a-f]{40}", baseline):
        raise BootstrapError("baseline_commit inválido")
    for case in smoke["cases"]:
        if not re.fullmatch(r"[A-Z0-9-]+", case["id"]):
            raise BootstrapError(f"ID de sandbox inseguro: {case['id']}")
    return {
        "tasks": tasks,
        "policy": policy,
        "plan": plan,
        "smoke": smoke,
        "baseline_commit": baseline,
        "smoke_sha256": sha256_bytes((pilot / "smoke-test.json").read_bytes()),
        "plan_sha256": sha256_bytes((pilot / "plano-execucao.json").read_bytes()),
    }


def sandbox_root_for(pilot: Path) -> Path:
    root = (pilot / ".sandboxes").resolve()
    expected = pilot.resolve() / ".sandboxes"
    if root != expected:
        raise BootstrapError("Destino de sandbox fora da raiz autorizada")
    return root


def collect_overlay(pilot: Path, repo: Path) -> dict[Path, Path]:
    overlay: dict[Path, Path] = {}
    for source in sorted(pilot.rglob("*")):
        relative = source.relative_to(pilot)
        if any(part in EXCLUDED_PARTS for part in relative.parts) or not source.is_file():
            continue
        if source.suffix == ".pyc":
            continue
        reason = sensitive_file_reason(relative)
        if reason:
            raise BootstrapError(f"Overlay bloqueado em {relative.as_posix()}: {reason}")
        overlay[OVERLAY_ROOT / relative] = source
    for relative in [Path("melhoria-continua/README.md"), Path("melhoria-continua/registros.json")]:
        source = repo / relative
        if not source.is_file():
            raise BootstrapError(f"Overlay obrigatório ausente: {relative.as_posix()}")
        overlay[relative] = source
    return overlay


def overlay_digest(overlay: dict[Path, Path]) -> str:
    digest = hashlib.sha256()
    for relative, source in sorted(overlay.items(), key=lambda item: item[0].as_posix()):
        digest.update(relative.as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(bytes.fromhex(sha256_file(source)))
    return digest.hexdigest()


def copy_overlay(overlay: dict[Path, Path], destination: Path) -> None:
    for relative, source in overlay.items():
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)


def export_baseline_with_git(repo: Path, commit: str, destination: Path) -> None:
    git = shutil.which("git")
    if not git:
        raise BootstrapError("Git não encontrado; G01 não pode exportar o baseline")
    head = subprocess.run([git, "rev-parse", "HEAD"], cwd=repo, check=True, capture_output=True, text=True).stdout.strip()
    if head != commit:
        raise BootstrapError(f"HEAD atual {head} diverge do baseline fixado {commit}")
    subprocess.run([git, "cat-file", "-e", f"{commit}^{{commit}}"], cwd=repo, check=True, capture_output=True)
    destination.mkdir(parents=True, exist_ok=False)
    archive = destination.parent / "baseline.tar"
    try:
        subprocess.run([git, "archive", "--format=tar", f"--output={archive}", commit], cwd=repo, check=True, capture_output=True)
        with tarfile.open(archive, "r:") as bundle:
            for member in bundle.getmembers():
                member_path = Path(member.name)
                if member_path.is_absolute() or ".." in member_path.parts:
                    raise BootstrapError(f"Caminho inseguro no archive: {member.name}")
            bundle.extractall(destination, filter="data")
    except (subprocess.CalledProcessError, tarfile.TarError) as exc:
        raise BootstrapError(f"Falha ao exportar o baseline: {exc}") from exc
    finally:
        archive.unlink(missing_ok=True)


def case_setup_hash(case: dict[str, Any], baseline: str, overlay_sha256: str) -> str:
    safe_case = {key: case[key] for key in ["id", "harness", "condition", "task_id", "execution_mode", "prompt_ref"]}
    payload = json.dumps({"version": 1, "baseline": baseline, "overlay_sha256": overlay_sha256, "case": safe_case}, sort_keys=True).encode("utf-8")
    return sha256_bytes(payload)


def case_manifest(context: dict[str, Any], case: dict[str, Any], overlay_sha256: str, setup_sha256: str, scanned_files: int) -> dict[str, Any]:
    return {
        "kind": "GraphEngineSandboxManifest",
        "version": 1,
        "gate": "G01",
        "status": "G01-created",
        "created_at": utc_now(),
        "case_id": case["id"],
        "harness": case["harness"],
        "condition": case["condition"],
        "task_id": case["task_id"],
        "execution_mode": case["execution_mode"],
        "prompt_ref": case["prompt_ref"],
        "baseline_commit": context["baseline_commit"],
        "baseline_source": "git-archive",
        "harness_overlay": "approved-working-tree-not-a-commit",
        "overlay_sha256": overlay_sha256,
        "setup_sha256": setup_sha256,
        "smoke_plan_sha256": context["smoke_sha256"],
        "paths": {"repo": "repo", "home": "home", "cache": "cache", "raw": "raw"},
        "disposable_profile": True,
        "credential_policy": {
            "status": "file-name-policy-passed",
            "files_checked": scanned_files,
            "violations": [],
            "note": "Política de nomes e origem controlada; não comprova ausência semântica de segredos.",
        },
        "installations_executed": 0,
        "model_calls_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_results_allowed": False,
        "source_tree_sha256": "",
    }


def existing_case_state(destination: Path, setup_sha256: str) -> str:
    if not destination.exists():
        return "missing"
    manifest_path = destination / "manifest.json"
    if not destination.is_dir() or not manifest_path.is_file():
        raise SandboxDivergence(f"Sandbox existente sem manifest válido: {destination}")
    try:
        manifest = load_json(manifest_path)
    except (OSError, json.JSONDecodeError) as exc:
        raise SandboxDivergence(f"Manifest ilegível em {destination}: {exc}") from exc
    if manifest.get("setup_sha256") != setup_sha256:
        raise SandboxDivergence(f"Configuração divergente em {destination}; nada foi sobrescrito")
    current_hash = hash_tree(destination)
    if manifest.get("source_tree_sha256") != current_hash:
        raise SandboxDivergence(f"Conteúdo divergente em {destination}; nada foi sobrescrito")
    return "unchanged"


def aggregate_manifest(context: dict[str, Any], root: Path, overlay_sha256: str) -> dict[str, Any]:
    cases = context["smoke"]["cases"]
    records = []
    for case in cases:
        path = root / case["id"] / "manifest.json"
        if not path.is_file():
            raise BootstrapError(f"Sandbox ausente após G01: {case['id']}")
        manifest = load_json(path)
        if manifest.get("source_tree_sha256") != hash_tree(path.parent):
            raise SandboxDivergence(f"Sandbox alterado durante consolidação: {case['id']}")
        records.append({
            "case_id": case["id"],
            "harness": case["harness"],
            "condition": case["condition"],
            "manifest": f"{case['id']}/manifest.json",
            "source_tree_sha256": manifest["source_tree_sha256"],
            "status": manifest["status"],
        })
    return {
        "kind": "GraphEngineSandboxBootstrap",
        "version": 1,
        "generated_at": utc_now(),
        "baseline_commit": context["baseline_commit"],
        "smoke_plan_sha256": context["smoke_sha256"],
        "executable_plan_sha256": context["plan_sha256"],
        "overlay_sha256": overlay_sha256,
        "sandbox_count": len(records),
        "gates": {
            "G00": "passed-local-validation",
            "G01": "created-and-verified",
            "G02": "blocked-installation-not-authorized-or-executed",
            "G03": "blocked",
            "G04": "blocked",
            "G05": "blocked",
            "G06": "blocked-cleanup-not-authorized-or-executed",
        },
        "installations_executed": 0,
        "model_calls_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_runs_executed": 0,
        "campaign_results_allowed": False,
        "credential_scan": "file-name-policy-passed-not-semantic-proof",
        "sandboxes": records,
    }


def dry_run(pilot: Path = PILOT, repo: Path = REPO) -> dict[str, Any]:
    context = load_and_validate(pilot)
    overlay = collect_overlay(pilot, repo)
    overlay_sha256 = overlay_digest(overlay)
    root = sandbox_root_for(pilot)
    return {
        "kind": "GraphEngineSandboxBootstrapDryRun",
        "version": 1,
        "mode": "dry-run",
        "actions_executed": 0,
        "baseline_commit": context["baseline_commit"],
        "overlay_sha256": overlay_sha256,
        "sandbox_root": str(root),
        "sandboxes": [{"case_id": case["id"], "path": str(root / case["id"]), "directories": ["repo", "home", "cache", "raw"]} for case in context["smoke"]["cases"]],
        "installations_executed": 0,
        "model_calls_executed": 0,
        "warning": "Dry-run não cria arquivos, não instala candidatos e não chama modelos.",
    }


def create_sandboxes(
    pilot: Path = PILOT,
    repo: Path = REPO,
    exporter: Callable[[Path, str, Path], None] = export_baseline_with_git,
) -> dict[str, Any]:
    context = load_and_validate(pilot)
    root = sandbox_root_for(pilot)
    overlay = collect_overlay(pilot, repo)
    overlay_sha256 = overlay_digest(overlay)
    cases = context["smoke"]["cases"]
    setup_hashes = {case["id"]: case_setup_hash(case, context["baseline_commit"], overlay_sha256) for case in cases}
    states = {case["id"]: existing_case_state(root / case["id"], setup_hashes[case["id"]]) for case in cases}
    if all(state == "unchanged" for state in states.values()):
        result = aggregate_manifest(context, root, overlay_sha256)
        result["operation"] = {"created": 0, "unchanged": EXPECTED_CASES}
        write_json(root / "manifest.json", result)
        return result

    root.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=".bootstrap-", dir=root))
    try:
        baseline = staging / "baseline"
        exporter(repo, context["baseline_commit"], baseline)
        assert_file_policy(baseline)
        created = 0
        for case in cases:
            case_id = case["id"]
            if states[case_id] == "unchanged":
                continue
            staged_case = staging / case_id
            repo_copy = staged_case / "repo"
            shutil.copytree(baseline, repo_copy)
            copy_overlay(overlay, repo_copy)
            for name in ["home", "cache", "raw"]:
                (staged_case / name).mkdir()
            scanned = assert_file_policy(repo_copy)
            manifest = case_manifest(context, case, overlay_sha256, setup_hashes[case_id], scanned)
            manifest["source_tree_sha256"] = hash_tree(staged_case)
            write_json(staged_case / "manifest.json", manifest)
            destination = root / case_id
            if destination.exists():
                raise SandboxDivergence(f"Destino surgiu durante a preparação: {destination}")
            os.replace(staged_case, destination)
            created += 1
        result = aggregate_manifest(context, root, overlay_sha256)
        result["operation"] = {"created": created, "unchanged": EXPECTED_CASES - created}
        write_json(root / "manifest.json", result)
        return result
    finally:
        shutil.rmtree(staging)


def status(pilot: Path = PILOT, repo: Path = REPO) -> dict[str, Any]:
    context = load_and_validate(pilot)
    root = sandbox_root_for(pilot)
    aggregate_path = root / "manifest.json"
    if not aggregate_path.is_file():
        return {"kind": "GraphEngineSandboxStatus", "ready_for_G02": False, "sandbox_count": 0, "reason": "Manifest agregado ausente", "installations_executed": 0, "model_calls_executed": 0}
    aggregate = load_json(aggregate_path)
    overlay_sha256 = overlay_digest(collect_overlay(pilot, repo))
    records = aggregate.get("sandboxes", [])
    valid = (
        aggregate.get("baseline_commit") == context["baseline_commit"]
        and aggregate.get("smoke_plan_sha256") == context["smoke_sha256"]
        and aggregate.get("overlay_sha256") == overlay_sha256
        and len(records) == EXPECTED_CASES
    )
    for record in records:
        case = next((item for item in context["smoke"]["cases"] if item["id"] == record.get("case_id")), None)
        path = root / record.get("case_id", "") / "manifest.json"
        if case is None or not path.is_file():
            valid = False
            break
        manifest = load_json(path)
        expected_setup = case_setup_hash(case, context["baseline_commit"], overlay_sha256)
        if (
            manifest.get("setup_sha256") != expected_setup
            or hash_tree(path.parent) != record.get("source_tree_sha256")
        ):
            valid = False
            break
    return {
        "kind": "GraphEngineSandboxStatus",
        "ready_for_G02": valid,
        "sandbox_count": len(records) if valid else 0,
        "manifest": str(aggregate_path),
        "gates": aggregate.get("gates", {}),
        "installations_executed": 0,
        "model_calls_executed": 0,
        "reason": "Nove sandboxes íntegros" if valid else "Manifest ausente, incompleto ou divergente",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Bootstrap G01: valida, cria ou inspeciona nove sandboxes locais.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="Somente planejar; não cria arquivos")
    mode.add_argument("--create-sandboxes", action="store_true", help="Executa exclusivamente G01")
    mode.add_argument("--status", action="store_true", help="Verifica manifests e integridade")
    args = parser.parse_args()
    try:
        if args.dry_run:
            result = dry_run()
        elif args.create_sandboxes:
            result = create_sandboxes()
        else:
            result = status()
    except (BootstrapError, OSError, json.JSONDecodeError, subprocess.CalledProcessError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if args.status and not result.get("ready_for_G02"):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
