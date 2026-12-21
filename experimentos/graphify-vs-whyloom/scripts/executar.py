#!/usr/bin/env python3
"""CLI exclusivamente dry-run para o piloto Graphify × Whyloom × baseline."""

from __future__ import annotations

import argparse
import json
import sys

from plano import dry_run, load_context


def main() -> int:
    parser = argparse.ArgumentParser(description="Valida e simula o plano sem executar ações reais.")
    parser.add_argument("--dry-run", action="store_true", required=True, help="Obrigatório; não existe modo de execução real neste runner.")
    parser.add_argument("--simulate-passed", action="append", default=[], metavar="P00", help="Simula uma fase concluída; não registra prova real. Pode ser repetido.")
    parser.add_argument("--simulate-execution-authorized", action="store_true", help="Simula somente a passagem pelo gate de autorização do piloto.")
    parser.add_argument("--compact", action="store_true", help="Reduz os detalhes de cada fase na saída JSON.")
    args = parser.parse_args()
    try:
        plan, tasks, policy, raw = load_context()
        result = dry_run(
            plan,
            tasks,
            policy,
            raw,
            simulated_passed=args.simulate_passed,
            execution_authorized=args.simulate_execution_authorized,
            compact=args.compact,
        )
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
