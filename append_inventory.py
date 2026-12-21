import json
from pathlib import Path

root = Path(__file__).parent
items = json.loads((root / 'screening.json').read_text())
report = root / 'relatorio-dashboards-html-databricks.md'

A = {
    'databricks-solutions/databricks-agent-foundry',
    'databrickslabs/kasal',
}
B = {
    'databricks-solutions/dbx-unifiedchat',
    'databricks-solutions/genie-visualization-interface',
    'databricks-solutions/aibi-dashboards-external-embedding',
    'databricks-solutions/databricks-aibi-design-first-accelerator',
    'databricks-solutions/databricks-apps-cookbook',
    'databricks-solutions/databricks-forge',
    'databricks-solutions/solution-builder',
    'databricks-solutions/ai-dev-kit',
    'databrickslabs/coding-agents-databricks-apps',
    'databricks-solutions/databricks-genie-workbench',
    'databricks-solutions/maxgenie',
    'databricks-solutions/aibi-dashboard-wanderbricks',
    'databricks-solutions/hospital-control-tower-agentic-nba',
}
C = {
    'databricks-solutions/network-doctor',
    'databricks-solutions/alteryx-to-databricks-converter',
    'databricks-solutions/technical-services-solutions',
    'databricks-solutions/lakebase-for-ai-developers',
}

def grade(item):
    name = item['full_name']
    if name in A:
        return 'A'
    if name in B:
        return 'B'
    if name in C:
        return 'C'
    return 'D' if item.get('score', 0) >= 12 else 'E'

def signals(item):
    counts = item.get('counts', {})
    pairs = [('H','html'),('D','dashboard'),('R','report'),('G','genie'),('N','natural_language'),('V','visualization')]
    found = [f'{letter} ({counts.get(key, 0)})' for letter, key in pairs if counts.get(key, 0)]
    return ', '.join(found) if found else '—'

lines = []
for org in ['databrickslabs', 'databricks-solutions']:
    subset = sorted((x for x in items if x['full_name'].startswith(org + '/')), key=lambda x: x['full_name'].lower())
    lines.append(f'### {org} — {len(subset)} repositórios')
    lines.append('')
    lines.append('| Repositório | Situação | Classe | Sinais no README |')
    lines.append('|---|---|---:|---|')
    for item in subset:
        name = item['full_name'].split('/', 1)[1]
        status = 'Arquivado' if item['archived'] else 'Ativo'
        lines.append(f"| `{name}` | {status} | {grade(item)} | {signals(item)} |")
    lines.append('')

lines.append(f'**Total conferido: {len(items)} repositórios.**')
lines.append('')
with report.open('a') as f:
    f.write('\n'.join(lines))
print(f'Apêndice adicionado: {len(items)} repositórios')
print('Classificações:', {g: sum(grade(x) == g for x in items) for g in 'ABCDE'})
