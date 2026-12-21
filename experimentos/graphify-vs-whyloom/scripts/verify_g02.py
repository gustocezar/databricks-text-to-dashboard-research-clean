#!/usr/bin/env python3
"""Verifica e registra G02 sem instalar, gerar grafos ou chamar modelos."""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bootstrap import PILOT, load_json, sha256_file, write_json

ROOT = PILOT / ".sandboxes"
STATE_FILES = {"manifest.json", "g02-manifest.json"}
OPTIONAL_MODULES = ["mcp", "watchdog", "openai"]
INTEGRATION_PATHS = [
    ".claude/skills/graphify", ".claude/skills/whyloom",
    ".copilot/skills/graphify", ".copilot/skills/whyloom",
    ".github/skills/graphify", ".github/skills/whyloom",
    ".vscode/extensions/graphify", ".vscode/extensions/whyloom",
    "graphify-out", ".whyloom",
]
METADATA_CODE = r'''
import importlib.metadata as md
import importlib.util
import json
import platform
packages = {d.metadata["Name"].lower(): d.version for d in md.distributions() if d.metadata["Name"]}
result = {"packages": packages, "python": platform.python_version(), "optional_modules": {name: importlib.util.find_spec(name) is not None for name in ["mcp", "watchdog", "openai"]}}
for name in ["graphifyy", "whyloom"]:
    if name in packages:
        raw = md.distribution(name).read_text("direct_url.json")
        result.setdefault("direct_url", {})[name] = json.loads(raw) if raw else None
print(json.dumps(result))
'''


