# Confere funções do homologar.ps1 que a execução simulada não exercita. Não roda o kit nem acessa nenhum serviço.
# Uso: powershell.exe -NoProfile -File kit-databricks/fonte/teste/funcoes.ps1
$ErrorActionPreference = 'Stop'
$arquivo = Join-Path $PSScriptRoot '../../homologar.ps1'
$erros = $null
$arvore = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path -LiteralPath $arquivo).Path, [ref]$null, [ref]$erros)
if ($erros) { throw "homologar.ps1 com erro de escrita: $($erros[0])" }
foreach ($nome in 'Test-Gravavel', 'Read-Json', 'ConvertTo-Tabela', 'Test-Leitura', 'Test-Visao') {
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

# O que o kit manda criar no Databricks: só consulta, também dentro das fórmulas da metric view.
$base = 'CREATE VIEW `c`.`e`.`base_vendas` AS' + "`n"
Conferir (Test-Visao ($base + "WITH t AS (SELECT ``a``, 'DROP; x' AS b FROM ``c``.``v``.``f``)`nSELECT * FROM t")) 'visão base comum é aceita'
foreach ($ruim in 'SELECT 1; DROP TABLE x', "SELECT http_request(conn => 'x')", "SELECT ai_query('m', a) FROM t", "SELECT * FROM read_files('/x')", 'DELETE FROM t') { Conferir (-not (Test-Visao ($base + $ruim))) "visão recusada: $ruim" }
$metrica = { param($formula, $extra) 'CREATE VIEW `c`.`e`.`metricas_vendas`' + "`nWITH METRICS`nLANGUAGE YAML`nAS `$`$`nversion: 1.1`ncomment: `"a`"`nsource: `"c.e.base_vendas`"`nmeasures:`n  - name: receita`n    expr: $formula`n    comment: `"Power BI: SUM(x); http_request`"$extra`n`$`$" }
Conferir (Test-Visao (& $metrica '"SUM(`valor`) FILTER (WHERE `a` = \"b\")"' '')) 'metric view comum é aceita'
Conferir (-not (Test-Visao (& $metrica '"ai_query(''m'', `a`)"' ''))) 'fórmula com função externa é recusada'
Conferir (-not (Test-Visao (& $metrica '"SUM(`a`)"' "`njoins:"))) 'linha que o kit não escreve é recusada'
Conferir (-not (Test-Visao (& $metrica '"SUM(`a`)"' "`n`$`$; DROP TABLE x; SELECT `$`$"))) 'comando depois do texto da visão é recusado'

# A credencial do proxy precisa valer antes de instalar o módulo e de entrar na conta.
$texto = $arvore.Extent.Text
$proxy = $texto.IndexOf('DefaultWebProxy.Credentials')
Conferir ($proxy -gt 0 -and $proxy -lt $texto.IndexOf('Install-Module') -and $proxy -lt $texto.IndexOf('Connect-PowerBIServiceAccount')) 'proxy configurado antes do login'
