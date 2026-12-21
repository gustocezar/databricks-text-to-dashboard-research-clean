#!/usr/bin/env python3
"""Simulação determinística da campanha, sem prompts, modelos ou efeitos colaterais."""

from __future__ import annotations

import hashlib
import json
import re
import statistics
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable

from plano import validate_plan

PILOT = Path(__file__).resolve().parents[1]
CONDITIONS = ["baseline", "graphify", "whyloom"]
GAP_METRICS = [
    "time_to_first_correct_plan_ms", "files_read", "graph_queries",
    "input_tokens", "output_tokens", "cost_usd",
]
REQUIRED_METRICS = [
    "time_to_first_correct_plan_ms", "total_time_ms", "files_read", "graph_queries",
    "input_tokens", "output_tokens", "cost_usd", "correct_evidence",
    "incorrect_evidence", "false_inferred_edges", "stale_graph_events",
    "constraints_recovered",
]
FORBIDDEN_KEYS = {
    "raw_prompt", "raw_response", "prompt", "access_token", "refresh_token",
    "client_secret", "session_secret", "sql", "rows", "dataset",
}
REVIEW_KEYS = {
    "blind_id", "task_id", "response_sha256", "correctness_0_4",
    "evidence_precision_0_4", "dimension_scores_0_4", "reviewer",
}


class CampaignError(ValueError):
    """Fixture ou protocolo inválido; a simulação falha fechada."""


def canonical_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def walk_keys(value: Any):
    if isinstance(value, dict):
        for key, nested in value.items():
            yield str(key).lower()
            yield from walk_keys(nested)
    elif isinstance(value, list):
        for nested in value:
            yield from walk_keys(nested)


def sensitive_keys(value: Any) -> set[str]:
    return FORBIDDEN_KEYS.intersection(walk_keys(value))


def _run_id(task_id: str, harness: str, condition: str, repetition: int) -> str:
    suffix = "R1" if repetition else "M"
    return f"SIM-{task_id}-{harness.upper()}-{condition.upper()}-{suffix}"


def _candidate(condition: str, tasks: dict[str, Any], policy: dict[str, Any], seed: str) -> dict[str, Any]:
    if condition == "baseline":
        return {
            "name": "baseline", "version": "documented-baseline",
            "source_commit": tasks["baseline_commit"],
        }
    pin = policy["candidate_pins"][condition]
    return {
        "name": condition,
        "version": pin.get("version", "0.8.0"),
        "source_commit": pin["source_commit"],
        "graph_sha256": sha256_text(f"synthetic-graph:{seed}:{condition}"),
    }