def now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def hash_files(root: Path, repo_only: bool = False) -> str:
    digest = hashlib.sha256()
    paths = (root / "repo").rglob("*") if repo_only else root.rglob("*")
    for path in sorted(paths):
        relative = path.relative_to(root)
        if not repo_only and relative.as_posix() in STATE_FILES:
            continue
        if path.is_symlink():
            target = path.resolve()
            try:
                target.relative_to(root.resolve())
                target_within_sandbox = True
            except ValueError:
                target_within_sandbox = False
            interpreter_link = relative.as_posix().startswith("home/venv/bin/python")
            if not target_within_sandbox and not interpreter_link:
                raise RuntimeError(f"Link sai do sandbox: {relative.as_posix()}")
            digest.update(relative.as_posix().encode("utf-8"))
            digest.update(b"\0symlink\0")
            digest.update(os.readlink(path).encode("utf-8"))
            continue
        if not path.is_dir() and not path.is_file():
            raise RuntimeError(f"Tipo de arquivo inseguro: {relative.as_posix()}")
        if path.is_dir():
            continue
        digest.update(relative.as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(bytes.fromhex(sha256_file(path)))
    return digest.hexdigest()


def metadata(python: Path) -> dict[str, Any]:
    completed = subprocess.run([str(python), "-c", METADATA_CODE], check=True, capture_output=True, text=True, timeout=30)
    return json.loads(completed.stdout)


def venv_python(sandbox: Path) -> Path:
    return sandbox / "home/venv/Scripts/python.exe" if os.name == "nt" else sandbox / "home/venv/bin/python"


def entrypoint(sandbox: Path, name: str) -> Path:
    return sandbox / f"home/venv/Scripts/{name}.exe" if os.name == "nt" else sandbox / f"home/venv/bin/{name}"


def unexpected_integrations(sandbox: Path) -> list[str]:
    return [relative for relative in INTEGRATION_PATHS if (sandbox / "repo" / relative).exists()]


def evaluate_case(case: dict[str, Any], pins: dict[str, Any]) -> dict[str, Any]:
    sandbox = ROOT / case["id"]
    g01 = load_json(sandbox / "manifest.json")
    condition = case["condition"]
    code_unchanged = hash_files(sandbox, repo_only=True) == g01["source_tree_sha256"]
    integrations = unexpected_integrations(sandbox)
    base = {
        "case_id": case["id"], "harness": case["harness"], "condition": condition,
        "baseline_commit": g01["baseline_commit"], "code_unchanged": code_unchanged,
        "unexpected_integrations": integrations, "model_calls_executed": 0,
    }
    if condition == "baseline":
        passed = code_unchanged and not integrations and not (sandbox / "home/venv").exists()
        return {**base, "status": "baseline-clean" if passed else "failed", "passed": passed, "candidate_installed": False}

    python = venv_python(sandbox)
    if not python.is_file():
        return {**base, "status": "failed", "passed": False, "error": "Ambiente Python isolado ausente"}
    observed = metadata(python)
    packages = observed["packages"]
    candidate_version = packages.get(condition if condition == "whyloom" else "graphifyy")
    other_candidate = "whyloom" if condition == "graphify" else "graphifyy"
    expected = pins[condition]
    version_ok = candidate_version == expected.get("version", candidate_version)
    commit = observed.get("direct_url", {}).get(condition, {})
    commit_id = (commit or {}).get("vcs_info", {}).get("commit_id")
    commit_ok = commit_id == expected["source_commit"] if condition == "whyloom" else True
    executable = entrypoint(sandbox, condition)
    optional_absent = not any(observed["optional_modules"].values())
    command_ok = False
    version_output = None
    if executable.is_file():
        command = [str(executable), "--version"] if condition == "graphify" else [str(executable), "--help"]
        completed = subprocess.run(command, capture_output=True, text=True, timeout=30)
        command_ok = completed.returncode == 0
        if condition == "graphify":
            version_output = completed.stdout.strip()
            command_ok = command_ok and expected["version"] in version_output
    passed = all([
        code_unchanged, not integrations, version_ok, commit_ok, command_ok,
        other_candidate not in packages, optional_absent,
    ])
    return {
        **base,
        "status": "G02-installed" if passed else "failed",
        "passed": passed,
        "candidate_installed": True,
        "package": expected["package"],
        "package_version": candidate_version,
        "expected_version": expected.get("version"),
        "source_commit_expected": expected["source_commit"],
        "source_commit_observed": commit_id if condition == "whyloom" else None,
        "source_commit_evidence": "direct_url.json" if condition == "whyloom" else "upstream release and pyproject reviewed; PyPI package version verified",
        "python_version": observed["python"],
        "package_count": len(packages),
        "other_candidate_absent": other_candidate not in packages,
        "optional_modules_absent": OPTIONAL_MODULES,
        "optional_extras_absent": optional_absent,
        "entrypoint_verified": command_ok,
        "version_output": version_output,
        "installed_tree_sha256": hash_files(sandbox),
    }


def global_evidence() -> dict[str, Any]:
    return {
        "global_graphify_absent_from_PATH": shutil.which("graphify") is None,
        "global_whyloom_absent_from_PATH": shutil.which("whyloom") is None,
        "global_graphify_module_absent": importlib.util.find_spec("graphify") is None,
        "global_whyloom_module_absent": importlib.util.find_spec("whyloom") is None,
    }


def candidate_processes() -> dict[str, Any]:
    if not shutil.which("ps"):
        return {"supported": False, "matching_processes": None}
    completed = subprocess.run(["ps", "-ax", "-o", "command="], check=True, capture_output=True, text=True)
    marker = f"{ROOT}{os.sep}"
    matches = [line for line in completed.stdout.splitlines() if marker in line and "/home/venv/" in line]
    return {"supported": True, "matching_process_count": len(matches)}


def verify(write_manifest: bool = False) -> dict[str, Any]:
    smoke = load_json(PILOT / "smoke-test.json")
    policy = load_json(PILOT / "criterios-decisao.json")
    pins = policy["candidate_pins"]
    records = [evaluate_case(case, pins) for case in smoke["cases"]]
    globals_observed = global_evidence()
    processes = candidate_processes()
    passed = all(record["passed"] for record in records) and all(globals_observed.values()) and processes.get("matching_process_count") == 0
    result = {
        "kind": "GraphEngineG02Verification",
        "version": 1,
        "generated_at": now(),
        "status": "G02-passed-local" if passed else "G02-failed",
        "passed": passed,
        "sandbox_count": len(records),
        "candidate_installations": sum(record["candidate_installed"] for record in records),
        "clean_baselines": sum(record["status"] == "baseline-clean" for record in records),
        "gates": {"G00": "passed-local-validation", "G01": "created-and-verified", "G02": "passed-local" if passed else "failed", "G03": "blocked", "G04": "blocked", "G05": "blocked", "G06": "blocked-cleanup-not-authorized-or-executed"},
        "global_evidence": globals_observed,
        "process_evidence": processes,
        "model_calls_executed": 0,
        "graph_builds_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_results_allowed": False,
        "sandboxes": records,
    }
    if passed and write_manifest:
        for record in records:
            case_manifest = dict(record)
            case_manifest.update({"kind": "GraphEngineG02SandboxManifest", "version": 1, "generated_at": result["generated_at"]})
            write_json(ROOT / record["case_id"] / "g02-manifest.json", case_manifest)
        write_json(ROOT / "g02-manifest.json", result)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Verifica G02 sem instalar candidatos ou chamar modelos.")
    parser.add_argument("--write-manifest", action="store_true", help="Grava evidência sanitizada somente se todos os gates passarem")
    args = parser.parse_args()
    try:
        result = verify(write_manifest=args.write_manifest)
    except (OSError, RuntimeError, subprocess.SubprocessError, json.JSONDecodeError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
