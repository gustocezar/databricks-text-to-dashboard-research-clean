#!/usr/bin/env python3
"""Pontua o inventário por sinais de HTML, dashboards, Genie e linguagem natural."""
from __future__ import annotations

import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
PATTERNS = {
    "html": r"\bhtml\b|html5|single[- ]page|standalone",
    "dashboard": r"dashboard|control tower|plotly|dash\b|streamlit|grafana",
    "report": r"\breport(?:ing|s)?\b|relatório|relatorio",
    "genie": r"\bgenie\b|ai/bi|aibi|conversational analytics",
    "natural_language": r"natural language|text[- ]to[- ]sql|free[- ]text|plain english|linguagem natural|texto livre|chatbot|conversational",
    "visualization": r"visuali[sz]ation|visuali[sz]e|charts?|gráficos?|graficos?",
    "app_generation": r"vibe cod|generate(?:s|d)? (?:an? )?(?:app|application)|app generation|code generation|coding agent",
    "javascript": r"react|next\.js|vue|svelte|typescript|javascript|echarts|d3\.js",
}
WEIGHTS = {"html": 6, "dashboard": 4, "report": 3, "genie": 4, "natural_language": 5, "visualization": 2, "app_generation": 4, "javascript": 1}


def main() -> None:
    repos = []
    for org in ("databrickslabs", "databricks-solutions"):
        repos.extend(json.loads((ROOT / f"{org}-repos.json").read_text()))
    results = []
    for repo in repos:
        path = ROOT / "readmes" / repo["owner"]["login"] / f"{repo['name']}.md"
        text = path.read_text(encoding="utf-8", errors="replace")
        metadata = " ".join([repo.get("name") or "", repo.get("description") or "", " ".join(repo.get("topics") or [])])
        counts = {key: len(re.findall(pattern, text, re.I)) for key, pattern in PATTERNS.items()}
        metadata_hits = {key: bool(re.search(pattern, metadata, re.I)) for key, pattern in PATTERNS.items()}
        score = sum(WEIGHTS[key] for key, count in counts.items() if count) + sum(2 * WEIGHTS[key] for key, hit in metadata_hits.items() if hit)
        results.append({
            "full_name": repo["full_name"], "url": repo["html_url"], "description": repo.get("description"),
            "archived": repo["archived"], "updated_at": repo["updated_at"], "pushed_at": repo["pushed_at"],
            "default_branch": repo["default_branch"], "language": repo.get("language"), "stars": repo["stargazers_count"],
            "score": score, "counts": counts, "metadata_hits": metadata_hits,
        })
    results.sort(key=lambda item: (-item["score"], item["full_name"]))
    (ROOT / "screening.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"Repositórios analisados: {len(results)}")
    for item in results:
        if item["score"] > 0:
            active = ",".join(key for key, count in item["counts"].items() if count)
            print(f"{item['score']:3} {item['full_name']}: {active}")


if __name__ == "__main__":
    main()
