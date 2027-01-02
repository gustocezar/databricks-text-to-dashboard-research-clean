import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

const original = new URL('../../ABRIR-COPILOT.cmd', import.meta.url), windows = process.platform === 'win32'
const texto = readFileSync(original, 'latin1')

test('ABRIR-COPILOT.cmd é lido igual em qualquer Windows e não passa por cima da regra de scripts', () => {
  assert.doesNotMatch(texto, /[^\x00-\x7f]/)
  assert.doesNotMatch(texto, /[^\r]\n/)
  assert.doesNotMatch(texto, /ExecutionPolicy|Bypass|runas|setx|reg add/i)
  const rotulos = [...texto.matchAll(/^:(\w+)/gm)].map((m) => m[1])
  for (const [, alvo] of texto.matchAll(/(?:goto |call :)(\w+)/g)) assert.ok(rotulos.includes(alvo), alvo)
})

// Programas de mentira: cada um anota que foi chamado. Nada é instalado.
function cenario({ versao, depois = versao, npm = true, pwsh = '', semPowershell = false, winget = true }) {
  const base = mkdtempSync(join(realpathSync.native(tmpdir()), 'abrir copilot ')), p = (...x) => join(base, ...x)
  const cmd = (caminho, linhas) => writeFileSync(caminho, ['@echo off', ...linhas, ''].join('\r\n'))
  for (const d of ['projeto/kit-databricks', 'bin/node_modules/@github/copilot', 'programas', 'local/Microsoft/WindowsApps', 'temp']) mkdirSync(p(d), { recursive: true })
  copyFileSync(original, p('projeto', 'ABRIR-COPILOT.cmd')); writeFileSync(p('projeto', 'AGENTS.md'), '')
  const diario = p('diario.txt'), anotar = (t) => `>>"${diario}" echo ${t}`
  cmd(p('projeto', 'kit-databricks', 'INICIAR.cmd'), [anotar('kit')])
  if (!npm) rmSync(p('bin', 'node_modules'), { recursive: true })
  if (versao) {
    writeFileSync(p('versao.txt'), `GitHub Copilot CLI ${versao}.\r\nRun 'copilot update' to check for updates.\r\n`)
    writeFileSync(p('depois.txt'), `GitHub Copilot CLI ${depois}.\r\n`)
    cmd(p('bin', 'copilot.cmd'), [`if "%~1"=="--version" type "${p('versao.txt')}"& exit /b 0`, `if "%~1"=="update" ${anotar('copilot update')}& copy /y "${p('depois.txt')}" "${p('versao.txt')}" >nul& exit /b 0`, anotar('abriu %*'), `for %%X in (powershell.exe) do if not "%%~$PATH:X"=="" ${anotar('com powershell')}`, 'exit /b 0'])
  }
  cmd(p('bin', 'npm.cmd'), [anotar('npm %*'), `copy /y "${p('depois.txt')}" "${p('versao.txt')}" >nul`])
  if (winget) cmd(p('bin', 'winget.cmd'), [anotar('winget %*')])
  const sistema = join(process.env.SystemRoot ?? '', 'System32')
  // O pwsh de mentira é uma cópia do cmd.exe: sem nada para ler, ele sai com 0.
  if (pwsh) { const pasta = { pasta: p('programas', 'PowerShell', '7'), loja: p('local', 'Microsoft', 'WindowsApps') }[pwsh]; mkdirSync(pasta, { recursive: true }); copyFileSync(join(sistema, 'cmd.exe'), join(pasta, 'pwsh.exe')) }
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:path|programfiles|programw6432|localappdata|temp|tmp)$/i.test(k)))
  Object.assign(env, { PATH: [p('bin'), sistema, ...(semPowershell ? [] : [join(sistema, 'WindowsPowerShell', 'v1.0')])].join(delimiter), ProgramFiles: p('programas'), ProgramW6432: p('programas'), LOCALAPPDATA: p('local'), TEMP: p('temp'), TMP: p('temp') })
  // Responde só quando a pergunta aparece, como uma pessoa. Sem mais respostas, a entrada fecha.
  return (...respostas) => new Promise((pronto, falhou) => {
    const filho = spawn(join(sistema, 'cmd.exe'), ['/d', '/s', '/c', `""${p('projeto', 'ABRIR-COPILOT.cmd')}""`], { env, cwd: base, timeout: 60000, windowsVerbatimArguments: true })
    let tela = '', dadas = 0
    const responder = () => {
      while (dadas < respostas.length && tela.split('Digite S para sim').length - 1 > dadas) filho.stdin.write(`${respostas[dadas++]}\r\n`)
      if (dadas === respostas.length) filho.stdin.end()
    }
    filho.stdin.on('error', () => {})
    filho.stdout.on('data', (d) => { tela += d.toString('latin1'); responder() })
    filho.stderr.on('data', (d) => { tela += d.toString('latin1') })
    filho.on('error', falhou)
    filho.on('close', () => {
      const feito = existsSync(diario) ? readFileSync(diario, 'latin1').trim().split(/\r?\n/).map((l) => l.trim()) : []
      rmSync(base, { recursive: true, force: true })
      pronto({ tela, feito })
    })
    responder()
  })
}
const abriu = ['abriu --deny-tool="shell(git push)"', 'com powershell'], npm = 'npm install -g @github/copilot@latest', instalar = 'winget install --id Microsoft.PowerShell --exact --source winget'

test('no Windows, resolve a falta do pwsh e só instala depois de um S', { skip: !windows && 'só no Windows' }, async (t) => {
  const casos = [
    ['versão nova sem pwsh abre direto', { versao: '1.0.129' }, [], abriu],
    ['1.0.45 já basta', { versao: '1.0.45' }, [], abriu],
    ['versão nova, com o Windows PowerShell fora do PATH', { versao: '1.0.129', semPowershell: true }, [], abriu],
    ['versão antiga, atualiza pelo npm', { versao: '1.0.44', depois: '1.0.129' }, ['S'], [npm, ...abriu]],
    ['versão antiga, instalada de outro jeito', { versao: '0.0.400', depois: '1.0.129', npm: false }, ['s'], ['copilot update', ...abriu]],
    ['tudo recusado: não instala nada', { versao: '1.0.44' }, ['', '', ''], []],
    ['atualização bloqueada, tenta o PowerShell 7 e oferece o kit', { versao: '1.0.44' }, ['S', 'S', 'S'], [npm, instalar, 'kit']],
    ['sem winget, vai ao kit', { versao: '1.0.44', winget: false }, ['', 'S'], ['kit']],
    ['sem Copilot, vai ao kit', {}, ['S'], ['kit']],
    ['versão antiga com pwsh instalado e fora do PATH', { versao: '1.0.44', pwsh: 'pasta' }, [], abriu],
    ['pwsh da Store exige a 1.0.55', { versao: '1.0.50', depois: '1.0.129', pwsh: 'loja' }, ['S'], [npm, ...abriu]],
  ]
  for (const [nome, ambiente, respostas, esperado] of casos) await t.test(nome, async () => { const r = await cenario(ambiente)(...respostas); assert.deepEqual(r.feito, esperado, r.tela) })
})
