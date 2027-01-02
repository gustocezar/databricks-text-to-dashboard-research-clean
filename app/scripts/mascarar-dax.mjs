// Troca nomes, textos e números de uma fórmula DAX por apelidos. Sobra a forma do cálculo, que é o que basta para corrigir o conversor.
// Na dúvida, esconde: só passam as funções e palavras desta lista.
const FUNCOES = new Set(`ABS ADDCOLUMNS ADDMISSINGITEMS ALL ALLCROSSFILTERED ALLEXCEPT ALLNOBLANKROW ALLSELECTED AND AVERAGE AVERAGEA AVERAGEX BLANK CALCULATE CALCULATETABLE CALENDAR CALENDARAUTO CEILING COALESCE COMBINEVALUES CONCATENATE CONCATENATEX CONTAINS CONTAINSROW CONTAINSSTRING CONVERT COUNT COUNTA COUNTAX COUNTBLANK COUNTROWS COUNTX CROSSFILTER CROSSJOIN CURRENCY CURRENTGROUP DATATABLE DATE DATEADD DATEDIFF DATESBETWEEN DATESINPERIOD DATESMTD DATESQTD DATESYTD DATEVALUE DAY DISTINCT DISTINCTCOUNT DISTINCTCOUNTNOBLANK DIVIDE EARLIER EARLIEST EDATE ENDOFMONTH ENDOFQUARTER ENDOFYEAR EOMONTH ERROR EVEN EXACT EXCEPT EXP FILTER FILTERS FIND FIRSTDATE FIRSTNONBLANK FIXED FLOOR FORMAT GENERATE GENERATEALL GENERATESERIES GROUPBY HASONEFILTER HASONEVALUE HOUR IF IFERROR IGNORE INDEX INT INTERSECT ISBLANK ISCROSSFILTERED ISEMPTY ISERROR ISFILTERED ISINSCOPE ISNUMBER ISTEXT KEEPFILTERS LASTDATE LASTNONBLANK LASTNONBLANKVALUE LEFT LEN LN LOG LOOKUPVALUE LOWER MAX MAXA MAXX MEDIAN MEDIANX MID MIN MINA MINUTE MINX MOD MONTH NATURALINNERJOIN NATURALLEFTOUTERJOIN NEXTDAY NEXTMONTH NEXTQUARTER NEXTYEAR NOT NOW OFFSET OPENINGBALANCEMONTH OR ORDERBY PARALLELPERIOD PARTITIONBY PATH PATHCONTAINS PATHITEM PERCENTILE.EXC PERCENTILE.INC PERCENTILEX.EXC PERCENTILEX.INC POWER PREVIOUSDAY PREVIOUSMONTH PREVIOUSQUARTER PREVIOUSYEAR PRODUCT PRODUCTX QUARTER QUOTIENT RANK RANK.EQ RANKX RELATED RELATEDTABLE REMOVEFILTERS REPLACE REPT RIGHT ROLLUP ROLLUPADDISSUBTOTAL ROLLUPGROUP ROLLUPISSUBTOTAL ROUND ROUNDDOWN ROUNDUP ROW ROWNUMBER SAMEPERIODLASTYEAR SEARCH SECOND SELECTCOLUMNS SELECTEDVALUE SIGN SQRT STARTOFMONTH STARTOFQUARTER STARTOFYEAR SUBSTITUTE SUBSTITUTEWITHINDEX SUM SUMMARIZE SUMMARIZECOLUMNS SUMX SWITCH TIME TIMEVALUE TODAY TOPN TOPNSKIP TOTALMTD TOTALQTD TOTALYTD TREATAS TRIM TRUNC UNICHAR UNION UPPER USERELATIONSHIP UTCNOW UTCTODAY VALUE VALUES WEEKDAY WEEKNUM WINDOW YEAR YEARFRAC`.split(/\s+/))
const PALAVRAS = new Set('VAR RETURN TRUE FALSE IN NOT ASC DESC DEFINE EVALUATE MEASURE COLUMN TABLE ORDER BY'.split(' '))
// Só valem dentro das funções de data e de janela; sozinhas poderiam ser o nome de uma tabela.
const OPCOES = new Set('DAY MONTH QUARTER YEAR DENSE SKIP ABS REL BOTH NONE ONEWAY'.split(' '))
const PARTES = /(\s+|\/\/[^\r\n]*|--[^\r\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"]|"")*")|('(?:[^']|'')*')|(\[(?:[^\]]|\]\])*\])|((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([\p{L}_][\p{L}\p{N}_.]*)|(&&|\|\||<>|<=|>=|==|[-+*/^&=<>(),{}])/iuy

