import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { calcular, entender, fmt, PERIODOS, SEM_FILTRO } from './motor.js'
import { MODELOS, temaDe } from './modelos/index.js'
import { parado } from './Grafico.jsx'

const LARGO = 1240, ALTO = 698
const estiloTema = (t) => ({ '--fundo': t.fundo, '--cartao': t.cartao, '--tinta': t.tinta, '--fraca': t.fraca, '--linha': t.grade, '--ac': t.ac, '--bom': t.escuro ? '#5ed39b' : '#0a6b3d', '--ruim': t.escuro ? '#ff9a8a' : '#a82e22', '--ac-txt': t.escuro ? '#0d1115' : '#fff', colorScheme: t.escuro ? 'dark' : 'light' })

class Protecao extends Component {
  state = { falhou: false }
  static getDerivedStateFromError() { return { falhou: true } }
  render() { return this.state.falhou ? <p className="aviso">Este modelo não conseguiu desenhar estes dados. Tente outro modelo ou tire os filtros.</p> : this.props.children }
}
function Folha({ modelo, base, sel, mudar, abrir, mini }) {
  const d = useMemo(() => calcular(base, sel), [base, sel]), T = useMemo(() => temaDe(modelo, base.v), [modelo, base])
  const setSel = useCallback((c, v) => mudar?.((s) => ({ ...s, [c]: s[c] === v ? '' : v })), [mudar])
  const C = modelo.Comp, semNada = d.vazio
  return <div className={`folha m-${modelo.id}`} style={estiloTema(modelo.tema)}><Protecao key={modelo.id + base.id}>{semNada ? <p className="aviso">Não há dados com esses filtros.</p> : <C base={base} v={base.v} d={d} T={T} sel={sel} setSel={setSel} abrir={abrir ?? (() => {})} modelos={MODELOS} mini={mini} />}</Protecao></div>
}
/** O próprio modelo, em miniatura e ao vivo. */
function Previa({ modelo, base, sel = SEM_FILTRO }) {
  const caixa = useRef(null), [k, setK] = useState(0)
  useEffect(() => { const ob = new ResizeObserver(() => setK(caixa.current.clientWidth / LARGO)); ob.observe(caixa.current); return () => ob.disconnect() }, [])
  return <div ref={caixa} className="previa" inert aria-hidden="true">{k > 0 && <div style={{ width: LARGO, height: ALTO, transform: `scale(${k})`, background: modelo.tema.fundo }}><Folha modelo={modelo} base={base} sel={sel} mini /></div>}</div>
}
function Cartaz({ m, base, abrir, lista, alternar }) {
  const [visivel, setVisivel] = useState(false), caixa = useRef(null), serve = m.serve(base)
  // A capa é o próprio modelo, desenhado com os números do relatório quando chega à tela.
  useEffect(() => { const ob = new IntersectionObserver(([x]) => { if (x.isIntersecting) { setVisivel(true); ob.disconnect() } }, { rootMargin: '200px' }); ob.observe(caixa.current); return () => ob.disconnect() }, [])
  return <article ref={caixa} className={`cartaz ${serve ? '' : 'indisponivel'}`}>
    <button className="capa" onClick={() => abrir(m.id)} disabled={!serve} aria-label={`Abrir ${m.nome}`} style={{ background: m.tema.fundo }}>{serve && visivel && <Previa modelo={m} base={base} />}</button>
    <div className="cartaz-texto"><h3>{m.nome}</h3><button className="guardar" aria-pressed={lista.includes(m.id)} aria-label={`${lista.includes(m.id) ? 'Tirar' : 'Guardar'} ${m.nome} ${lista.includes(m.id) ? 'da' : 'na'} minha lista`} onClick={() => alternar(m.id)}>{lista.includes(m.id) ? '✓' : '+'}</button></div>
    <p>{serve ? m.frase : `Falta nos dados: ${m.falta(base)}.`}</p><small>{m.publico}, {m.nivel.toLowerCase()}</small>
  </article>
}
function Fileira({ titulo, ids, ...p }) {
  const trilho = useRef(null), andar = (s) => trilho.current.scrollBy({ left: s * trilho.current.clientWidth * 0.8, behavior: parado() ? 'auto' : 'smooth' })
  return <section className="fileira"><div className="fileira-topo"><h2>{titulo}</h2><div><button aria-label={`Voltar em ${titulo}`} onClick={() => andar(-1)}>‹</button><button aria-label={`Avançar em ${titulo}`} onClick={() => andar(1)}>›</button></div></div><div className="trilho" ref={trilho}>{ids.map((id) => MODELOS.find((m) => m.id === id)).filter(Boolean).map((m) => <Cartaz key={m.id} m={m} {...p} />)}</div></section>
}