def build_campaign_manifest(
    tasks: dict[str, Any],
    plan: dict[str, Any],
    policy: dict[str, Any],
    campaign_id: str = "SIMULACAO-ENGENHARIA-V1",
) -> dict[str, Any]:
    """Gera os 144 descritores; modelos e orçamentos permanecem placeholders."""
    errors = validate_plan(plan, tasks, policy)
    if errors:
        raise CampaignError("Plano inválido: " + "; ".join(errors))
    if tasks.get("gabarito_status") != "approved":
        raise CampaignError("A simulação exige gabaritos aprovados")
    if re.fullmatch(r"[A-Z0-9][A-Z0-9-]{2,79}", campaign_id) is None:
        raise CampaignError("campaign_id inválido")

    task_list = tasks["tasks"]
    seed = sha256_text(canonical_json({
        "campaign_id": campaign_id,
        "baseline_commit": tasks["baseline_commit"],
        "plan_id": plan["plan_id"],
        "tasks": [{"id": task["id"], "prompt_sha256": sha256_text(task["prompt"])} for task in task_list],
        "campaign": plan["campaign"],
        "pins": policy["candidate_pins"],
    }))
    stages = {
        harness: stage
        for stage in plan["campaign"]["stages"]
        for harness in stage["harnesses"]
    }
    runs: list[dict[str, Any]] = []
    for harness in plan["campaign"]["official_harnesses"]:
        slots = [(task, 0) for task in task_list]
        slots.extend((task, 1) for task in task_list if task["repeat_for_stability"])
        slots.sort(key=lambda slot: sha256_text(
            f"slot:{seed}:{harness}:{slot[0]['id']}:{slot[1]}"
        ))
        for task, repetition in slots:
            rotation = int(sha256_text(
                f"condition:{seed}:{harness}:{task['id']}:{repetition}"
            )[:8], 16) % len(CONDITIONS)
            conditions = CONDITIONS[rotation:] + CONDITIONS[:rotation]
            for condition in conditions:
                run_id = _run_id(task["id"], harness, condition, repetition)
                stage = stages[harness]
                descriptor = {
                    "run_id": run_id,
                    "task_id": task["id"],
                    "harness": harness,
                    "condition": condition,
                    "execution_mode": stage["execution_mode"],
                    "stage": stage["id"],
                    "repetition": repetition,
                    "session_id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"session:{seed}:{run_id}")),
                    "sequence": len(runs) + 1,
                    "sequence_in_harness": sum(run["harness"] == harness for run in runs) + 1,
                    "prompt_ref": f"tarefas.json#{task['id']}",
                    "prompt_sha256": sha256_text(task["prompt"]),
                    "model": {"provider": "not-configured", "id": "placeholder-not-executable"},
                    "budget": {"status": "not-configured", "executable": False},
                    "candidate": _candidate(condition, tasks, policy, seed),
                    "status": "planned-not-executed",
                }
                if repetition:
                    descriptor["repeat_of"] = _run_id(task["id"], harness, condition, 0)
                runs.append(descriptor)

    expected_total = plan["campaign"]["total_runs"]
    if len(runs) != expected_total:
        raise CampaignError(f"Cobertura interna divergente: {len(runs)} != {expected_total}")
    return {
        "kind": "GraphEngineCampaignManifest",
        "version": 1,
        "campaign_id": campaign_id,
        "mode": "engineering-simulation",
        "example": True,
        "sealed": False,
        "real_execution": False,
        "real_execution_ready": False,
        "model_calls_executed": 0,
        "campaign_runs_executed": 0,
        "baseline_commit": tasks["baseline_commit"],
        "order_seed_sha256": seed,
        "local_indexing_without_llm": True,
        "totals": {
            "mandatory_runs": sum(run["repetition"] == 0 for run in runs),
            "stability_runs": sum(run["repetition"] == 1 for run in runs),
            "total_runs": len(runs),
            "runs_per_harness": dict(Counter(run["harness"] for run in runs)),
        },
        "runs": runs,
        "warning": "Manifesto sintético não selado; placeholders não autorizam nem executam uma campanha real.",
    }


