#!/usr/bin/env python3
"""CLI exclusivamente dry-run do smoke isolado."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from smoke import PILOT, smoke_dry_run


def main() -> int:
    parser = argparse.ArgumentParser(description="Valida e simula o smoke sem instalação ou chamadas de modelo.")
    parser.add_argument("--dry-run", action="store_true", required=True, help="Obrigatório; não há modo real.")
    parser.add_argument("--simulate-passed", action="append", default=[], metavar="G00", help="Simula gate concluído; não é prova real.")
    parser.add_argument("--simulate-smoke-authorized", action="store_true", help="Simula somente a passagem pelo gate de autorização.")
    parser.add_argument("--compact", action="store_true", help="Reduz detalhes dos gates.")
    args = parser.parse_args()
    try:
        raw = (PILOT / "smoke-test.json").read_bytes()
        smoke = json.loads(raw)
        tasks = json.loads((PILOT / "tarefas.json").read_text(encoding="utf-8"))
        result = smoke_dry_run(smoke, tasks, raw, simulated_passed=args.simulate_passed, smoke_authorized=args.simulate_smoke_authorized, compact=args.compact)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
