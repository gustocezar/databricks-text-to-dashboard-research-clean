#!/usr/bin/env python3
"""CLI exclusivamente dry-run da simulação de engenharia da campanha."""

from __future__ import annotations

import argparse
import json
import sys

from campanha import CampaignError, compact_simulation, simulate_campaign
from plano import PILOT, load_context


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Exercita manifesto, resultados sintéticos, revisão cega e agregação sem executar prompts.",
    )
    parser.add_argument("--dry-run", action="store_true", required=True, help="Obrigatório; não existe modo real.")
    parser.add_argument("--compact", action="store_true", help="Omite os 144 registros e pacotes completos da saída.")
    args = parser.parse_args()
    try:
        plan, tasks, policy, _ = load_context(PILOT)
        result = simulate_campaign(tasks, plan, policy)
    except (OSError, json.JSONDecodeError, CampaignError, ValueError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(compact_simulation(result) if args.compact else result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