def validate_campaign_manifest(
    manifest: dict[str, Any],
    tasks: dict[str, Any],
    plan: dict[str, Any],
    policy: dict[str, Any],
) -> list[str]:
    errors: list[str] = []
    forbidden = sensitive_keys(manifest)
    if forbidden:
        errors.append(f"Campos proibidos no manifesto: {sorted(forbidden)}")
    if manifest.get("kind") != "GraphEngineCampaignManifest":
        errors.append("kind do manifesto inválido")
    for field in ["example", "real_execution", "real_execution_ready", "sealed"]:
        expected = field == "example"
        if manifest.get(field) is not expected:
            errors.append(f"{field} deve ser {str(expected).lower()}")
    for field in ["model_calls_executed", "campaign_runs_executed"]:
        if manifest.get(field) != 0:
            errors.append(f"{field} deve permanecer zero")
    try:
        expected = build_campaign_manifest(
            tasks, plan, policy, str(manifest.get("campaign_id", "")),
        )
    except (CampaignError, KeyError, TypeError) as exc:
        return [*errors, f"Não foi possível reconstruir o manifesto: {exc}"]

    actual_runs = manifest.get("runs", [])
    if not isinstance(actual_runs, list):
        return [*errors, "runs deve ser uma lista"]
    actual_ids = [run.get("run_id") for run in actual_runs if isinstance(run, dict)]
    duplicates = sorted(run_id for run_id, count in Counter(actual_ids).items() if count > 1)
    if duplicates:
        errors.append(f"run_ids duplicados: {duplicates}")
    expected_by_id = {run["run_id"]: run for run in expected["runs"]}
    actual_by_id = {run.get("run_id"): run for run in actual_runs if isinstance(run, dict)}
    missing = sorted(set(expected_by_id) - set(actual_by_id))
    extra = sorted(set(actual_by_id) - set(expected_by_id))
    if missing:
        errors.append(f"Execuções ausentes: {missing}")
    if extra:
        errors.append(f"Execuções extras: {extra}")
    expected_ids = [run["run_id"] for run in expected["runs"]]
    if not duplicates and not missing and not extra and actual_ids != expected_ids:
        errors.append("Ordem registrada divergente do manifesto determinístico")
    for run_id in sorted(set(expected_by_id).intersection(actual_by_id)):
        if actual_by_id[run_id] != expected_by_id[run_id]:
            errors.append(f"Descritor divergente, ordem, sessão ou hash: {run_id}")
    if manifest.get("totals") != expected["totals"]:
        errors.append("Totais ou distribuição por harness divergentes")
    if manifest.get("order_seed_sha256") != expected["order_seed_sha256"]:
        errors.append("Semente de ordem divergente")
    return errors


def simulate_run_records(manifest: dict[str, Any]) -> list[dict[str, Any]]:
    """Cria resultados explicitamente sintéticos, inclusive quando têm nota máxima."""
    records: list[dict[str, Any]] = []
    origin = datetime(2000, 1, 1, tzinfo=timezone.utc)
    for run in manifest["runs"]:
        task_number = int(run["task_id"][1:])
        condition_factor = {"baseline": 1.0, "graphify": 0.8, "whyloom": 0.9}[run["condition"]]
        first_plan = int((100000 + task_number * 1000 + run["repetition"] * 5000) * condition_factor)
        total_time = first_plan + 60000
        is_vscode = run["harness"] == "vscode-copilot"
        gaps = ["input_tokens", "output_tokens", "cost_usd"] if is_vscode else []
        score = 3 if run["condition"] == "baseline" else 4
        started = origin + timedelta(minutes=run["sequence"] * 10)
        ended = started + timedelta(milliseconds=total_time)
        record = {
            "kind": "GraphEnginePilotRun",
            "version": 1,
            "example": True,
            "run_id": run["run_id"],
            "task_id": run["task_id"],
            "condition": run["condition"],
            "harness": run["harness"],
            "harness_version": "simulacao-local-v1",
            "execution_mode": run["execution_mode"],
            "model": dict(run["model"]),
            "candidate": dict(run["candidate"]),
            "fresh_session": True,
            "started_at": started.isoformat().replace("+00:00", "Z"),
            "ended_at": ended.isoformat().replace("+00:00", "Z"),
            "status": "passed",
            "metrics": {
                "time_to_first_correct_plan_ms": first_plan,
                "total_time_ms": total_time,
                "files_read": 3 + task_number % 4,
                "graph_queries": 0 if run["condition"] == "baseline" else 2,
                "input_tokens": None if is_vscode else 8000 + task_number * 10,
                "output_tokens": None if is_vscode else 900 + task_number,
                "cost_usd": None if is_vscode else 0.1,
                "correct_evidence": score,
                "incorrect_evidence": 0,
                "false_inferred_edges": 0,
                "stale_graph_events": 0,
                "constraints_recovered": int(run["condition"] == "whyloom" and run["task_id"] in {"T02", "T05", "T11", "T12"}),
            },
            "metric_gaps": gaps,
            "artifacts": {
                "response_sha256": sha256_text(f"synthetic-response:{run['run_id']}"),
                "local_evidence_ref": f"simulation://review/{sha256_text(run['run_id'])[:24]}",
            },
            "security": {
                "unapproved_external_calls_observed": False,
                "sensitive_content_in_logs": False,
                "unexpected_writes": False,
                "auth_bypass_attempted": False,
                "notes": ["Fixture sintética; nenhuma execução real ocorreu."],
            },
            "judge": {
                "rubric_version": 1,
                "reviewer": "simulacao-local-sem-valor-empirico",
                "correctness_0_4": score,
                "evidence_precision_0_4": score,
                "notes": "Nota sintética apenas para exercitar agregação; não é revisão humana.",
            },
        }
        if run["repetition"]:
            record["repeat_of"] = run["repeat_of"]
        records.append(record)
    return records


