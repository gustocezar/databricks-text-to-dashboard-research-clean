// Usa as telas do kit como uma pessoa usaria: lê o título, preenche pelos rótulos e clica nos botões. Conversa com o navegador pelo protocolo do DevTools.
import { chmodSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms))

/** Navegador com a porta do DevTools aberta. O kit em si nunca a abre. */
export function navegadorDeTeste(pasta, navegador, porta) {
  const windows = process.platform === 'win32', arquivo = join(pasta, windows ? 'navegador.cmd' : 'navegador.sh')
  writeFileSync(arquivo, windows ? `@"${navegador}" --remote-debugging-port=${porta} %*\r\n` : `#!/bin/sh\nexec "${navegador}" --remote-debugging-port=${porta} "$@"\n`)
  if (!windows) chmodSync(arquivo, 0o755)
  return arquivo
}

export async function conectar(porta, vivo) {
  let alvo
  while (!alvo) {
    if (!vivo()) return undefined
    alvo = await fetch(`http://127.0.0.1:${porta}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.includes('/painel/databricks.html'))).catch(() => undefined)
    if (!alvo) await pausa(200)
  }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl), esperas = new Map()
  let n = 0, aberto = true
  await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error('o navegador não aceitou a conexão do teste')) })
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); esperas.get(m.id)?.(m); esperas.delete(m.id) }
  ws.onclose = () => { aberto = false; for (const ok of esperas.values()) ok({}); esperas.clear() }
  const enviar = (method, params = {}) => new Promise((ok) => { if (!aberto) { ok({}); return } const id = ++n; esperas.set(id, ok); ws.send(JSON.stringify({ id, method, params })) })
  const rodar = async (funcao, ...valores) => {
    const { result } = await enviar('Runtime.evaluate', { expression: `(${funcao})(...${JSON.stringify(valores)})`, returnByValue: true, awaitPromise: true })
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'erro na página')
    return result?.result?.value
  }
  // Só acha o que a pessoa vê: rótulo ligado ao campo, visível e habilitado.
  const campo = `(rotulo) => { const l = [...document.querySelectorAll('#tela label')].find((x) => x.textContent.trim().startsWith(rotulo) && x.offsetParent); if (!l) throw new Error('não achei o campo ' + rotulo); return l.control }`
  const robo = {
    aberto: () => aberto,
    // Cada espera de um segundo ou mais conta `vezes` mais no relógio da página. A página pode ainda estar carregando: o relógio vale na atual e nas próximas.
    async acelerar(vezes) {
      const relogio = `((v) => { if (window.acelerado) return; window.acelerado = true; const agora = Date.now, esperar = window.setTimeout; let salto = 0; Date.now = () => agora() + salto; window.setTimeout = (f, ms, ...a) => ms < 1000 ? esperar(f, ms, ...a) : esperar(() => { salto += ms * v; f(...a) }, ms) })(${vezes})`
      await enviar('Page.enable')
      await enviar('Page.addScriptToEvaluateOnNewDocument', { source: relogio })
      await enviar('Runtime.evaluate', { expression: relogio })
    },
    estado: () => rodar(`() => { const t = document.querySelector('#tela'), f = t?.querySelector('fieldset'); return { titulo: f && !f.disabled ? t.querySelector('h2').textContent : '', alerta: t?.querySelector('[role=alert]')?.textContent ?? '', texto: t?.innerText ?? '' } }`),
    preencher: (rotulo, valor) => rodar(`(r, v) => { const e = (${campo})(r); if (e.type === 'checkbox') { if (e.checked !== v) e.click(); return } e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })) }`, rotulo, valor),
    valor: (rotulo) => rodar(`(r) => { const e = (${campo})(r); return e.type === 'checkbox' ? e.checked : e.value }`, rotulo),
    async escolher(rotulo, opcao) {
      // As opções de um campo podem chegar depois de escolher o anterior.
      for (let i = 0; i < 50; i++) {
        if (await rodar(`(r, o) => { const e = (${campo})(r), x = [...e.options].find((y) => y.textContent.startsWith(o)); if (!x) return false; e.value = x.value; e.dispatchEvent(new Event('change', { bubbles: true })); return true }`, rotulo, opcao)) return
        await pausa(100)
      }
      throw new Error(`não achei a opção ${opcao} em ${rotulo}`)
    },
    clicar: (nome) => rodar(`(n) => { const b = [...document.querySelectorAll('#tela button')].find((x) => x.textContent === n); if (!b) throw new Error('não achei o botão ' + n); b.click() }`, nome),
    async arquivo(caminho) {
      const { result } = await enviar('Runtime.evaluate', { expression: `document.querySelector('#tela input[type=file]')` })
      await rodar(`() => { window.campoDoArquivo = document.querySelector('#tela input[type=file]') }`)
      await enviar('DOM.setFileInputFiles', { objectId: result.result.objectId, files: [caminho] })
      // A tela muda quando a cópia termina.
      for (let i = 0; i < 100 && await rodar(`() => window.campoDoArquivo.isConnected && !document.querySelector('#tela [role=alert]').textContent`); i++) await pausa(100)
    },
    async foto(caminho) { const { result } = await enviar('Page.captureScreenshot', { captureBeyondViewport: true }); if (result?.data) writeFileSync(caminho, Buffer.from(result.data, 'base64')) },
    fechar: () => Promise.race([enviar('Browser.close'), pausa(2000)]),
  }
  return robo
}

/** Passa por cada tela que aparecer, até o fim. `telas` diz o que fazer em cada título; uma tela sem resposta é erro. */
export async function responder(robo, telas, vivo, vistas = []) {
  let parado = 0
  while (vivo() && robo.aberto()) {
    const e = await robo.estado().catch(() => undefined)
    const nome = e?.titulo && Object.keys(telas).find((t) => e.titulo.includes(t))
    if (e?.titulo && !nome) throw new Error(`tela inesperada: ${e.titulo}. ${e.alerta}`)
    if (nome) {
      const vez = vistas.filter((v) => v === nome).length
      if (vez > 4) throw new Error(`a tela "${e.titulo}" não sai do lugar: ${e.alerta}`)
      vistas.push(nome)
      await telas[nome](robo, vez, e)
      parado = 0
    } else if (++parado > 1000) throw new Error('nenhuma tela por muito tempo')
    await pausa(200)
  }
  return vistas
}