const guardado = () => { try { const x = JSON.parse(localStorage.getItem('catalogo-lista')); return Array.isArray(x) ? x : [] } catch { return [] } }
const rota = () => { const h = location.hash.slice(1); return MODELOS.some((m) => `modelo-${m.id}` === h) ? h.slice(7) : '' }
export function App({ base, avisos, filtros = [], lidoEm }) {
  const [tela, setTela] = useState(rota), [sel, setSelTudo] = useState(SEM_FILTRO), [pedido, setPedido] = useState(''), [resposta, setResposta] = useState(null), [nivel, setNivel] = useState(''), [lista, setLista] = useState(guardado)
  useEffect(() => { const f = () => { setTela(rota()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const abrir = useCallback((id, s) => { if (s) setSelTudo(s); location.hash = `modelo-${id}` }, [])
  const alternar = (id) => setLista((l) => { const n = l.includes(id) ? l.filter((x) => x !== id) : [...l, id]; try { localStorage.setItem('catalogo-lista', JSON.stringify(n)) } catch { /* sem armazenamento, vale só nesta visita */ } return n })
  const pedir = (t) => { setPedido(t); const r = entender(t, MODELOS.filter((m) => m.serve(base)), base); setResposta({ t, ...r }) }
  const modelo = MODELOS.find((m) => m.id === tela), notas = [`Números lidos do Power BI em ${new Date(lidoEm).toLocaleString('pt-BR')}, com o acesso de quem rodou o kit e sem os filtros gravados no relatório.`, ...avisos]
  useEffect(() => { document.title = modelo ? `${modelo.nome}, ${base.v.nome}` : 'Catálogo de relatórios' }, [modelo, base])

  // Aberto, e não só nos detalhes: quem vê um total diferente do relatório precisa saber o porquê.
  const semFiltros = filtros.length > 0 && <details className="sem-filtros"><summary>Números sem os filtros gravados no relatório: podem ser diferentes dos do Power BI</summary><ul>{filtros.map((x) => <li key={x}>{x}</li>)}</ul></details>
  const comum = { base, abrir, lista, alternar }

  if (modelo) {
    const valores = (c) => [...new Set(base.linhas.map((l) => l[c]))], filtro = (c, n) => valores(c).length > 1 && <label htmlFor={`f-${c}`}><span>{n}</span><select id={`f-${c}`} value={sel[c]} onChange={(e) => setSelTudo({ ...sel, [c]: e.target.value })}><option value="">Todos</option>{valores(c).map((x) => <option key={x}>{x}</option>)}</select></label>
    const outros = MODELOS.filter((m) => m.id !== modelo.id && m.serve(base)).sort((a, b) => (b.publico === modelo.publico) - (a.publico === modelo.publico)).map((m) => m.id)
    return <div className="leitor" style={{ background: modelo.tema.fundo }}><header className="barra"><a href="#catalogo">‹ Catálogo</a><h1>{modelo.nome}</h1><div className="filtros"><>{filtro('produto', base.v.prod)}{filtro('regiao', base.v.regiao)}{filtro('canal', base.v.canal)}<label htmlFor="f-periodo"><span>Período</span><select id="f-periodo" value={sel.periodo} onChange={(e) => setSelTudo({ ...sel, periodo: e.target.value })}>{Object.entries(PERIODOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>{(sel.produto || sel.regiao || sel.canal) && <button onClick={() => setSelTudo({ ...SEM_FILTRO, periodo: sel.periodo })}>Limpar</button>}</></div></header>{semFiltros}
      {modelo.serve(base) ? <Folha modelo={modelo} base={base} sel={sel} mudar={setSelTudo} abrir={abrir} /> : <p className="aviso">Este modelo não abre com estes dados. Falta: {modelo.falta(base)}.</p>}
      <footer className="pe"><details><summary>Como os números são calculados</summary><p>{base.tem.per && `${base.v.taxa}: ${base.v.defTaxa}. `}{base.tem.custos && `${base.v.ic}: ${base.v.defIc}. Resultado: ${base.v.rec} menos ${base.v.per}, ${base.v.com} e ${base.v.des}. `}Gráficos feitos com: {modelo.feito}. {notas.join(' ')}</p></details><Fileira titulo="Os mesmos dados em outro modelo" ids={outros} {...comum} /></footer></div>
  }
  const destaque = MODELOS.find((m) => m.id === 'bolhas'), destaqueOk = destaque.serve(base) ? destaque : MODELOS[0], ver = (f) => MODELOS.filter((m) => f(m) && (!nivel || m.nivel === nivel)).map((m) => m.id)
  const fileiras = [['Minha lista', lista.filter((id) => ver(() => true).includes(id))], ['Para decidir rápido', ver((m) => m.publico === 'Executivo')], ['Resultado e dinheiro', ver((m) => m.publico === 'Financeiro')], ['Risco', ver((m) => m.publico === 'Risco')], ['Operação do dia a dia', ver((m) => m.publico === 'Operacional')]].filter((f) => f[1].length)
  const exemplos = [`${base.v.produtos.find((p) => p !== 'Outros') ?? base.v.produtos[0]} no último trimestre`, 'Apresentação para o conselho', base.tem.custos ? 'Simular um cenário de estresse' : 'Tabela para o Excel']
  return <div className="catalogo"><header className="topo"><strong>Catálogo de relatórios</strong><span>{base.v.nome}</span></header>{semFiltros}
    <section className="pedido"><h1>O que você precisa ver?</h1><form onSubmit={(e) => { e.preventDefault(); if (pedido.trim()) pedir(pedido) }}><input id="pedido" value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Escreva com suas palavras" aria-label="O que você precisa ver" /><button>Sugerir</button></form>
      <div className="exemplos">{exemplos.map((x) => <button key={x} onClick={() => pedir(x)}>{x}</button>)}</div></section>
    {resposta && <section className="resposta" aria-live="polite">{resposta.ordem.length ? <><div className="melhor"><div><h2>{MODELOS.find((m) => m.id === resposta.ordem[0]).nome}</h2><p>{MODELOS.find((m) => m.id === resposta.ordem[0]).frase}</p>{resposta.lido.length > 0 && <ul>{resposta.lido.map(([c, x]) => <li key={c}>{c}: <b>{x}</b></li>)}</ul>}<div className="acoes"><button className="cheio" onClick={() => abrir(resposta.ordem[0], resposta.sel)}>Abrir já filtrado</button><button onClick={() => { setResposta(null); setPedido('') }}>Ver o catálogo todo</button></div></div><div className="quadro"><Previa sel={resposta.sel} key={resposta.ordem[0] + base.id + resposta.t} modelo={MODELOS.find((m) => m.id === resposta.ordem[0])} base={base} /></div></div>{resposta.ordem.length > 1 && <Fileira titulo="Também servem" ids={resposta.ordem.slice(1)} {...comum} abrir={(id) => abrir(id, resposta.sel)} />}</> : <p className="aviso">Não reconheci esse pedido. Escreva o assunto, como resultado, risco ou tabela, ou escolha no catálogo abaixo.</p>}</section>}
    {!resposta?.ordem.length && <><section className="destaque"><div><h2>{destaqueOk.nome}</h2><p>{destaqueOk.frase} {destaqueOk.quando}.</p><button className="cheio" onClick={() => abrir(destaqueOk.id)}>Abrir</button></div><div className="quadro"><Previa key={base.id + destaqueOk.id} modelo={destaqueOk} base={base} /></div></section>
      <div className="niveis" role="group" aria-label="Nível de detalhe">{['', 'Simples', 'Intermediário', 'Completo'].map((n) => <button key={n} aria-pressed={nivel === n} onClick={() => setNivel(n)}>{n || 'Todos os níveis'}</button>)}</div>
      {fileiras.map(([t, ids]) => <Fileira key={t} titulo={t} ids={ids} {...comum} />)}</>}
    <footer className="rodape"><p>{notas.join(' ')} A sugestão por texto usa regras e funciona sem internet; não é uma IA.</p></footer></div>
}
