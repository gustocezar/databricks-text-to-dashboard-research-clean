#!/usr/bin/env python3
"""Baixa os READMEs públicos do inventário para triagem local reproduzível."""
from __future__ import annotations

import concurrent.futures
import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent
ORGS = ("databrickslabs", "databricks-solutions")


def fetch_readme(repo: dict) -> dict:
    full_name = repo["full_name"]
    out = ROOT / "readmes" / repo["owner"]["login"] / f"{repo['name']}.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "gh", "api", f"repos/{full_name}/readme",
        "-H", "Accept: application/vnd.github.raw+json",
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if result.returncode == 0:
        out.write_text(result.stdout, encoding="utf-8")
        return {"repo": full_name, "readme": str(out.relative_to(ROOT)), "chars": len(result.stdout)}
    return {"repo": full_name, "readme": None, "error": result.stderr.strip()[:500]}


def main() -> None:
    repos = []
    for org in ORGS:
        repos.extend(json.loads((ROOT / f"{org}-repos.json").read_text()))
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(fetch_readme, repos))
    (ROOT / "readme-inventory.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    ok = sum(bool(item["readme"]) for item in results)
    print(f"READMEs obtidos: {ok}/{len(results)}")
    for item in results:
        if not item["readme"]:
            print(f"SEM README: {item['repo']}: {item['error']}")


if __name__ == "__main__":
    main()
