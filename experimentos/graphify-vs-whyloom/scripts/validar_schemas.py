#!/usr/bin/env python3
"""Validação JSON Schema 2020-12 completa dos documentos e fixtures do piloto."""

from __future__ import annotations

import json
import sys
from importlib.metadata import version
from typing import Any

try:
    import jsonschema
    import yaml
except ImportError:  # pragma: no cover - mensagem para ambiente ainda não preparado
    print("ERRO: use requirements-ci.txt em ambiente isolado para validar schemas e workflow.", file=sys.stderr)
    raise SystemExit(2)

from campanha import build_blind_review, build_campaign_manifest, simulate_run_records
from plano import PILOT, load_context, load_json


def validate_instance(validator: jsonschema.Draft202012Validator, instance: Any, label: str) -> list[str]:
    errors = []
    for error in validator.iter_errors(instance):
        path = "/".join(str(part) for part in error.absolute_path) or "<raiz>"
        errors.append(f"{label} em {path}: {error.message}")
    return errors


def main() -> int:
    workflow_path = PILOT.parents[1] / ".github/workflows/experimentos-graph-engine.yml"
    try:
        workflow = yaml.safe_load(workflow_path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        print(f"ERRO: workflow YAML inválido: {exc}", file=sys.stderr)
        return 1
    if not isinstance(workflow, dict) or not isinstance(workflow.get("jobs"), dict):
        print("ERRO: workflow deve conter jobs em um mapeamento válido", file=sys.stderr)
        return 1

    plan, tasks, policy, _ = load_context(PILOT)
    manifest = build_campaign_manifest(tasks, plan, policy)
    records = simulate_run_records(manifest)
    blind_package, _ = build_blind_review(records)
    smoke = load_json(PILOT / "smoke-test.json")
    example = load_json(PILOT / "exemplos/execucao.exemplo.json")
    schema_names = {
        "tasks": "contratos/tarefas.schema.json",
        "plan": "contratos/plano-execucao.schema.json",
        "smoke": "contratos/smoke.schema.json",
        "run": "contratos/execucao.schema.json",
        "campaign": "contratos/campanha.schema.json",
        "blind": "contratos/revisao-cega.schema.json",
    }
    schemas = {name: load_json(PILOT / relative) for name, relative in schema_names.items()}
    errors: list[str] = []
    validators: dict[str, jsonschema.Draft202012Validator] = {}
    for name, schema in schemas.items():
        try:
            jsonschema.Draft202012Validator.check_schema(schema)
            validators[name] = jsonschema.Draft202012Validator(
                schema, format_checker=jsonschema.FormatChecker(),
            )
        except jsonschema.SchemaError as exc:
            errors.append(f"Schema {name} inválido: {exc.message}")
    if errors:
        print("\n".join(f"ERRO: {error}" for error in errors), file=sys.stderr)
        return 1

    instances = [
        ("tasks", tasks, "tarefas.json"),
        ("plan", plan, "plano-execucao.json"),
        ("smoke", smoke, "smoke-test.json"),
        ("run", example, "exemplos/execucao.exemplo.json"),
        ("campaign", manifest, "manifesto sintético"),
        ("blind", blind_package, "pacote cego sintético"),
    ]
    instances.extend(("run", record, f"execução sintética {record['run_id']}") for record in records)
    validated = 0
    for schema_name, instance, label in instances:
        errors.extend(validate_instance(validators[schema_name], instance, label))
        validated += 1
    if errors:
        for error in errors[:30]:
            print(f"ERRO: {error}", file=sys.stderr)
        print(f"FALHA: {len(errors)} problema(s) de JSON Schema", file=sys.stderr)
        return 1
    print(json.dumps({
        "ok": True,
        "schemaDialect": "https://json-schema.org/draft/2020-12/schema",
        "jsonschemaVersion": version("jsonschema"),
        "pyyamlVersion": version("PyYAML"),
        "workflowYaml": "valid",
        "schemaDocuments": len(schemas),
        "validatedInstances": validated,
        "campaignRunRecords": len(records),
        "blindReviews": len(blind_package["reviews"]),
        "modelCallsExecuted": 0,
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
