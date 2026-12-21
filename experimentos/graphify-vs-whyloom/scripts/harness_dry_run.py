#!/usr/bin/env python3
"""CLI de pré-flight dos adaptadores headless; nunca chama os harnesses."""

from __future__ import annotations

import argparse
import json
import sys

from harnesses import HarnessError, HarnessRequest, build_harness_plan


def main() -> int:
    parser = argparse.ArgumentParser(description="Constrói o plano sanitizado de um harness sem executá-lo.")
    parser.add_argument("--dry-run", action="store_true", required=True, help="Obrigatório; não há modo real.")
    parser.add_argument("--harness", required=True, choices=["copilot-cli", "claude-code"])
    parser.add_argument("--condition", required=True, choices=["baseline", "graphify", "whyloom"])
    parser.add_argument("--task-id", required=True)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--session-id", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--prompt-sha256", required=True)
    parser.add_argument("--max-ai-credits", type=float)
    parser.add_argument("--max-budget-usd", type=float)
    args = parser.parse_args()
    if args.harness == "copilot-cli":
        budget = {"max_ai_credits": args.max_ai_credits}
    else:
        budget = {"max_budget_usd": args.max_budget_usd}
    request = HarnessRequest(
        harness=args.harness,
        condition=args.condition,
        task_id=args.task_id,
        run_id=args.run_id,
        session_id=args.session_id,
        model=args.model,
        prompt_sha256=args.prompt_sha256,
        budget=budget,
    )
    try:
        result = build_harness_plan(request)
    except HarnessError as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
