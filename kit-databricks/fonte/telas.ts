// Telas do painel: tudo o que o kit precisa saber é pedido aqui. Ninguém abre nem edita arquivo de configuração.
type Filho = Node | string | false | undefined
export interface Item { id: string; nome: string; detalhe?: string }

const lugar = () => document.getElementById('tela')!
let conta = 0

export function el(tipo: string, atributos: Record<string, string> = {}, ...filhos: Filho[]): HTMLElement {
  const e = document.createElement(tipo)
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v)
  e.append(...filhos.filter((f): f is Node | string => !!f))
  return e
}

export interface Campo<T> { no: HTMLElement; valor: () => T }

function comRotulo(rotulo: string, ajuda: string, entrada: HTMLElement, ...mais: Filho[]): HTMLElement {
  const id = `campo${++conta}`
  entrada.id = id
  if (ajuda) entrada.setAttribute('aria-describedby', `${id}-ajuda`)
  return el('div', { class: 'campo' }, el('label', { for: id }, rotulo), entrada, ...mais, ajuda && el('small', { id: `${id}-ajuda` }, ajuda))
}

export function texto(rotulo: string, valor = '', ajuda = '', sugestoes: string[] = []): Campo<string> {
  const entrada = el('input', { type: 'text', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement
  entrada.value = valor
  const lista = sugestoes.length ? el('datalist', { id: `lista${++conta}` }, ...sugestoes.map((s) => el('option', { value: s }))) : undefined
  if (lista) entrada.setAttribute('list', lista.id)
  return { no: comRotulo(rotulo, ajuda, entrada, lista), valor: () => entrada.value.trim() }
}

export function numero(rotulo: string, valor: number, maximo: number): Campo<number> {
  const entrada = el('input', { type: 'number', min: '1', max: String(maximo), value: String(valor) }) as HTMLInputElement
  return { no: comRotulo(rotulo, '', entrada), valor: () => Number(entrada.value) }
}

export function marcar(rotulo: string, ligado: boolean, ajuda = ''): Campo<boolean> {
  const entrada = el('input', { type: 'checkbox' }) as HTMLInputElement
  entrada.checked = ligado
  return { no: el('div', { class: 'campo' }, el('label', { class: 'marcar' }, entrada, el('span', {}, rotulo)), ajuda && el('small', {}, ajuda)), valor: () => entrada.checked }
}

const OUTRO = '\u0000outro'
/** Lista do que a conta da pessoa enxerga. O que não aparece nela pode ser digitado, porque nem toda conta pode listar tudo. */
export function lista(rotulo: string, itens: Item[], valor: string, o: { fixos: Item[]; ajuda?: string; digitar: string; mudou?: (v: string) => void }): Campo<string> {
  const conhecido = !valor || [...o.fixos, ...itens].some((i) => i.id === valor)
  const opcao = (i: Item) => el('option', { value: i.id }, i.detalhe ? `${i.nome} (${i.detalhe})` : i.nome)
  const selecao = el('select', {}, ...[...o.fixos, ...itens, { id: OUTRO, nome: 'Outro: digitar' }].map(opcao)) as HTMLSelectElement
  const outro = texto(o.digitar, conhecido ? '' : valor)
  selecao.value = conhecido ? valor : OUTRO
  const atual = () => selecao.value === OUTRO ? outro.valor() : selecao.value
  const ajustar = () => { outro.no.hidden = selecao.value !== OUTRO }
  ajustar()
  const no = el('div', {}, comRotulo(rotulo, o.ajuda ?? '', selecao), outro.no)
  no.addEventListener('change', () => { ajustar(); o.mudou?.(atual()) })
  return { no, valor: atual }
}

export function arquivos(rotulo: string, aceita: string, varios: boolean, receber: (f: File[]) => Promise<void>): HTMLElement {
  const entrada = el('input', { type: 'file', accept: aceita, ...(varios ? { multiple: '' } : {}) }) as HTMLInputElement
  const no = comRotulo(rotulo, '', entrada)
  entrada.addEventListener('change', () => { void ocupado(async () => { try { await receber([...entrada.files ?? []]) } finally { entrada.value = '' } }) })
  return no
}

export function avisar(mensagem: string) {
  const a = lugar().querySelector('[role=alert]')
  if (a) { a.textContent = mensagem; a.scrollIntoView({ block: 'nearest' }) }
}

/** Trava a tela enquanto espera, e mostra na própria tela o que deu errado. */
async function ocupado(fazer: () => Promise<void>) {
  const f = lugar().querySelector('fieldset')
  if (!f || f.disabled) return
  avisar(''); f.disabled = true
  try { await fazer() } catch (e) { avisar(e instanceof Error ? e.message : String(e)) } finally { f.disabled = false }
}

export interface Botao<T> { nome: string; fazer: () => T | Promise<T>; enquanto?: string }

/** Na execução automática, ninguém está na tela e a última resposta não serve: só a pessoa pode resolver. */
export class FaltaResposta extends Error {}
let automatico = false
/** Daqui em diante, cada tela repete a resposta que já vem preenchida, com as mesmas conferências do botão. */
export const responderSozinho = () => { automatico = true }

/** Mostra uma tela e espera um botão terminar bem. Se a ação falhar, a pessoa corrige e tenta de novo. */
export function tela<T>(titulo: string, corpo: Filho[], botoes: Botao<T>[]): Promise<T> {
  return new Promise((pronto, recusar) => {
    const espera = el('p', { role: 'status' })
    const nos = botoes.map((b, i) => {
      const n = el('button', { type: i ? 'button' : 'submit', class: i ? 'segundo' : 'primeiro' }, b.nome)
      const agir = () => ocupado(async () => {
        espera.textContent = b.enquanto ?? ''
        try { const r = await b.fazer(); lugar().replaceChildren(); pronto(r) } finally { espera.textContent = '' }
      })
      if (i) n.addEventListener('click', () => { void agir() })
      return { n, agir }
    })
    const h = el('h2', { tabindex: '-1' }, titulo)
    const form = el('form', { novalidate: '' }, el('fieldset', {}, h, ...corpo, el('p', { role: 'alert' }), el('div', { class: 'botoes' }, ...nos.map((x) => x.n))), espera)
    form.addEventListener('submit', (e) => { e.preventDefault(); void nos[0]!.agir() })
    lugar().replaceChildren(form)
    if (automatico) {
      form.querySelector('fieldset')!.disabled = true
      espera.textContent = botoes[0]!.enquanto ?? ''
      void Promise.resolve().then(() => botoes[0]!.fazer()).then((r) => { lugar().replaceChildren(); pronto(r) }, (e) => { recusar(new FaltaResposta(`${titulo} ${e instanceof Error ? e.message : e}`)) })
      return
    }
    h.focus()
  })
}
