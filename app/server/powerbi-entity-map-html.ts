import { summarizeEntityMap, type EntityLink, type EntityMap, type MapEntity, type MapRelationship, type PhysicalColumn } from './powerbi-entity-map'

const html = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
const LINKS: Record<EntityLink, string> = { direct: 'Vem do Unity Catalog', partial: 'Vem em parte do Unity Catalog', derived: 'Calculada com dados do Unity Catalog', none: 'Fora do Unity Catalog', unknown: 'Origem não identificada' }
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const cut = (value: string, size: number) => value.length > size ? `${value.slice(0, size - 1)}…` : value
/** Nome completo no Unity Catalog: se não couber, some o começo, porque o fim é o que diferencia. */
const cutStart = (value: string, size: number) => value.length > size ? `…${value.slice(1 - size)}` : value
const code = (value: string) => `<code>${html(value).replaceAll('.', '.<wbr>')}</code>`
const table = (head: string[], rows: string[]) => `<div class="scroll"><table><thead><tr>${head.map((item) => `<th scope="col">${item}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
const row = (cells: string[], attributes = '') => `<tr${attributes}>${cells.map((cell) => `<td>${cell || '—'}</td>`).join('')}</tr>`
const link = (value: EntityLink) => `<span class="tag ${value}"><i></i>${LINKS[value]}</span>`

const WIDTH = 270, HEAD = 48, LINE = 20, GAP_X = 130, GAP_Y = 24

interface Box { id: string; title: string; subtitle: string; full: string; tone: string; lines: string[]; x: number; y: number; height: number }
const heightOf = (lines: number) => HEAD + (lines ? lines * LINE + 10 : 0)
function drawBox(box: Box): string {
  return `<g class="box ${box.tone}" data-id="${html(box.id)}" tabindex="0" role="button" aria-label="${html(`${box.title}. ${box.full}`)}" transform="translate(${box.x} ${box.y})"><title>${html(`${box.title}\n${box.full}`)}</title><rect class="body" width="${WIDTH}" height="${box.height}" rx="6"/><rect class="stripe" width="6" height="${box.height}" rx="3"/><text class="name" x="18" y="20">${html(cut(box.title, 32))}</text><text class="from" x="18" y="37">${html(box.subtitle)}</text>${box.lines.length ? `<path class="rule" d="M6 ${HEAD}H${WIDTH}"/>` : ''}${box.lines.map((item, index) => `<text class="field" x="18" y="${HEAD + 19 + index * LINE}">${html(cut(item, 34))}</text>`).join('')}</g>`
}
const svg = (width: number, height: number, label: string, content: string) => `<div class="figure"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="group" aria-label="${html(label)}">${content}</svg></div>`

/** Ordena cada coluna pela média das posições dos vizinhos, para cruzar menos linhas. */
function untangle(columns: string[][], neighbours: Map<string, Set<string>>): string[][] {
  const order = columns.map((column) => [...column])
  for (let round = 0; round < 6; round += 1) {
    const place = new Map(order.flatMap((column) => column.map((id, index) => [id, (index + 0.5) / column.length] as const)))
    for (const column of round % 2 ? [...order].reverse() : order) {
      const weight = (id: string) => { const near = [...(neighbours.get(id) ?? [])].filter((other) => !column.includes(other)).map((other) => place.get(other) ?? 0.5); return near.length ? near.reduce((sum, value) => sum + value, 0) / near.length : place.get(id)! }
      const weights = new Map(column.map((id) => [id, weight(id)]))
      column.sort((a, b) => weights.get(a)! - weights.get(b)!)
      column.forEach((id, index) => place.set(id, (index + 0.5) / column.length))
    }
  }
  return order
}

const originOf = (entity: MapEntity) => entity.objects.length ? `${cutStart(entity.objects[0]!, entity.objects.length > 1 ? 32 : 38)}${entity.objects.length > 1 ? ` +${entity.objects.length - 1}` : ''}` : cut(entity.others[0] ?? 'origem não identificada', 38)
const fullOrigin = (entity: MapEntity) => [LINKS[entity.link], ...entity.objects, ...entity.others, ...entity.notes].join('; ')

