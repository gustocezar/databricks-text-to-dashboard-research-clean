import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { POLICY_QUERY, policyArguments, windowsPowerShellEnv } from './powershell-policy.mjs'

const list = (rules) => ['MachinePolicy', 'UserPolicy', 'Process', 'CurrentUser', 'LocalMachine'].map((scope) => `${scope}=${rules[scope] ?? 'Undefined'}`).join('\r\n')

test('a regra de scripts definida no computador nunca é trocada', () => {
  for (const scope of ['MachinePolicy', 'UserPolicy', 'CurrentUser', 'LocalMachine']) for (const rule of ['AllSigned', 'RemoteSigned']) assert.deepEqual(policyArguments(list({ [scope]: rule })), [], `${scope} ${rule}`)
  // A regra da empresa vale mais que a da pessoa.
  assert.deepEqual(policyArguments(list({ MachinePolicy: 'AllSigned', CurrentUser: 'Unrestricted' })), [])
  assert.throws(() => policyArguments(list({ LocalMachine: 'Restricted' })), /desligada/)
  assert.throws(() => policyArguments(list({ UserPolicy: 'Restricted', LocalMachine: 'RemoteSigned' })), /desligada/)
})

test('sem regra, só scripts locais nesta execução; sem conseguir ler, nada roda', () => {
  assert.deepEqual(policyArguments(list({})), ['-ExecutionPolicy', 'RemoteSigned'])
  for (const output of ['', 'erro qualquer', 'LocalMachine=RemoteSigned']) assert.throws(() => policyArguments(output), /Não consegui ler a regra/)
  assert.doesNotMatch(readFileSync(new URL('./powerbi-pbix.mjs', import.meta.url), 'utf8'), /Bypass/)
})

test('ajustes herdados do PowerShell 7 não chegam ao Windows PowerShell', () => {
  assert.deepEqual(windowsPowerShellEnv({ PSModulePath: 'x', PSExecutionPolicyPreference: 'Bypass', Path: 'c' }), { Path: 'c' })
})

test('a regra é lida no Windows PowerShell de verdade', { skip: process.platform !== 'win32' }, () => {
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', POLICY_QUERY], { encoding: 'utf8', env: windowsPowerShellEnv(process.env) })
  assert.match(output, /MachinePolicy=\w+/); assert.match(output, /LocalMachine=\w+/)
  assert.ok(Array.isArray(policyArguments(output)))
})