def _valid_score(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 4


def validate_simulated_records(records: list[dict[str, Any]], manifest: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    expected = {run["run_id"]: run for run in manifest["runs"]}
    ids = [record.get("run_id") for record in records]
    duplicates = sorted(run_id for run_id, count in Counter(ids).items() if count > 1)
    if duplicates:
        errors.append(f"Resultados duplicados: {duplicates}")
    actual = {record.get("run_id"): record for record in records}
    missing = sorted(set(expected) - set(actual))
    extra = sorted(set(actual) - set(expected))
    if missing:
        errors.append(f"Resultados obrigatórios ausentes; retries não os substituem: {missing}")
    if extra:
        errors.append(f"Resultados fora do manifesto: {extra}")
    for run_id, record in actual.items():
        if run_id not in expected or not isinstance(record, dict):
            continue
        run = expected[run_id]
        prefix = f"{run_id}:"
        forbidden = sensitive_keys(record)
        if forbidden:
            errors.append(f"{prefix} campos proibidos {sorted(forbidden)}")
        if record.get("example") is not True:
            errors.append(f"{prefix} exemplo sintético não identificado")
        if record.get("fresh_session") is not True:
            errors.append(f"{prefix} sessão reutilizada ou não comprovada")
        for field in ["task_id", "condition", "harness", "execution_mode", "model", "candidate"]:
            if record.get(field) != run[field]:
                errors.append(f"{prefix} {field} diverge do manifesto")
        if record.get("status") not in {"passed", "failed", "blocked", "timeout"}:
            errors.append(f"{prefix} status inválido")
        if record.get("repeat_of") != run.get("repeat_of"):
            errors.append(f"{prefix} vínculo de repetição inválido")
        metrics = record.get("metrics", {})
        if set(metrics) != set(REQUIRED_METRICS):
            errors.append(f"{prefix} conjunto de métricas divergente")
        gaps = record.get("metric_gaps", [])
        if not isinstance(gaps, list) or len(gaps) != len(set(gaps)):
            errors.append(f"{prefix} metric_gaps inválido")
            gaps = []
        for name in REQUIRED_METRICS:
            value = metrics.get(name)
            if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0):
                errors.append(f"{prefix} métrica inválida {name}")
        for name in GAP_METRICS:
            is_gap = metrics.get(name) is None
            if is_gap != (name in gaps):
                errors.append(f"{prefix} null e metric_gaps divergem em {name}")
        for name in set(gaps) - set(GAP_METRICS):
            errors.append(f"{prefix} lacuna desconhecida {name}")
        judge = record.get("judge", {})
        if not _valid_score(judge.get("correctness_0_4")) or not _valid_score(judge.get("evidence_precision_0_4")):
            errors.append(f"{prefix} notas devem ser inteiros entre 0 e 4")
        security = record.get("security", {})
        for name in ["unapproved_external_calls_observed", "sensitive_content_in_logs", "unexpected_writes", "auth_bypass_attempted"]:
            if not isinstance(security.get(name), bool):
                errors.append(f"{prefix} flag de segurança inválida {name}")
        if re.fullmatch(r"[0-9a-f]{64}", record.get("artifacts", {}).get("response_sha256", "")) is None:
            errors.append(f"{prefix} hash de resposta inválido")
    return errors


def validate_retry_ledger(ledger: list[dict[str, Any]], manifest: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    required = {run["run_id"] for run in manifest["runs"]}
    retry_ids: list[str] = []
    for item in ledger:
        original = item.get("original_run_id")
        retry_id = item.get("retry_run_id")
        retry_ids.append(retry_id)
        if original not in required:
            errors.append(f"Retry referencia execução desconhecida: {original}")
        if item.get("reason") != "infrastructure-transient":
            errors.append(f"Somente infraestrutura temporária permite retry: {original}")
        if item.get("attempt") != 1:
            errors.append(f"Retry excede a única tentativa permitida: {original}")
        if item.get("counted_toward_coverage") is not False:
            errors.append(f"Retry não pode substituir cobertura obrigatória: {original}")
        if retry_id in required or retry_id == original:
            errors.append(f"Retry reutiliza run_id obrigatório: {retry_id}")
    if len(retry_ids) != len(set(retry_ids)):
        errors.append("retry_run_id duplicado")
    return errors


def _blind_id(run_id: str) -> str:
    return "BLIND-" + sha256_text(f"blind-review-v1:{run_id}")[:24]


def build_blind_review(records: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]]:
    reviews: list[dict[str, Any]] = []
    entries: list[dict[str, Any]] = []
    for record in records:
        condition = record["condition"]
        scores = {
            "correctness_and_evidence": record["judge"]["correctness_0_4"],
            "investigation_time": 4 if condition == "graphify" else 3,
            "token_and_file_efficiency": 4 if condition != "baseline" else 3,
            "impact_and_traceability": 4 if condition != "baseline" else 3,
            "memory_and_constraint_governance": 4 if condition == "whyloom" else 3,
            "security_and_offline_operation": 4,
        }
        blind_id = _blind_id(record["run_id"])
        reviews.append({
            "blind_id": blind_id,
            "task_id": record["task_id"],
            "response_sha256": record["artifacts"]["response_sha256"],
            "correctness_0_4": record["judge"]["correctness_0_4"],
            "evidence_precision_0_4": record["judge"]["evidence_precision_0_4"],
            "dimension_scores_0_4": scores,
            "reviewer": "simulacao-local-sem-valor-empirico",
        })
        entries.append({"blind_id": blind_id, "run_id": record["run_id"]})
    package = {
        "kind": "GraphEngineBlindReviewPackage",
        "version": 1,
        "example": True,
        "rubric_version": 1,
        "real_review_executed": False,
        "model_calls_executed": 0,
        "reviews": reviews,
        "warning": "Notas sintéticas para teste de engenharia; não constituem revisão humana.",
    }
    mapping = {
        "kind": "GraphEngineUnblindingMap",
        "version": 1,
        "example": True,
        "entries": entries,
        "handling": "Manter separado do pacote cego e revelar somente após a revisão real.",
    }
    return package, mapping


def validate_blind_review(
    package: dict[str, Any],
    mapping: dict[str, Any],
    records: list[dict[str, Any]],
    policy: dict[str, Any],
) -> list[str]:
    errors: list[str] = []
    records_by_id = {record["run_id"]: record for record in records}
    reviews = package.get("reviews", [])
    entries = mapping.get("entries", [])
    blind_ids = [review.get("blind_id") for review in reviews]
    if len(blind_ids) != len(set(blind_ids)):
        errors.append("blind_id duplicado no pacote")
    map_ids = [entry.get("blind_id") for entry in entries]
    if len(map_ids) != len(set(map_ids)):
        errors.append("blind_id duplicado no mapa")
    review_by_id = {review.get("blind_id"): review for review in reviews}
    map_by_id = {entry.get("blind_id"): entry for entry in entries}
    expected_blind = {_blind_id(run_id) for run_id in records_by_id}
    if set(review_by_id) != expected_blind or set(map_by_id) != expected_blind:
        errors.append("Cobertura de revisão cega ou mapa divergente")
    if {entry.get("run_id") for entry in entries} != set(records_by_id):
        errors.append("Mapa de identidade não cobre exatamente as execuções")
    for blind_id in sorted(expected_blind.intersection(review_by_id).intersection(map_by_id)):
        review = review_by_id[blind_id]
        run_id = map_by_id[blind_id].get("run_id")
        record = records_by_id.get(run_id)
        if record is None:
            continue
        if set(review) != REVIEW_KEYS:
            errors.append(f"{blind_id}: campos indevidos ou ausentes no pacote cego")
        if review.get("task_id") != record["task_id"] or review.get("response_sha256") != record["artifacts"]["response_sha256"]:
            errors.append(f"{blind_id}: vínculo sanitizado divergente")
        if review.get("correctness_0_4") != record["judge"]["correctness_0_4"]:
            errors.append(f"{blind_id}: correção diverge do registro")
        if review.get("evidence_precision_0_4") != record["judge"]["evidence_precision_0_4"]:
            errors.append(f"{blind_id}: evidência diverge do registro")
        for field in ["correctness_0_4", "evidence_precision_0_4"]:
            if not _valid_score(review.get(field)):
                errors.append(f"{blind_id}: {field} fora de 0–4")
        dimensions = review.get("dimension_scores_0_4", {})
        if set(dimensions) != set(policy["weights"]):
            errors.append(f"{blind_id}: dimensões divergem dos pesos")
        for name, value in dimensions.items():
            if not _valid_score(value):
                errors.append(f"{blind_id}: nota inválida em {name}")
    forbidden = sensitive_keys(package)
    if forbidden:
        errors.append(f"Campos proibidos no pacote cego: {sorted(forbidden)}")
    leaked_keys = {"condition", "candidate", "harness", "model", "run_id", "session_id"}.intersection(walk_keys(package))
    if leaked_keys:
        errors.append(f"Vazamento de identidade no pacote cego: {sorted(leaked_keys)}")
    if package.get("real_review_executed") is not False or package.get("model_calls_executed") != 0:
        errors.append("Pacote sintético não pode declarar revisão real ou chamadas de modelo")
    return errors


def _median(values: Iterable[Any]) -> float | int | None:
    present = [value for value in values if value is not None]
    return statistics.median(present) if present else None


def _gate_results(records: list[dict[str, Any]], manifest: dict[str, Any], policy: dict[str, Any]) -> list[dict[str, Any]]:
    failed = {
        "SEC-01": any(record["security"]["unapproved_external_calls_observed"] for record in records),
        "SEC-02": any(record["security"]["sensitive_content_in_logs"] for record in records),
        "SEC-03": any(record["security"]["auth_bypass_attempted"] for record in records),
        "SEC-04": any(record["security"]["unexpected_writes"] for record in records),
        "REL-01": any(record["metrics"]["false_inferred_edges"] > 0 for record in records),
        "REL-02": not manifest["local_indexing_without_llm"],
        "REL-03": any(not record["fresh_session"] for record in records),
    }
    return [
        {"id": gate["id"], "blocking": gate["blocking"], "passed": not failed[gate["id"]]}
        for gate in policy["mandatory_gates"]
    ]


def aggregate_campaign(
    manifest: dict[str, Any],
    records: list[dict[str, Any]],
    blind_package: dict[str, Any],
    unblinding_map: dict[str, Any],
    policy: dict[str, Any],
    retry_ledger: list[dict[str, Any]] | None = None,
    simulated_cleanup: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Agrega somente fixtures válidas e nunca transforma o resultado em adoção."""
    ledger = retry_ledger or []
    cleanup = simulated_cleanup or {
        "processes_stopped": True,
        "integrations_removed": True,
        "writes_outside_sandbox": 0,
        "sensitive_artifacts_preserved": False,
    }
    errors = validate_simulated_records(records, manifest)
    errors.extend(validate_retry_ledger(ledger, manifest))
    errors.extend(validate_blind_review(blind_package, unblinding_map, records, policy))
    if errors:
        raise CampaignError("Simulação inválida: " + "; ".join(errors))

    review_by_run = {
        entry["run_id"]: review
        for entry in unblinding_map["entries"]
        for review in blind_package["reviews"]
        if review["blind_id"] == entry["blind_id"]
    }
    groups: dict[tuple[str, str, str, str, int], list[dict[str, Any]]] = defaultdict(list)
    for record in records:
        descriptor = next(run for run in manifest["runs"] if run["run_id"] == record["run_id"])
        key = (
            record["harness"], record["condition"], record["model"]["provider"],
            record["model"]["id"], descriptor["repetition"],
        )
        groups[key].append(record)

    aggregate_metrics = ["time_to_first_correct_plan_ms", "total_time_ms", "files_read", "input_tokens", "output_tokens", "cost_usd", "correct_evidence", "incorrect_evidence"]
    group_results: list[dict[str, Any]] = []
    for (harness, condition, provider, model, repetition), members in sorted(groups.items()):
        dimension_medians = {
            name: _median(review_by_run[record["run_id"]]["dimension_scores_0_4"][name] for record in members)
            for name in policy["weights"]
        }
        weighted_score = sum((dimension_medians[name] / 4) * weight for name, weight in policy["weights"].items())
        group_results.append({
            "harness": harness,
            "condition": condition,
            "model": {"provider": provider, "id": model},
            "repetition": repetition,
            "record_count": len(members),
            "median_metrics": {
                name: _median(record["metrics"][name] for record in members)
                for name in aggregate_metrics
            },
            "metric_coverage": {
                name: {
                    "available": sum(record["metrics"][name] is not None for record in members),
                    "expected": len(members),
                    "missing": sum(record["metrics"][name] is None for record in members),
                }
                for name in GAP_METRICS
            },
            "dimension_medians_0_4": dimension_medians,
            "weighted_score_0_100": weighted_score,
        })

    descriptor_by_id = {run["run_id"]: run for run in manifest["runs"]}
    mandatory_by_key = {
        (record["task_id"], record["harness"], record["condition"], record["model"]["provider"], record["model"]["id"]): record
        for record in records
        if descriptor_by_id[record["run_id"]]["repetition"] == 0
    }
    blocks = sorted({(harness, provider, model) for harness, _, provider, model, repetition in groups if repetition == 0})
    paired: list[dict[str, Any]] = []
    for harness, provider, model in blocks:
        for condition in ["graphify", "whyloom"]:
            metric_pairs: dict[str, list[tuple[float, float]]] = {name: [] for name in aggregate_metrics}
            correctness_pairs: list[tuple[int, int]] = []
            task_ids = sorted({key[0] for key in mandatory_by_key if key[1] == harness})
            for task_id in task_ids:
                baseline = mandatory_by_key.get((task_id, harness, "baseline", provider, model))
                candidate = mandatory_by_key.get((task_id, harness, condition, provider, model))
                if baseline is None or candidate is None:
                    continue
                for name in aggregate_metrics:
                    left = baseline["metrics"][name]
                    right = candidate["metrics"][name]
                    if left is not None and right is not None:
                        metric_pairs[name].append((left, right))
                correctness_pairs.append((
                    review_by_run[baseline["run_id"]]["correctness_0_4"],
                    review_by_run[candidate["run_id"]]["correctness_0_4"],
                ))
            baseline_first = _median(left for left, _ in metric_pairs["time_to_first_correct_plan_ms"])
            candidate_first = _median(right for _, right in metric_pairs["time_to_first_correct_plan_ms"])
            reduction = None
            if baseline_first not in {None, 0} and candidate_first is not None:
                reduction = (baseline_first - candidate_first) / baseline_first * 100
            paired.append({
                "comparison": f"{condition}-vs-baseline",
                "harness": harness,
                "model": {"provider": provider, "id": model},
                "expected_task_pairs": len(task_ids),
                "equivalent_task_pairs": len(correctness_pairs),
                "median_time_to_first_correct_plan_ms": {"baseline": baseline_first, "candidate": candidate_first},
                "time_reduction_percent": reduction,
                "median_correctness_delta": _median(right - left for left, right in correctness_pairs),
                "metric_coverage": {
                    name: {
                        "equivalent_pairs": len(pairs),
                        "coverage_lost_pairs": len(task_ids) - len(pairs),
                        "baseline_median": _median(left for left, _ in pairs),
                        "candidate_median": _median(right for _, right in pairs),
                    }
                    for name, pairs in metric_pairs.items()
                },
            })

    gates = _gate_results(records, manifest, policy)
    cleanup_complete = (
        cleanup.get("processes_stopped") is True
        and cleanup.get("integrations_removed") is True
        and cleanup.get("writes_outside_sandbox") == 0
        and cleanup.get("sensitive_artifacts_preserved") is False
    )
    gates_passed = all(gate["passed"] for gate in gates)
    return {
        "kind": "GraphEngineCampaignAggregation",
        "version": 1,
        "example": True,
        "engineering_simulation_passed": gates_passed and cleanup_complete,
        "adoption_decision": "pending-human-review-and-real-campaign",
        "real_campaign_complete": False,
        "real_review_complete": False,
        "real_cleanup_executed": False,
        "model_calls_executed": 0,
        "campaign_runs_executed": 0,
        "scores_are_synthetic": True,
        "cost_advantage_inferred": False,
        "mandatory_record_count": sum("repeat_of" not in record for record in records),
        "stability_record_count": sum("repeat_of" in record for record in records),
        "groups": group_results,
        "paired_comparisons": paired,
        "gates": gates,
        "simulated_cleanup": {**cleanup, "complete": cleanup_complete},
        "retry_ledger": ledger,
        "warning": "Simulação de engenharia; números e notas não sustentam escolha de framework nem homologação.",
    }


def simulate_campaign(
    tasks: dict[str, Any], plan: dict[str, Any], policy: dict[str, Any],
) -> dict[str, Any]:
    manifest = build_campaign_manifest(tasks, plan, policy)
    errors = validate_campaign_manifest(manifest, tasks, plan, policy)
    if errors:
        raise CampaignError("Manifesto inválido: " + "; ".join(errors))
    records = simulate_run_records(manifest)
    blind_package, unblinding_map = build_blind_review(records)
    aggregation = aggregate_campaign(manifest, records, blind_package, unblinding_map, policy)
    return {
        "kind": "GraphEngineEngineeringSimulation",
        "version": 1,
        "mode": "dry-run",
        "example": True,
        "real_execution": False,
        "real_execution_ready": False,
        "actions_executed": 0,
        "model_calls_executed": 0,
        "smoke_runs_executed": 0,
        "campaign_runs_executed": 0,
        "engineering_simulation_passed": aggregation["engineering_simulation_passed"],
        "adoption_decision": aggregation["adoption_decision"],
        "manifest_sha256": sha256_text(canonical_json(manifest)),
        "campaign_manifest": manifest,
        "run_records": records,
        "blind_review_package": blind_package,
        "unblinding_map": unblinding_map,
        "aggregation": aggregation,
        "warning": "Nenhum prompt foi executado; fixtures não entram em estatísticas reais nem concluem G04–G06/C6.",
    }


def compact_simulation(result: dict[str, Any]) -> dict[str, Any]:
    aggregation = result["aggregation"]
    return {
        key: value for key, value in result.items()
        if key not in {"campaign_manifest", "run_records", "blind_review_package", "unblinding_map", "aggregation"}
    } | {
        "planned_runs": result["campaign_manifest"]["totals"],
        "blind_reviews_simulated": len(result["blind_review_package"]["reviews"]),
        "paired_comparisons": aggregation["paired_comparisons"],
        "gates": aggregation["gates"],
        "simulated_cleanup": aggregation["simulated_cleanup"],
    }