function drawEntities(map: EntityMap): string {
  const entities = map.entities.filter((item) => !item.automatic), byName = new Map(entities.map((item) => [item.name.toLowerCase(), item]))
  const edges = map.relationships.flatMap((item) => { const from = byName.get(item.from.table.toLowerCase())?.name, to = byName.get(item.to.table.toLowerCase())?.name; return from && to && from !== to ? [{ from, to, item }] : [] })
  const near = new Map(entities.map((item) => [item.name, new Set<string>()])), fields = new Map(entities.map((item) => [item.name, [] as string[]]))
  for (const { from, to, item } of edges) {
    near.get(from)!.add(to); near.get(to)!.add(from)
    for (const [name, column] of [[from, item.from.column], [to, item.to.column]] as const) if (!fields.get(name)!.includes(column)) fields.get(name)!.push(column)
  }
  // Grupos ligados entre si; cada um vira um bloco, com a tabela de muitos à esquerda e a de um à direita.
  const groups: string[][] = [], seen = new Set<string>()
  for (const { name } of entities) {
    if (seen.has(name) || !near.get(name)!.size) continue
    const group = [name]; seen.add(name)
    for (const current of group) for (const other of near.get(current)!) if (!seen.has(other)) { seen.add(other); group.push(other) }
    groups.push(group)
  }
  groups.sort((a, b) => b.length - a.length)
  const boxes = new Map<string, Box>()
  const box = (name: string, x: number, y: number) => { const entity = byName.get(name.toLowerCase())!, lines = fields.get(name)!; boxes.set(name, { id: `t:${name}`, title: name, subtitle: originOf(entity), full: fullOrigin(entity), tone: entity.link, lines, x, y, height: heightOf(lines.length) }) }
  let top = 10, right = 0
  for (const group of groups) {
    const inside = edges.filter((edge) => group.includes(edge.from)), rank = new Map(group.map((name) => [name, 0]))
    // O limite de voltas encerra o cálculo quando há ciclo.
    for (let round = 0; round < Math.min(group.length, 12); round += 1) for (const { from, to } of inside) if (rank.get(to)! <= rank.get(from)!) rank.set(to, Math.min(rank.get(from)! + 1, 6))
    let columns = [...new Set(rank.values())].sort((a, b) => a - b).map((value) => group.filter((name) => rank.get(name) === value))
    if (columns.length > 1) columns = untangle(columns, near)
    // Poucas tabelas de fatos com muitas dimensões ficam no meio, com metade das dimensões de cada lado.
    if (columns.length === 2 && columns[1]!.length > Math.max(5, columns[0]!.length * 2)) columns = [columns[1]!.filter((_name, index) => index % 2), columns[0]!, columns[1]!.filter((_name, index) => index % 2 === 0)]
    const height = (column: string[]) => column.reduce((sum, name) => sum + heightOf(fields.get(name)!.length) + GAP_Y, -GAP_Y), tallest = Math.max(...columns.map(height))
    columns.forEach((column, index) => { let y = top + (tallest - height(column)) / 2; for (const name of column) { box(name, 10 + index * (WIDTH + GAP_X), y); y += boxes.get(name)!.height + GAP_Y } })
    right = Math.max(right, columns.length * (WIDTH + GAP_X) - GAP_X)
    top += tallest + 50
  }
  const alone = entities.filter((item) => !near.get(item.name)!.size).map((item) => item.name)
  let caption = ''
  if (alone.length) {
    const across = Math.max(3, Math.floor((right + 30) / (WIDTH + 30)))
    if (groups.length) { caption = `<text class="caption" x="10" y="${top + 4}">Sem relacionamento no modelo</text>`; top += 20 }
    alone.forEach((name, index) => box(name, 10 + (index % across) * (WIDTH + 30), top + Math.floor(index / across) * (HEAD + GAP_Y)))
    right = Math.max(right, Math.min(across, alone.length) * (WIDTH + 30) - 30)
    top += Math.ceil(alone.length / across) * (HEAD + GAP_Y)
  }
  const lines = edges.map(({ from, to, item }) => {
    const a = boxes.get(from)!, b = boxes.get(to)!
    const y = (target: Box, column: string) => target.y + HEAD + 15 + target.lines.indexOf(column) * LINE
    const y1 = y(a, item.from.column), y2 = y(b, item.to.column), stacked = a.x === b.x, forward = b.x > a.x
    const x1 = a.x + (forward || stacked ? WIDTH : 0), x2 = b.x + (forward ? 0 : WIDTH), one = forward || stacked ? 1 : -1, two = forward ? -1 : 1, bend = stacked ? 60 : Math.max(50, Math.abs(x2 - x1) / 2)
    return `<g class="edge${item.active ? '' : ' off'}${item.declared === 'yes' ? ' declared' : ''}" data-from="${html(a.id)}" data-to="${html(b.id)}"><title>${html(`${from}[${item.from.column}] → ${to}[${item.to.column}]${item.active ? '' : ', inativo'}${item.both ? ', filtra nos dois sentidos' : ''}`)}</title><path d="M${x1} ${y1}C${x1 + one * bend} ${y1} ${x2 + two * bend} ${y2} ${x2} ${y2}"/><text x="${x1 + one * 9}" y="${y1 - 5}" text-anchor="middle">${item.cardinality[0]}</text><text x="${x2 + two * 9}" y="${y2 - 5}" text-anchor="middle">${item.cardinality[1]}</text></g>`
  })
  return svg(Math.max(right, WIDTH) + 20, top + 10, 'Tabelas do Power BI e os relacionamentos entre elas', caption + lines.join('') + [...boxes.values()].map(drawBox).join(''))
}