/** Uma máscara por relatório: o mesmo nome recebe sempre o mesmo apelido. */
export function criarMascara(medidas = []) {
  const apelidos = new Map(), contas = {}, nomes = new Set(medidas.map((m) => m.toLowerCase()))
  const apelido = (tipo, valor) => {
    const chave = `${tipo}|${valor.toLowerCase()}`
    if (!apelidos.has(chave)) { contas[tipo] = (contas[tipo] ?? 0) + 1; apelidos.set(chave, `${tipo}${contas[tipo]}`) }
    return apelidos.get(chave)
  }
  const campo = (nome) => nomes.has(nome.toLowerCase()) ? `[${apelido('Medida', nome)}]` : `[${apelido('Campo', nome)}]`
  const mascarar = (formula) => {
    let saida = '', posicao = 0
    const variaveis = new Set([...formula.matchAll(/\bVAR\s+([\p{L}_][\p{L}\p{N}_.]*)/giu)].map((m) => m[1].toLowerCase()))
    while (posicao < formula.length) {
      PARTES.lastIndex = posicao
      const m = PARTES.exec(formula)
      // Caractere fora da gramática: o resto da fórmula não é mostrado.
      if (!m) return `${saida}… (trecho não reconhecido)`
      posicao = PARTES.lastIndex
      const [, vazio, texto, tabela, colchete, numero, palavra, simbolo] = m
      if (vazio !== undefined) saida += /^\s/.test(vazio) ? vazio.replace(/[^\n ]/g, ' ') : ' '
      else if (texto !== undefined) saida += texto === '""' ? '""' : `"${apelido('texto', texto)}"`
      else if (tabela !== undefined) saida += `'${apelido('Tabela', tabela.slice(1, -1).replaceAll("''", "'"))}'`
      else if (colchete !== undefined) saida += campo(colchete.slice(1, -1).replaceAll(']]', ']'))
      else if (numero !== undefined) saida += /^[01]$/.test(numero) ? numero : String(1000 + Number(apelido('n', numero).slice(1)))
      else if (palavra !== undefined) {
        const alta = palavra.toUpperCase(), chama = /^\s*\(/.test(formula.slice(posicao)), coluna = formula[posicao] === '['
        if (coluna) saida += `'${apelido('Tabela', palavra)}'`
        else if (variaveis.has(palavra.toLowerCase())) saida += apelido('v', palavra)
        else if (chama) saida += FUNCOES.has(alta) || PALAVRAS.has(alta) ? alta : apelido('FuncaoDesconhecida', palavra)
        else if (PALAVRAS.has(alta) || (OPCOES.has(alta) && /^\s*[,)]/.test(formula.slice(posicao)) && /,\s*$/.test(formula.slice(0, m.index)))) saida += alta
        else saida += `'${apelido('Tabela', palavra)}'`
      } else saida += simbolo
    }
    return saida.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim()
  }
  return { mascarar, medida: (nome) => apelido('Medida', nome) }
}

/** As medidas que uma fórmula cita, direta e indiretamente, na ordem em que aparecem. */
export function citadas(formula, medidas) {
  const porNome = new Map(medidas.map((m) => [m.name.toLowerCase(), m])), achadas = new Map(), fila = [formula]
  while (fila.length) for (const [, nome] of fila.shift().matchAll(/\[((?:[^\]]|\]\])*)\]/g)) {
    const m = porNome.get(nome.replaceAll(']]', ']').toLowerCase())
    if (m && !achadas.has(m.name)) { achadas.set(m.name, m); fila.push(m.expression ?? '') }
  }
  return [...achadas.values()]
}
