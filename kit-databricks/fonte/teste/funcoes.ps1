# Confere funções do homologar.ps1 que a execução simulada não exercita. Não roda o kit nem acessa nenhum serviço.
# Uso: powershell.exe -NoProfile -File kit-databricks/fonte/teste/funcoes.ps1
$ErrorActionPreference = 'Stop'
$arquivo = Join-Path $PSScriptRoot '../../homologar.ps1'
$erros = $null
$arvore = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path -LiteralPath $arquivo).Path, [ref]$null, [ref]$erros)
if ($erros) { throw "homologar.ps1 com erro de escrita: $($erros[0])" }
foreach ($nome in 'Test-Gravavel', 'Read-Json', 'ConvertTo-Tabela') {
  $f = $arvore.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq $nome }.GetNewClosure(), $true)
  if (-not $f) { throw "Faltou a função $nome" }
  . ([scriptblock]::Create($f.Extent.Text))
}
function Conferir($certo, $texto) { if (-not $certo) { throw $texto }; Write-Host "ok $texto" }

$pasta = Join-Path ([IO.Path]::GetTempPath()) ('kit-funcoes-' + [guid]::NewGuid().ToString('N'))
Conferir (-not (Test-Gravavel $pasta)) 'pasta que não aceita gravação é recusada'
New-Item -ItemType Directory $pasta | Out-Null
try {
  Conferir (Test-Gravavel $pasta) 'pasta comum é aceita'
  Conferir (@(Get-ChildItem -LiteralPath $pasta -Force).Count -eq 0) 'a prova de gravação não deixa arquivo'
} finally { Remove-Item -LiteralPath $pasta -Recurse -Force }

$grande = 'é' * 5000000
$lido = Read-Json ('{"serialized_space":"' + $grande + '","result":{"result":{"value":"[1]"}}}')
Conferir ($lido.serialized_space.Length -eq 5000000 -and $lido.result.result.value -eq '[1]' -and -not $lido.result.exceptionDetails) 'JSON com 5 milhões de letras é lido inteiro'
$tabela = ConvertTo-Tabela (Read-Json ('{"x":"' + $grande + '","grupos":{"Sul":"Vendas Sul"}}')).grupos
Conferir ($tabela.Count -eq 1 -and $tabela['Sul'] -eq 'Vendas Sul') 'escolhas dentro de um JSON grande viram a mesma tabela'
Conferir ((Read-Json '{"a":{"b":"c"}}').a.b -eq 'c') 'JSON pequeno é lido'

# A credencial do proxy precisa valer antes de instalar o módulo e de entrar na conta.
$texto = $arvore.Extent.Text
$proxy = $texto.IndexOf('DefaultWebProxy.Credentials')
Conferir ($proxy -gt 0 -and $proxy -lt $texto.IndexOf('Install-Module') -and $proxy -lt $texto.IndexOf('Connect-PowerBIServiceAccount')) 'proxy configurado antes do login'