function drawLineage(map: EntityMap): string {
  const entities = map.entities.filter((item) => !item.automatic), nodes = new Map<string, Omit<Box, 'x' | 'y' | 'height' | 'lines'>>(), edges = new Map<string, [string, string]>()
  const columns: string[][] = [[], [], [], []]
  const node = (column: number, id: string, value: Omit<Box, 'x' | 'y' | 'height' | 'lines' | 'id'>) => { if (!nodes.has(id)) { nodes.set(id, { id, ...value }); columns[column]!.push(id) } return id }
  const edge = (from: string, to: string) => { if (from !== to) edges.set(`${from}\n${to}`, [from, to]) }
  const short = (name: string) => name.split('.').at(-1)!, place = (name: string) => name.split('.').slice(0, -1).join('.')
  const known = new Map(map.objects.map((item) => [item.name.toLowerCase(), item]))
  const object = (name: string) => { const found = known.get(name.toLowerCase())!, state = { found: 'encontrada no Unity Catalog', missing: 'não apareceu no Unity Catalog', 'not-checked': 'não conferida no Unity Catalog' }[found.status]; return node(1, `u:${found.name.toLowerCase()}`, { title: short(found.name), subtitle: cutStart(place(found.name), 38), full: `${found.name}; ${state}`, tone: found.status === 'missing' ? 'missing' : 'unity' }) }
  for (const entity of entities) {
    const id = node(2, `t:${entity.name}`, { title: entity.name, subtitle: cut(LINKS[entity.link], 38), full: fullOrigin(entity), tone: entity.link })
    for (const name of entity.objects) edge(object(name), id)
    if (!entity.uses.length) for (const name of entity.others) edge(node(1, `o:${name}`, { title: cut(name, 32), subtitle: 'fora do Unity Catalog', full: name, tone: 'none' }), id)
    // A tabela calculada não tem origem própria: a linha vem das tabelas do Unity Catalog que alimentam as que ela usa.
    const roots = (item: MapEntity, seen = new Set<string>()): string[] => seen.has(item.name) ? [] : (seen.add(item.name), [...item.objects, ...item.uses.flatMap((name) => { const parent = map.entities.find((other) => other.name === name); return parent ? roots(parent, seen) : [] })])
    if (entity.uses.length) for (const name of new Set(roots(entity))) edge(object(name), id)
    for (const page of entity.pages) edge(id, node(3, `p:${page}`, { title: page, subtitle: 'página do relatório', full: 'Página do relatório', tone: 'page' }))
  }
  for (const item of map.objects) for (const source of item.upstream ?? []) {
    const id = known.has(source.toLowerCase()) ? `u:${source.toLowerCase()}` : node(0, `s:${source.toLowerCase()}`, { title: short(source), subtitle: cutStart(place(source), 38), full: `${source}; alimenta tabelas usadas no relatório`, tone: 'unity' })
    if (id.startsWith('s:')) edge(id, `u:${item.name.toLowerCase()}`)
  }
  const near = new Map([...nodes.keys()].map((id) => [id, new Set<string>()]))
  for (const [from, to] of edges.values()) { near.get(from)!.add(to); near.get(to)!.add(from) }
  const titles = ['Alimenta o Unity Catalog', 'Origem', 'Tabela no Power BI', 'Página do relatório'], used = columns.map((column, index) => ({ column, title: titles[index]! })).filter(({ column }) => column.length)
  const order = untangle(used.map(({ column }) => column), near), step = HEAD + 14, tallest = Math.max(...order.map((column) => column.length)) * step, boxes = new Map<string, Box>()
  order.forEach((column, index) => column.forEach((id, line) => boxes.set(id, { ...nodes.get(id)!, lines: [], height: HEAD, x: 10 + index * (WIDTH + 90), y: 34 + (tallest - column.length * step) / 2 + line * step })))
  const lines = [...edges.values()].map(([from, to]) => { const a = boxes.get(from)!, b = boxes.get(to)!, x1 = a.x + WIDTH, y1 = a.y + HEAD / 2, y2 = b.y + HEAD / 2, middle = (x1 + b.x) / 2; return `<g class="edge flow" data-from="${html(from)}" data-to="${html(to)}"><path d="M${x1} ${y1}C${middle} ${y1} ${middle} ${y2} ${b.x} ${y2}"/></g>` })
  return svg(order.length * (WIDTH + 90) - 70, tallest + 44, 'Caminho dos dados, da origem até as páginas do relatório', used.map(({ title }, index) => `<text class="caption" x="${10 + index * (WIDTH + 90)}" y="18">${title}</text>`).join('') + lines.join('') + [...boxes.values()].map(drawBox).join(''))
}

