// Regra de scripts do Windows para chamar o PowerShell. Respeita o que a empresa ou a pessoa definiu; nunca usa Bypass.

/** O PowerShell 7 e o VS Code deixam ajustes que impedem o Windows PowerShell de carregar os próprios módulos e de ler a regra. */
export function windowsPowerShellEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !['PSMODULEPATH', 'PSEXECUTIONPOLICYPREFERENCE'].includes(name.toUpperCase())))
}

export const POLICY_QUERY = "$ErrorActionPreference='Stop'; Get-ExecutionPolicy -List | ForEach-Object { [string]$_.Scope + '=' + [string]$_.ExecutionPolicy }"

/** Recebe a saída de POLICY_QUERY e devolve os argumentos. Sem nenhuma regra definida, permite scripts locais só nesta execução. */
export function policyArguments(output) {
  const rules = Object.fromEntries(output.split(/\r?\n/).map((line) => line.trim().split('=')).filter((pair) => pair.length === 2))
  if (!rules.MachinePolicy || !rules.LocalMachine) throw new Error('Não consegui ler a regra de scripts deste computador. Nada foi executado.')
  const rule = ['MachinePolicy', 'UserPolicy', 'CurrentUser', 'LocalMachine'].map((scope) => rules[scope]).find((value) => value && value !== 'Undefined')
  if (rule === 'Restricted') throw new Error('A execução de scripts está desligada neste computador. Nada foi executado.')
  return rule ? [] : ['-ExecutionPolicy', 'RemoteSigned']
}
