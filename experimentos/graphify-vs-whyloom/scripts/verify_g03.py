#!/usr/bin/env python3
"""Verifica artefatos G03 sem gerar grafos, aceitar memória ou chamar modelos."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from bootstrap import PILOT, load_json, sha256_file, write_json
from verify_g02 import candidate_processes, hash_files, now

ROOT = PILOT / ".sandboxes"
EXPECTED_MEMORY_IDS = ("PBI-003", "PBI-005", "SETUP-001")
GENERATED_PREFIXES = ("graphify-out/", ".whyloom/")
GENERATED_FILES = {".gitignore", "whyloom.yaml"}
ALLOWED_INDEX_WARNINGS = {"LANG002", "CFG001", "CFG003"}
INTEGRATION_PATHS = (
    ".claude/skills/graphify", ".claude/skills/whyloom",
    ".copilot/skills/graphify", ".copilot/skills/whyloom",
    ".github/skills/graphify", ".github/skills/whyloom",
    ".vscode/extensions/graphify", ".vscode/extensions/whyloom",
)


def source_snapshot(repo: Path) -> dict[str, str]:
    """Hash do código comparável, excluindo somente artefatos G03 declarados."""
    result: dict[str, str] = {}
    for path in sorted(repo.rglob("*")):
        relative = path.relative_to(repo).as_posix()
        if path.is_symlink():
            raise RuntimeError(f"Link no código comparável: {relative}")
        if not path.is_file():
            continue
        if relative in GENERATED_FILES or relative.startswith(GENERATED_PREFIXES):
            continue
        result[relative] = sha256_file(path)
    return result


def code_matches_baseline(case: dict[str, Any]) -> bool:
    baseline_id = case["id"].replace(f"-{case['condition'].upper()}", "-BASELINE")
    candidate = ROOT / case["id"] / "repo"
    baseline = ROOT / baseline_id / "repo"
    return source_snapshot(candidate) == source_snapshot(baseline)


def unexpected_integrations(repo: Path) -> list[str]:
    return [relative for relative in INTEGRATION_PATHS if (repo / relative).exists()]


def graph_evidence(repo: Path) -> dict[str, Any]:
    output = repo / "graphify-out"
    graph_path = output / "graph.json"
    build_path = output / ".graphify_build.json"
    graph = load_json(graph_path)
    build = load_json(build_path)
    nodes = graph.get("nodes")
    edges = graph.get("edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise RuntimeError("Grafo Graphify sem listas nodes/edges")
    external_stub_ids = {
        node.get("id")
        for node in nodes
        if node.get("_origin") is None
        and isinstance(node.get("id"), str)
        and node.get("id")
        and node.get("external") is True
        and node.get("type") == "external"
        and node.get("file_type") == "concept"
        and not node.get("source_file")
    }
    imported_stub_ids = {
        edge.get("target")
        for edge in edges
        if edge.get("relation") in {"imports", "imports_from", "re_exports"}
        and edge.get("target") in external_stub_ids
    }
    non_ast_nodes = [node for node in nodes if node.get("_origin") != "ast"]
    invalid_non_ast_count = sum(node.get("id") not in external_stub_ids for node in non_ast_nodes)
    unreferenced_stub_count = len(external_stub_ids - imported_stub_ids)
    deterministic_nodes_only = invalid_non_ast_count == 0 and unreferenced_stub_count == 0
    code_only = build.get("code_only") is True
    return {
        "graph_sha256": sha256_file(graph_path),
        "build_sha256": sha256_file(build_path),
        "node_count": len(nodes),
        "edge_count": len(edges),
        "code_only": code_only,
        "ast_node_count": len(nodes) - len(non_ast_nodes),
        "external_import_stub_count": len(external_stub_ids),
        "invalid_non_ast_node_count": invalid_non_ast_count,
        "unreferenced_external_stub_count": unreferenced_stub_count,
        "deterministic_nodes_only": deterministic_nodes_only,
        "passed": code_only and deterministic_nodes_only and bool(nodes) and bool(edges),
    }


def memory_record_evidence(path: Path) -> dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    identifier = re.search(r"^id:\s*([A-Z][A-Z0-9_-]*)\s*$", text, re.MULTILINE)
    status = re.search(r"^status:\s*(draft|proposed|stable|accepted|implemented)\s*$", text, re.MULTILINE)
    record_id = identifier.group(1) if identifier else None
    record_status = status.group(1) if status else None
    verification = re.search(
        r"^verified:[ \t]*\n((?:(?:  -|    )[^\n]*\n)+)",
        text,
        re.MULTILINE,
    )
    entries = re.findall(
        r'^  - by: (human:\S+|process:\S+)\n    at: "([^"]+)"',
        verification.group(1) if verification else "",
        re.MULTILINE,
    )
    human_verified = len(entries) == 1 and entries[0][0].startswith("human:") and bool(entries[0][1])
    normalized = text
    if verification:
        normalized = text[:verification.start()] + "verified: normalized-human-review\n" + text[verification.end():]
    passed = record_id in EXPECTED_MEMORY_IDS and record_status == "stable" and human_verified
    return {
        "id": record_id,
        "status": record_status,
        "sha256": sha256_file(path),
        "content_sha256_without_verification": hashlib.sha256(normalized.encode("utf-8")).hexdigest(),
        "human_approved": human_verified,
        "passed": passed,
    }


def acceptance_evidence(path: Path) -> dict[str, Any]:
    payload = load_json(path)
    accepted = payload.get("accepted")
    accepted_ids = sorted(item for item in accepted if isinstance(item, str)) if isinstance(accepted, list) else []
    passed = all([
        len(accepted_ids) == len(EXPECTED_MEMORY_IDS),
        set(accepted_ids) == set(EXPECTED_MEMORY_IDS),
        payload.get("accepted_count") == len(EXPECTED_MEMORY_IDS),
        payload.get("skipped") == [],
        payload.get("reindexed") is True,
    ])
    return {
        "sha256": sha256_file(path),
        "accepted_ids": accepted_ids,
        "reindexed": payload.get("reindexed") is True,
        "passed": passed,
    }


def diagnostic_summary(diagnostics: list[dict[str, Any]]) -> dict[str, Any]:
    errors = Counter(item.get("code", "UNKNOWN") for item in diagnostics if item.get("severity") == "error")
    warnings = Counter(item.get("code", "UNKNOWN") for item in diagnostics if item.get("severity") == "warning")
    other = Counter(
        item.get("code", "UNKNOWN") for item in diagnostics
        if item.get("severity") not in {"error", "warning"}
    )
    return {
        "error_count": sum(errors.values()),
        "warning_count": sum(warnings.values()),
        "error_codes": dict(sorted(errors.items())),
        "warning_codes": dict(sorted(warnings.items())),
        "other_severity_codes": dict(sorted(other.items())),
        "unexpected_warning_codes": sorted(set(warnings) - ALLOWED_INDEX_WARNINGS),
    }


def whyloom_evidence(sandbox: Path) -> dict[str, Any]:
    repo = sandbox / "repo"
    index_path = sandbox / "g03-index.json"
    validate_path = sandbox / "g03-validate.json"
    doctor_path = sandbox / "g03-doctor.json"
    accept_path = sandbox / "g03-accept.json"
    index = load_json(index_path)
    validation = load_json(validate_path)
    doctor = load_json(doctor_path)
    acceptance = acceptance_evidence(accept_path)
    coverage_path = repo / ".whyloom/cache/coverage.json"
    coverage = load_json(coverage_path)
    records = [
        memory_record_evidence(repo / ".whyloom/records" / f"{identifier}.md")
        for identifier in EXPECTED_MEMORY_IDS
    ]
    diagnostics = diagnostic_summary(index.get("diagnostics", []))
    coverage_counts = coverage.get("coverage", {})
    full_coverage = (
        coverage_counts.get("files_total", 0) > 0
        and coverage_counts.get("files_assigned") == coverage_counts.get("files_total")
    )
    doctor_checks_ok = bool(doctor.get("checks")) and all(
        item.get("ok") is True for item in doctor["checks"]
    )
    passed = all([
        index.get("indexed") is True,
        index.get("records") == len(EXPECTED_MEMORY_IDS),
        validation.get("valid") is True,
        validation.get("records") == len(EXPECTED_MEMORY_IDS),
        not validation.get("errors"), not validation.get("warnings"),
        doctor.get("ready") is True, doctor_checks_ok,
        full_coverage,
        diagnostics["error_count"] == 0,
        not diagnostics["unexpected_warning_codes"],
        acceptance["passed"],
        all(record["passed"] for record in records),
    ])
    return {
        "coverage_sha256": sha256_file(coverage_path),
        "database_sha256": sha256_file(repo / ".whyloom/cache/graph.sqlite"),
        "evidence_sha256": {
            "index": sha256_file(index_path),
            "validation": sha256_file(validate_path),
            "doctor": sha256_file(doctor_path),
            "acceptance": sha256_file(accept_path),
        },
        "files_assigned": coverage_counts.get("files_assigned"),
        "files_total": coverage_counts.get("files_total"),
        "communities_total": coverage_counts.get("communities_total"),
        "communities_with_records": coverage_counts.get("communities_with_records"),
        "communities_missing_rationale": coverage_counts.get("communities_missing_rationale"),
        "index_valid": index.get("indexed") is True,
        "validation_valid": validation.get("valid") is True,
        "doctor_ready": doctor.get("ready") is True,
        "doctor_checks_ok": doctor_checks_ok,
        "diagnostics": diagnostics,
        "memory_records": records,
        "memory_acceptance": acceptance,
        "human_memory_approval": "approved" if acceptance["passed"] and all(record["human_approved"] for record in records) else "not-validated",
        "passed": passed,
    }


def evaluate_case(case: dict[str, Any]) -> dict[str, Any]:
    sandbox = ROOT / case["id"]
    repo = sandbox / "repo"
    base = {
        "case_id": case["id"],
        "harness": case["harness"],
        "condition": case["condition"],
        "code_unchanged": code_matches_baseline(case),
        "unexpected_integrations": unexpected_integrations(repo),
        "model_calls_executed": 0,
    }
    evidence = graph_evidence(repo) if case["condition"] == "graphify" else whyloom_evidence(sandbox)
    passed = base["code_unchanged"] and not base["unexpected_integrations"] and evidence["passed"]
    return {**base, **evidence, "status": "G03-artifacts-validated" if passed else "failed", "passed": passed}


def verify_baselines(smoke: dict[str, Any]) -> list[dict[str, Any]]:
    results = []
    for case in smoke["cases"]:
        if case["condition"] != "baseline":
            continue
        sandbox = ROOT / case["id"]
        g01 = load_json(sandbox / "manifest.json")
        unchanged = hash_files(sandbox, repo_only=True) == g01["source_tree_sha256"]
        artifacts_absent = not (sandbox / "repo/graphify-out").exists() and not (sandbox / "repo/.whyloom").exists()
        results.append({
            "case_id": case["id"],
            "code_unchanged": unchanged,
            "candidate_artifacts_absent": artifacts_absent,
            "passed": unchanged and artifacts_absent,
        })
    return results


def memory_hashes_match(candidates: list[dict[str, Any]]) -> bool:
    whyloom = [item for item in candidates if item["condition"] == "whyloom"]
    for identifier in EXPECTED_MEMORY_IDS:
        hashes = {
            record["content_sha256_without_verification"]
            for item in whyloom
            for record in item["memory_records"]
            if record["id"] == identifier
        }
        if len(hashes) != 1:
            return False
    return True


def verify(write_manifest: bool = False) -> dict[str, Any]:
    smoke = load_json(PILOT / "smoke-test.json")
    g02 = load_json(ROOT / "g02-manifest.json")
    baselines = verify_baselines(smoke)
    candidates = [evaluate_case(case) for case in smoke["cases"] if case["condition"] != "baseline"]
    graph_hashes = sorted({item["graph_sha256"] for item in candidates if item["condition"] == "graphify"})
    coverage_hashes = sorted({item["coverage_sha256"] for item in candidates if item["condition"] == "whyloom"})
    processes = candidate_processes()
    human_memory_approved = all(
        item.get("human_memory_approval") == "approved"
        for item in candidates
        if item["condition"] == "whyloom"
    )
    local_passed = all([
        g02.get("passed") is True,
        all(item["passed"] for item in baselines),
        all(item["passed"] for item in candidates),
        len(graph_hashes) == 1,
        len(coverage_hashes) == 1,
        memory_hashes_match(candidates),
        human_memory_approved,
        processes.get("matching_process_count") == 0,
    ])
    warning_codes: Counter[str] = Counter()
    for item in candidates:
        if item["condition"] == "whyloom":
            warning_codes.update(item["diagnostics"]["warning_codes"])
    result = {
        "kind": "GraphEngineG03Verification",
        "version": 1,
        "generated_at": now(),
        "status": "G03-passed-local-memory-approved" if local_passed else "G03-failed",
        "passed": local_passed,
        "ready_for_G04": False,
        "human_memory_approval": "approved" if human_memory_approved else "not-validated",
        "smoke_model_access_authorized": False,
        "sandbox_count": len(baselines) + len(candidates),
        "graphify_graphs": sum(item["condition"] == "graphify" for item in candidates),
        "whyloom_indexes": sum(item["condition"] == "whyloom" for item in candidates),
        "memory_records_per_whyloom_sandbox": len(EXPECTED_MEMORY_IDS),
        "graph_hashes": graph_hashes,
        "whyloom_coverage_hashes": coverage_hashes,
        "identical_memory_records_across_sandboxes": memory_hashes_match(candidates),
        "whyloom_index_warning_codes": dict(sorted(warning_codes.items())),
        "whyloom_coverage_limitation": "LANG002 indica gramáticas JavaScript/TypeScript ausentes; cobertura de arquivos não equivale a extração completa de símbolos.",
        "network_capture_performed": False,
        "process_evidence": processes,
        "model_calls_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_results_allowed": False,
        "gates": {
            "G00": "passed-local-validation",
            "G01": "created-and-verified",
            "G02": "passed-local",
            "G03": "passed-local-memory-approved" if local_passed else "failed",
            "G04": "blocked-smoke-model-access-required",
            "G05": "blocked",
            "G06": "blocked-cleanup-not-authorized-or-executed",
        },
        "baselines": baselines,
        "candidates": candidates,
    }
    if local_passed and write_manifest:
        for record in candidates:
            case_manifest = dict(record)
            case_manifest.update({
                "kind": "GraphEngineG03SandboxManifest",
                "version": 1,
                "generated_at": result["generated_at"],
                "human_memory_approval": result["human_memory_approval"],
                "smoke_model_access_authorized": False,
            })
            write_json(ROOT / record["case_id"] / "g03-manifest.json", case_manifest)
        write_json(ROOT / "g03-manifest.json", result)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Verifica G03 sem regenerar artefatos ou aceitar memória.")
    parser.add_argument("--write-manifest", action="store_true", help="Grava evidência sanitizada se os gates locais passarem")
    args = parser.parse_args()
    try:
        result = verify(write_manifest=args.write_manifest)
    except (OSError, RuntimeError, json.JSONDecodeError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