function headline(map: EntityMap): string {
  const total = summarizeEntityMap(map)
  if (map.modelMissing) return `O arquivo cita ${plural(total.tables, 'tabela', 'tabelas')}, mas não diz de onde elas vêm. É preciso a definição do modelo publicado.`
  const rest = [total.partial && `${total.partial} em parte`, total.derived && `${total.derived} por cálculo sobre dados de lá`, total.none && plural(total.none, 'não vem', 'não vêm'), total.unknown && `${total.unknown} sem origem identificada`].filter((item): item is string => Boolean(item))
  return `${total.direct} de ${plural(total.tables, 'tabela', 'tabelas')} do Power BI ${total.direct === 1 ? 'vem' : 'vêm'} do Unity Catalog${rest.length ? `; ${new Intl.ListFormat('pt-BR').format(rest)}` : ''}.`
}

function proof(map: EntityMap): string {
  if (!map.objects.length) return map.modelMissing ? '' : 'Nenhuma tabela do Unity Catalog foi reconhecida, então não há o que conferir lá.'
  const total = summarizeEntityMap(map)
  if (!map.unity) return `As ${plural(total.objects, 'origem foi lida', 'origens foram lidas')} no arquivo do Power BI. Falta confirmar no Databricks se cada uma existe.`
  return `${total.found} de ${plural(total.objects, 'origem foi encontrada', 'origens foram encontradas')} no Unity Catalog${total.missing ? `; ${total.missing} não ${total.missing === 1 ? 'apareceu' : 'apareceram'}` : ''}. Conferido em: ${map.unity.engine}.`
}

