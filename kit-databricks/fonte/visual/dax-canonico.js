// Lê uma consulta SUMMARIZECOLUMNS e devolve campos, medidas e filtros numa forma única,
// para comparar consultas escritas por dois geradores independentes sem depender do texto.

/** Divide por vírgulas do nível de cima, respeitando aspas, colchetes, chaves e parênteses. */
export function dividir(texto) {
  const partes = []
  let inicio = 0, nivel = 0
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (c === '"' || c === "'" || c === '[') {
      const fim = c === '[' ? ']' : c
      for (i++; i < texto.length; i++) if (texto[i] === fim) { if (texto[i + 1] === fim) i++; else break }
    } else if ('({'.includes(c)) nivel++
    else if (')}'.includes(c)) nivel--
    else if (c === ',' && nivel === 0) { partes.push(texto.slice(inicio, i).trim()); inicio = i + 1 }
  }
  const ultima = texto.slice(inicio).trim()
  return ultima ? [...partes, ultima] : partes
}

/** Conteúdo entre os parênteses que abrem em `abre`. */
function dentro(texto, abre) {
  let nivel = 0
  for (let i = abre; i < texto.length; i++) {
    const c = texto[i]
    if (c === '"' || c === "'" || c === '[') {
      const fim = c === '[' ? ']' : c
      for (i++; i < texto.length; i++) if (texto[i] === fim) { if (texto[i + 1] === fim) i++; else break }
    } else if ('({'.includes(c)) nivel++
    else if (')}'.includes(c) && --nivel === 0) return texto.slice(abre + 1, i)
  }
  throw new Error('Parênteses sem par na consulta.')
}

const COLUNA = /'(?:[^']|'')+'\[(?:[^\]]|\]\])+\]/g
const diaMais = (a, m, d, n) => new Date(Date.UTC(+a, +m - 1, +d + n)).toISOString().slice(0, 10)

/** Remove espaços e parênteses supérfluos, resolve datas e ordena listas. Textos entre aspas não mudam. */
function condicao(texto) {
  const guardados = []
  const guardar = (t) => `\u0001${guardados.push(t) - 1}\u0002`
  let t = texto.replace(/"(?:[^"]|"")*"/g, guardar).replace(COLUNA, guardar)
  t = t.replace(/DATE\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)(\s*\+\s*1(?!\d))?/g, (_, a, m, d, mais) => `#${diaMais(a, m, d, mais ? 1 : 0)}#`)
  t = t.replace(/\s+/g, '')
  t = t.replace(/\{([^{}]*)\}/g, (_, lista) => `{${dividir(lista).sort().join(',')}}`)
  const abrir = (x) => {
    while (x.startsWith('(') && dentro(x, 0).length === x.length - 2) x = x.slice(1, -1)
    return x
  }
  const partirE = (x) => {
    x = abrir(x)
    let nivel = 0
    for (let i = 0; i < x.length - 1; i++) {
      if ('({'.includes(x[i])) nivel++
      else if (')}'.includes(x[i])) nivel--
      else if (nivel === 0 && x.startsWith('||', i)) return [x]
    }
    nivel = 0
    for (let i = 0; i < x.length - 1; i++) {
      if ('({'.includes(x[i])) nivel++
      else if (')}'.includes(x[i])) nivel--
      else if (nivel === 0 && x.startsWith('&&', i)) return [...partirE(x.slice(0, i)), ...partirE(x.slice(i + 2))]
    }
    return [x]
  }
  const devolver = (x) => x.replace(/\u0001(\d+)\u0002/g, (_, i) => guardados[i])
  // A lista é ordenada pelo texto real, não pela posição em que apareceu.
  return partirE(t).map((x) => devolver(x).replace(/\{([\s\S]*)\}/, (_, l) => `{${dividir(l).sort().join(',')}}`)).sort().join(' && ')
}

/** Medida sem a tabela: o nome é único no modelo, e só um dos geradores escreve a tabela. */
const medida = (t) => t.replace(/\s+/g, ' ').replace(/^'(?:[^']|'')+'(\[)/, '$1').trim()

export function canonico(dax) {
  const vars = new Map([...dax.matchAll(/VAR\s+(__f\d+)\s*=\s*([\s\S]*?)(?=\nVAR |\nRETURN\n|\nEVALUATE)/g)].map((m) => [m[1], m[2].trim()]))
  // A lista de itens escolhidos antes vem em DEFINE ou logo depois do EVALUATE, com RETURN.
  const corpo = dax.slice(dax.search(/EVALUATE\s/)).replace(/^EVALUATE\nVAR [\s\S]*?\nRETURN\n/, 'EVALUATE\n')
  const onde = corpo.indexOf('SUMMARIZECOLUMNS(')
  if (onde < 0) return null
  const args = dividir(dentro(corpo, onde + 'SUMMARIZECOLUMNS'.length))
  const chaves = [], medidas = [], filtros = new Set(), avisos = []
  for (let i = 0; i < args.length; i++) {
    const a = vars.get(args[i]) ?? args[i]
    if (/^"(?:[^"]|"")*"$/.test(a)) { const nome = a.slice(1, -1); medidas.push({ nome, expr: medida(args[++i]) }); continue }
    if (/^FILTER\((?:FILTER\()*SUMMARIZECOLUMNS\(/.test(a)) avisos.push('filtro pelo resultado de uma medida')
    else if (a.startsWith('FILTER(')) {
      const [tabela, pred] = dividir(dentro(a, 6))
      const colunas = [...new Set(tabela.match(COLUNA))]
      filtros.add(JSON.stringify({ colunas, condicao: condicao(pred) }))
    } else if (/^TOPN\(/.test(a)) avisos.push('maiores N')
    else chaves.push(a)
  }
  const externo = /EVALUATE\s*(?:TOPN\(\d+,\s*)?FILTER\(/.test(corpo)
  if (externo) avisos.push('filtro pelo resultado de uma medida')
  return { chaves, medidas, filtros: [...filtros].map((f) => JSON.parse(f)), avisos }
}