const DECLARED: Record<MapRelationship['declared'], string> = { yes: 'Sim', no: 'Não declarada', 'not-checked': 'Não conferida', 'not-applicable': 'Não se aplica' }
const column = (item: PhysicalColumn | null) => item ? `${code(`${item.object}.${item.column}`)}${item.found === false ? '<small class="bad">esta coluna não apareceu lá</small>' : item.certain || item.found ? '' : '<small>provável, pelo nome</small>'}` : '—'
const STATUS = { found: ['ok', 'Encontrada'], missing: ['bad', 'Não apareceu'], 'not-checked': ['', 'Não conferida'] } as const

/** Página única, sem chamadas externas: desenho, linhagem e listas completas. */
export function renderEntityMap(map: EntityMap, generatedAt: string): string {
  const total = summarizeEntityMap(map), visible = map.entities.filter((item) => !item.automatic), order: EntityLink[] = ['direct', 'partial', 'derived', 'none', 'unknown']
  const sorted = [...visible].sort((a, b) => order.indexOf(a.link) - order.indexOf(b.link) || a.name.localeCompare(b.name, 'pt-BR'))
  const present = order.filter((item) => total[item]), names = (items: string[]) => items.map(html).join(', ')
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(map.report)}: tabelas e linhagem</title>
<style>
:root{--bg:#fbfaf7;--box:#fff;--ink:#1d2522;--soft:#5b6762;--line:#dcdfd9;--edge:#89948f;--ok:#1b6b45;--bad:#a4281b;--direct:#1b6b45;--partial:#8a5a00;--derived:#2f5fa8;--none:#6b6f6d;--unknown:#a4281b}
@media(prefers-color-scheme:dark){:root{--bg:#151a18;--box:#1d2421;--ink:#e8ece9;--soft:#a3aea9;--line:#323a36;--edge:#75817b;--ok:#7fd3a8;--bad:#ff9d8f;--direct:#7fd3a8;--partial:#f0c169;--derived:#9dbdf2;--none:#a3aea9;--unknown:#ff9d8f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif}main{max-width:1500px;margin:auto;padding:40px 20px 80px}
h1{font-size:1.9rem;line-height:1.2;margin:0 0 8px;text-wrap:balance}h2{font-size:1.25rem;margin:44px 0 8px}p,ul{max-width:76ch;margin:0 0 12px}.lead{font-size:1.1rem}
.scroll,.figure{overflow:auto}.figure{border:1px solid var(--line);border-radius:8px;max-height:82vh}svg{display:block;max-width:none}
table{border-collapse:collapse;width:100%;font-size:.92rem}th,td{text-align:left;vertical-align:top;padding:9px 14px 9px 0;border-bottom:1px solid var(--line)}th{color:var(--soft);font-weight:600}td{min-width:88px}td:has(code){min-width:210px}
code{font:.85em/1.5 ui-monospace,Consolas,monospace;overflow-wrap:break-word}small{display:block;color:var(--soft);max-width:48ch}.ok{color:var(--ok)}.bad{color:var(--bad)}
.tag{display:inline-flex;gap:7px;align-items:baseline;font-weight:600}.tag i{width:10px;height:10px;border-radius:3px;background:var(--tone);flex:none}
.direct{--tone:var(--direct)}.partial{--tone:var(--partial)}.derived{--tone:var(--derived)}.none{--tone:var(--none)}.unknown{--tone:var(--unknown)}.unity{--tone:var(--direct)}.missing{--tone:var(--unknown)}.page{--tone:var(--edge)}
.tools{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin:0 0 12px}.tools input[type=search]{font:inherit;color:inherit;background:var(--box);border:1px solid var(--edge);border-radius:6px;padding:7px 10px;min-width:min(280px,100%)}.tools label{display:inline-flex;gap:7px;align-items:center;min-height:32px;cursor:pointer}
.box{cursor:pointer}.box .body{fill:var(--box);stroke:var(--line)}.box .stripe{fill:var(--tone)}.box text{fill:var(--ink);font:13px system-ui,sans-serif}.box .name{font-weight:650}.box .from{fill:var(--soft);font-size:11.5px}.box .field{font-size:12px}.rule{stroke:var(--line)}
.box.unknown .body,.box.missing .body{stroke:var(--unknown);stroke-dasharray:5 4}.box:focus{outline:none}.box:focus-visible .body,.box.chosen .body{stroke:var(--ink);stroke-width:2;stroke-dasharray:none}
.edge path{fill:none;stroke:var(--edge);stroke-width:1.5}.edge text{fill:var(--soft);font:600 12px system-ui,sans-serif}.edge.off path{stroke-dasharray:5 5}.edge.declared path{stroke:var(--ok);stroke-width:2.5}.caption{fill:var(--soft);font:600 13px system-ui,sans-serif}
.dim{opacity:.14}[hidden]{display:none}
@media print{.tools{display:none}.figure{max-height:none;border:0;overflow:visible}svg{max-width:100%;height:auto}}
</style></head><body><main>
<h1>${html(map.report)}: tabelas e linhagem</h1>
<p class="lead">${html(headline(map))}</p>
<p>${html(proof(map))} Gerado em ${html(generatedAt)}.${total.automatic ? ` ${plural(total.automatic, 'calendário que o Power BI cria sozinho ficou', 'calendários que o Power BI cria sozinho ficaram')} fora do desenho e da contagem.` : ''}</p>
${map.unity?.warnings.length ? `<p>Consultas ao Unity Catalog que não puderam ser usadas:</p><ul>${map.unity.warnings.map((item) => `<li>${html(item)}</li>`).join('')}</ul>` : ''}
<h2>Tabelas e relacionamentos</h2>
<p>Cada caixa é uma tabela do Power BI, com a origem embaixo do nome e as colunas que a ligam às outras. O asterisco marca o lado de muitos. Linha tracejada é relacionamento inativo${map.relationships.some((item) => item.declared === 'yes') ? '; linha verde é ligação que também está declarada como chave no Unity Catalog' : ''}. Clique em uma caixa para ver só o que se liga a ela.</p>
<div class="tools"><input type="search" id="busca" placeholder="Procurar tabela" aria-label="Procurar tabela">${present.map((item) => `<label><input type="checkbox" checked value="${item}">${link(item)} (${total[item]})</label>`).join('')}</div>
${drawEntities(map)}
<h2>Caminho dos dados</h2>
<p>Da origem até as páginas do relatório.${map.objects.some((item) => item.upstream) ? ' A primeira coluna mostra o que alimentou as tabelas do Unity Catalog nos últimos 90 dias.' : ''}</p>
${drawLineage(map)}
<h2>Tabelas do Power BI</h2>
${table(['Tabela', 'Ligação com o Unity Catalog', 'Origem', 'Colunas e medidas', 'Usada em'], sorted.map((item) => row([
    `<strong>${html(item.name)}</strong>${item.hidden ? '<small>oculta</small>' : ''}`, `${link(item.link)}${item.notes.map((note) => `<small>${html(note)}</small>`).join('')}`,
    [...item.objects.map(code), ...item.others.map(html), ...(item.uses.length ? [`usa ${names(item.uses)}`] : [])].join('<br>'),
    map.modelMissing ? '' : `${plural(item.columns, 'coluna', 'colunas')}${item.measures ? `, ${plural(item.measures, 'medida', 'medidas')}` : ''}${item.measuresRead.some((name) => name !== item.name) ? `<small>as medidas leem ${names(item.measuresRead)}</small>` : ''}`,
    item.pages.length ? names(item.pages) : 'nenhum visual',
  ], ` data-name="${html(item.name.toLowerCase())}" data-link="${item.link}"`)))}
${map.objects.length ? `<h2>Tabelas do Unity Catalog</h2>
${table(['Tabela', 'No catálogo', 'Alimenta no Power BI', 'Chave primária declarada', 'Recebe dados de'], map.objects.map((item) => row([
    code(item.name), `<strong class="${STATUS[item.status][0]}">${STATUS[item.status][1]}</strong>${item.type ? `<small>${html(item.type)}${item.columns ? `, ${plural(item.columns.length, 'coluna', 'colunas')}` : ''}</small>` : ''}${item.reason ? `<small>${html(item.reason)}</small>` : ''}`,
    names(item.tables), item.primaryKey ? names(item.primaryKey) || 'nenhuma' : '', item.upstream ? item.upstream.map(code).join('<br>') || 'nenhum registro em 90 dias' : '',
  ])))}` : ''}
${map.relationships.length ? `<h2>Relacionamentos</h2>
<p>A chave no Unity Catalog é opcional e só informativa. Não estar declarada não é erro.</p>
${table(['De', 'Para', 'Tipo', 'Coluna de origem, de', 'Coluna de origem, para', 'Chave no Unity Catalog'], map.relationships.map((item) => row([
    `${html(item.from.table)}[${html(item.from.column)}]`, `${html(item.to.table)}[${html(item.to.column)}]`, `${item.cardinality[0] === '*' ? 'muitos' : 'um'} para ${item.cardinality[1] === '*' ? 'muitos' : 'um'}${item.active ? '' : '<small>inativo</small>'}${item.both ? '<small>filtra nos dois sentidos</small>' : ''}`,
    column(item.from.physical), column(item.to.physical), DECLARED[item.declared],
  ])))}` : ''}
${map.onlyInUnity.length ? `<h2>Ligações que só existem no Unity Catalog</h2>
<p>As duas tabelas são usadas no relatório, mas o modelo do Power BI não tem essa ligação.</p>
${table(['De', 'Para'], map.onlyInUnity.map((item) => row([code(`${item.from} (${item.columns.map(([name]) => name).join(', ')})`), code(`${item.to} (${item.columns.map(([, name]) => name).join(', ')})`)])))}` : ''}
</main><script>
(() => {
  const all = (selector, root = document) => [...root.querySelectorAll(selector)], search = document.getElementById('busca'), checks = all('.tools input[type=checkbox]')
  let chosen = ''
  const paint = () => {
    const text = search.value.trim().toLowerCase(), off = new Set(checks.filter((item) => !item.checked).map((item) => item.value))
    const kept = new Set(all('tr[data-name]').filter((item) => { const keep = !off.has(item.dataset.link) && item.dataset.name.includes(text); item.hidden = !keep; return keep }).map((item) => 't:' + item.dataset.name))
    for (const figure of all('svg')) {
      const edges = all('.edge', figure), near = new Set([chosen]), flow = edges.some((item) => item.classList.contains('flow'))
      const here = chosen && all('.box', figure).some((item) => item.dataset.id === chosen)
      if (here) for (const [a, b] of flow ? [['from', 'to'], ['to', 'from']] : []) { const line = [chosen]; for (const id of line) for (const edge of edges) if (edge.dataset[a] === id && !line.includes(edge.dataset[b])) { line.push(edge.dataset[b]); near.add(edge.dataset[b]) } }
      if (here && !flow) for (const edge of edges) if ([edge.dataset.from, edge.dataset.to].includes(chosen)) { near.add(edge.dataset.from); near.add(edge.dataset.to) }
      const show = (id) => (!here || near.has(id)) && (!id.startsWith('t:') || kept.has(id.toLowerCase()))
      for (const item of all('.box', figure)) { item.classList.toggle('dim', !show(item.dataset.id)); item.classList.toggle('chosen', item.dataset.id === chosen) }
      for (const item of edges) item.classList.toggle('dim', !(show(item.dataset.from) && show(item.dataset.to) && (flow || !here || [item.dataset.from, item.dataset.to].includes(chosen))))
    }
  }
  const choose = (id) => { chosen = chosen === id ? '' : id; paint() }
  for (const item of all('.box')) { item.addEventListener('click', () => choose(item.dataset.id)); item.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(item.dataset.id) } }) }
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { chosen = ''; paint() } })
  search.addEventListener('input', paint); for (const item of checks) item.addEventListener('change', paint)
})()
</script></body></html>
`
}
