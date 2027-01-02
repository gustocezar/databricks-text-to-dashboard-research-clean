<#
Do Power BI ao Databricks: lê a definição do modelo publicado, converte as medidas e compara os números com o Power BI.
Também recria o relatório, como projeto do Power BI Desktop e como página HTML, e compara a tela de cada versão com a do original.
Tudo o que ele precisa saber é pedido na tela. Só grava no Databricks (visões novas ou um espaço da Genie) se a pessoa marcar isso naquela execução.
Os relatórios escolhidos são copiados para a pasta entrada, e os resultados ficam na pasta resultados.

Uso:  .\homologar.ps1                      (pergunta tudo na tela)
      .\homologar.ps1 -Relatorio vendas    (já abre com um relatório marcado)
      .\homologar.ps1 -Automatico          (repete as últimas respostas, sem perguntar; nunca cria nada no Databricks)
#>
param(
  [string[]]$Relatorio = @(),
  [string]$Navegador = '',
  [string]$Api = 'https://api.powerbi.com',
  [string]$ApiFabric = 'https://api.fabric.microsoft.com',
  [int]$IntervaloMs = 520,
  [int]$LimitePbix = 300MB,
  [switch]$Automatico
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
# Vale para tudo o que vem depois, inclusive instalar o módulo e entrar na conta: o proxy da empresa pode exigir a conta do Windows.
if ([Net.WebRequest]::DefaultWebProxy) { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials }
Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.Web
$utf8 = New-Object System.Text.UTF8Encoding $false
$raiz = $PSScriptRoot

# Resumo (SHA-256) de INTEGRIDADE.json, que lista o resumo de cada arquivo do kit. Como fica dentro deste script,
# a assinatura do script protege o kit inteiro. Preenchido por fonte/selar.mjs.
$selo = 'dfaf2f511e69a714954ce5466255defc5bdb0dc8e1224ddb5a7133900974f65d'

function Parar($texto) { Write-Host ''; Write-Host $texto -ForegroundColor Yellow; exit 1 }

if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
  Parar "A empresa limita o PowerShell neste computador (modo $($ExecutionContext.SessionState.LanguageMode)). Este script precisa do modo completo: peça à TI a liberação desta pasta. Não há como seguir sem isso."
}

# ---------- segurança ----------
# O acesso da pessoa só pode ir para a Microsoft. O endereço local existe para os testes com dados fictícios.
foreach ($endereco in $Api, $ApiFabric) {
  if ($endereco -notmatch '^https://(api\.powerbi\.com|api\.fabric\.microsoft\.com)$|^http://127\.0\.0\.1:\d+$') { Parar "Endereço não permitido: $endereco" }
}
function Get-Resumo($arquivo) { return (Get-FileHash -LiteralPath $arquivo -Algorithm SHA256).Hash.ToLowerInvariant() }
$lista = Join-Path $raiz 'INTEGRIDADE.json'
if (-not (Test-Path -LiteralPath $lista) -or (Get-Resumo $lista) -ne $selo) { Parar 'O kit foi alterado depois de pronto (INTEGRIDADE.json não confere). Baixe o kit de novo.' }
$conferidos = @{}
foreach ($item in ([IO.File]::ReadAllText($lista, $utf8) | ConvertFrom-Json)) {
  $f = Join-Path $raiz $item.arquivo
  if (-not (Test-Path -LiteralPath $f) -or (Get-Resumo $f) -ne $item.sha256) { Parar "Arquivo alterado ou ausente: $($item.arquivo). Baixe o kit de novo." }
  $conferidos[[string]$item.arquivo] = $true
}

# Sem poder gravar aqui, o kit só falharia no fim, depois de todas as consultas.
function Test-Gravavel([string]$pasta) {
  $prova = Join-Path $pasta (".prova-" + [guid]::NewGuid().ToString('N'))
  try { [IO.File]::WriteAllText($prova, ''); [IO.File]::Delete($prova); return $true } catch { return $false }
}
if (-not (Test-Gravavel $raiz)) { Parar "O kit não consegue gravar nesta pasta: $raiz. Copie a pasta inteira para um lugar seu, como Documentos, e abra de novo." }

# O Windows PowerShell 5.1 pode recusar JSON com mais de 2 milhões de letras. Só nesse caso o texto é lido pela classe do .NET, sem o limite.
function Read-Json([string]$texto) {
  if ($texto.Length -lt 2000000 -or $PSVersionTable.PSVersion.Major -gt 5) { return $texto | ConvertFrom-Json }
  Add-Type -AssemblyName System.Web.Extensions
  $leitorJson = New-Object System.Web.Script.Serialization.JavaScriptSerializer
  $leitorJson.MaxJsonLength = [int]::MaxValue
  return $leitorJson.DeserializeObject($texto)
}

# ---------- escolhas feitas na tela ----------
# escolhas.json só guarda o que a pessoa respondeu, para a próxima vez já vir preenchido. Ninguém precisa abrir esse arquivo.
$teste = $Api -like 'http://127.0.0.1:*'
$arquivoEscolhas = Join-Path $raiz 'escolhas.json'
$dbx = @{ endereco = ''; warehouse = ''; catalogo = ''; esquema = ''; gruposPorPapel = @{}; grupoAcessoTotal = ''; genies = @{}; maximoDeConsultas = 400; maximoDePerguntas = 20 }
$enderecos = @{}
$fazer = @{ databricks = $true; copia = $true; catalogo = $true }
# Qual campo do relatório é a receita, o produto e assim por diante, para o catálogo de relatórios.
$catalogos = @{}
# Com quais relatórios publicados a tela foi comparada na última vez.
$comparacoes = @{}
# Permissão para gravar no Databricks: vale só para esta execução e nunca é guardada.
$podeCriarVisoes = $false; $podeCriarGenie = $false

function ConvertTo-Tabela($objeto) { $t = @{}; if ($objeto -is [Collections.IDictionary]) { foreach ($k in $objeto.Keys) { $t[$k] = [string]$objeto[$k] } } elseif ($objeto) { foreach ($x in $objeto.PSObject.Properties) { $t[$x.Name] = [string]$x.Value } }; return $t }
function Get-EnderecoDatabricks([string]$texto) {
  $texto = $texto.Trim()
  if ($texto -notmatch '^https?://') { $texto = "https://$texto" }
  if ($texto -match '^(https://[\w.-]+\.(azuredatabricks\.net|cloud\.databricks\.com|gcp\.databricks\.com))([/?#].*)?$') { return $Matches[1].ToLowerInvariant() }
  if ($teste -and $texto -match '^(http://127\.0\.0\.1:\d+)([/?#].*)?$') { return $Matches[1] }
  throw 'O endereço do Databricks não foi reconhecido. Ele termina em azuredatabricks.net, cloud.databricks.com ou gcp.databricks.com.'
}
# Confere cada resposta antes de usar: o que chega aqui vai para endereços e comandos SQL.
function Set-Escolhas($p) {
  if ("$($p.warehouse)" -notmatch '^[0-9a-fA-F]{1,40}$') { throw 'O código do SQL warehouse só tem números e letras de A a F. Ele aparece no fim do endereço do warehouse.' }
  foreach ($nome in $p.catalogo, $p.esquema) { if ("$nome" -notmatch '^[\w-]{0,255}$') { throw 'O nome do catálogo e o do esquema aceitam só letras, números, hífen e sublinhado.' } }
  $genies = ConvertTo-Tabela $p.genies
  foreach ($id in $genies.Values) { if ($id -notmatch '^[\w-]{0,80}$') { throw 'O código do espaço da Genie não foi reconhecido. Ele aparece no endereço da Genie.' } }
  $consultas = 0; $perguntas = 0
  if (-not [int]::TryParse("$($p.maximoDeConsultas)", [ref]$consultas) -or $consultas -lt 1 -or $consultas -gt 5000) { throw 'O máximo de consultas vai de 1 a 5000.' }
  if (-not [int]::TryParse("$($p.maximoDePerguntas)", [ref]$perguntas) -or $perguntas -lt 1 -or $perguntas -gt 500) { throw 'O máximo de perguntas vai de 1 a 500.' }
  # Criar só com a pessoa na tela: a execução automática nunca cria.
  $script:podeCriarVisoes = -not $Automatico -and $p.criarVisoes -eq $true
  $script:podeCriarGenie = -not $Automatico -and @($genies.Values) -contains 'criar'
  $dbx.warehouse = "$($p.warehouse)"; $dbx.catalogo = "$($p.catalogo)"; $dbx.esquema = "$($p.esquema)"
  $dbx.gruposPorPapel = ConvertTo-Tabela $p.gruposPorPapel; $dbx.grupoAcessoTotal = "$($p.grupoAcessoTotal)"
  # O pedido de criar uma Genie também não é guardado.
  foreach ($id in @($genies.Keys)) { if ($genies[$id] -eq 'criar') { $genies[$id] = '' } }
  $dbx.genies = $genies; $dbx.maximoDeConsultas = $consultas; $dbx.maximoDePerguntas = $perguntas
}
function Set-Fazer($p) { $fazer.databricks = $p.databricks -eq $true; $fazer.copia = $p.copia -eq $true; $fazer.catalogo = $p.catalogo -ne $false }
function Get-Escolhas { return (@{ fazer = $fazer; relatorios = $enderecos; databricks = $dbx; catalogos = $catalogos; comparacoes = $comparacoes } | ConvertTo-Json -Depth 5) }
function Save-Escolhas { try { [IO.File]::WriteAllText($arquivoEscolhas, (Get-Escolhas), $utf8) } catch { Write-Host '  Não consegui guardar as escolhas para a próxima vez. Isso não atrapalha esta execução.' } }

$respondido = $false
if (Test-Path -LiteralPath $arquivoEscolhas) {
  try {
    $antes = [IO.File]::ReadAllText($arquivoEscolhas, $utf8) | ConvertFrom-Json
    $enderecos = ConvertTo-Tabela $antes.relatorios
    if ($antes.fazer) { Set-Fazer $antes.fazer }
    if ($antes.catalogos) { foreach ($x in $antes.catalogos.PSObject.Properties) { $catalogos[$x.Name] = ConvertTo-Tabela $x.Value } }
    if ($antes.comparacoes) { foreach ($x in $antes.comparacoes.PSObject.Properties) { $comparacoes[$x.Name] = ConvertTo-Tabela $x.Value } }
    if ($antes.databricks.endereco) { $dbx.endereco = Get-EnderecoDatabricks $antes.databricks.endereco }
    if ($antes.databricks.warehouse) { Set-Escolhas $antes.databricks }
    $respondido = $true
  } catch { Write-Host 'As escolhas da última vez não puderam ser lidas. Responda às telas de novo.' }
  $podeCriarVisoes = $false; $podeCriarGenie = $false
}

# ---------- relatórios da pasta entrada ----------
# Um arquivo solto é um relatório. Uma pasta também: nela cabem o PBIX e, se for o caso, o arquivo do modelo.
$extensoes = '.pbix', '.pbit', '.bim', '.tmdl', '.zip'
$pastaEntrada = Join-Path $raiz 'entrada'
function Get-Id([string]$nome) { return ($nome -replace '[^\w-]+', '-').Trim('-') }
function Read-Entradas {
  $achadas = [ordered]@{}
  foreach ($item in @(Get-ChildItem -LiteralPath $pastaEntrada -ErrorAction SilentlyContinue | Sort-Object Name)) {
    if ($item.PSIsContainer) { $nome = $item.Name; $arquivos = @(Get-ChildItem -LiteralPath $item.FullName -File | Where-Object { $_.Extension -in $extensoes } | Sort-Object Name) }
    else { $nome = $item.BaseName; $arquivos = @($item | Where-Object { $_.Extension -in $extensoes }) }
    if (-not $arquivos.Count) { continue }
    $id = Get-Id $nome; if (-not $id) { $id = 'relatorio' }
    $unico = $id; for ($n = 2; $achadas.Contains($unico); $n++) { $unico = "$id-$n" }
    $achadas[$unico] = [pscustomobject]@{ Id = $unico; Nome = $nome; Arquivos = $arquivos }
  }
  $script:entradas = $achadas
}
function Get-ListaRelatorios { return '[' + (@($entradas.Values | ForEach-Object { '{"id":' + (ConvertTo-Json $_.Id -Compress) + ',"nome":' + (ConvertTo-Json $_.Nome -Compress) + ',"area":"","modelo":""}' }) -join ',') + ']' }

# Copia para a pasta entrada o arquivo escolhido na tela. Com $relatorio, junta o arquivo do modelo a um relatório que já está lá.
function Add-Arquivo($pedido, [string]$nome, [string]$relatorio) {
  if ($nome -match '[\\/:*?"<>|\x00-\x1f]' -or [IO.Path]::GetExtension($nome) -notin $extensoes -or -not (Get-Id ([IO.Path]::GetFileNameWithoutExtension($nome)))) { throw "Este arquivo não serve: $nome. Escolha um PBIX, um PBIT, um BIM ou o projeto em .zip." }
  if ($pedido.ContentLength64 -gt 300MB -and [IO.Path]::GetExtension($nome) -ne '.pbix') { throw 'O arquivo passa de 300 MB. Use um PBIX, um PBIT ou o projeto PBIP em .zip sem os dados.' }
  New-Item -ItemType Directory -Force $pastaEntrada | Out-Null
  $pasta = $pastaEntrada
  if ($relatorio) {
    if (-not $entradas.Contains($relatorio)) { throw 'Relatório inválido.' }
    $primeiro = $entradas[$relatorio].Arquivos[0]
    $pasta = $primeiro.DirectoryName
    if ($pasta -eq (Get-Item -LiteralPath $pastaEntrada).FullName) {
      # O relatório estava solto: ganha uma pasta própria, com o mesmo nome.
      $pasta = Join-Path $pastaEntrada $primeiro.BaseName
      if (Test-Path -LiteralPath $pasta) { throw "Já existe uma pasta chamada $($primeiro.BaseName) dentro de entrada. Mude o nome dela e tente de novo." }
      New-Item -ItemType Directory $pasta | Out-Null
      Move-Item -LiteralPath $primeiro.FullName -Destination $pasta
      Read-Entradas
    }
    # O modelo pode ter o mesmo nome do relatório: um não pode tomar o lugar do outro.
    if (Test-Path -LiteralPath (Join-Path $pasta $nome)) { $nome = "modelo-$nome" }
  }
  $destino = Join-Path $pasta $nome; $parcial = "$destino.parcial"
  $saida = [IO.File]::Create($parcial)
  try { $pedido.InputStream.CopyTo($saida) } finally { $saida.Close() }
  # A cópia anterior não se perde: fica ao lado, com outro final, e o kit não a lê.
  if (Test-Path -LiteralPath $destino) { Move-Item -LiteralPath $destino -Destination "$destino.anterior" -Force }
  Move-Item -LiteralPath $parcial -Destination $destino
  Read-Entradas
  $novo = (Get-Item -LiteralPath $destino).FullName
  $dono = $entradas.Values | Where-Object { @($_.Arquivos | ForEach-Object { $_.FullName }) -contains $novo } | Select-Object -First 1
  return [string]$dono.Id
}
Read-Entradas
$pedidos = @($Relatorio | ForEach-Object { $_ -split ',' } | ForEach-Object { Get-Id $_.Trim() } | Where-Object { $_ })
foreach ($id in $pedidos) { if (-not $entradas.Contains($id)) { Parar "Não achei $id na pasta entrada. Abra sem indicar um relatório e escolha na tela." } }
if (-not $pedidos.Count) { $pedidos = @($entradas.Keys) }

# ---------- login ----------
if (-not (Get-Module -ListAvailable MicrosoftPowerBIMgmt.Profile)) {
  Write-Host 'Falta o módulo oficial da Microsoft para o Power BI. Ele será instalado só para o seu usuário; o Windows pode pedir confirmação aqui nesta janela, às vezes em inglês: digite Y (ou S) e aperte Enter.'
  try { Install-Module MicrosoftPowerBIMgmt.Profile -Scope CurrentUser } catch { Parar "Não consegui instalar o módulo MicrosoftPowerBIMgmt.Profile. Peça à TI para instalá-lo. Detalhe: $($_.Exception.Message)" }
}
Import-Module MicrosoftPowerBIMgmt.Profile
Write-Host 'Entre com a sua conta de trabalho na janela da Microsoft.'
try { Connect-PowerBIServiceAccount | Out-Null } catch { Parar "O login não foi concluído. Detalhe: $($_.Exception.Message)" }
# O módulo renova o acesso sozinho quando ele vence; por isso é pedido de novo a cada uso.
function Get-Acesso { $a = Get-PowerBIAccessToken; return ([string]$a['Authorization']) -replace '^Bearer\s+', '' }

# ---------- chamadas ao Power BI ----------
$http = New-Object System.Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromMinutes(5)
$ultima = [DateTime]::MinValue

function Invoke-Servico([string]$metodo, [string]$url, [string]$corpo, [string]$acesso = '') {
  for ($tentativa = 1; ; $tentativa++) {
    $pedido = New-Object System.Net.Http.HttpRequestMessage (New-Object System.Net.Http.HttpMethod $metodo), $url
    $pedido.Headers.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue 'Bearer', $(if ($acesso) { $acesso } else { Get-Acesso })
    if ($corpo) { $pedido.Content = New-Object System.Net.Http.StringContent $corpo, $utf8, 'application/json' }
    $r = $http.SendAsync($pedido).GetAwaiter().GetResult()
    $codigo = [int]$r.StatusCode
    if (($codigo -eq 429 -or $codigo -eq 503) -and $tentativa -le 6) {
      $espera = 10 * $tentativa
      if ($r.Headers.RetryAfter -and $r.Headers.RetryAfter.Delta) { $espera = [Math]::Min(120, [int]$r.Headers.RetryAfter.Delta.TotalSeconds + 1) }
      Write-Host "  O serviço pediu para esperar $espera s."
      Start-Sleep -Seconds $espera
      continue
    }
    $bytes = $r.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
    return [pscustomobject]@{ Codigo = $codigo; Texto = $utf8.GetString($bytes); Resposta = $r }
  }
}

function Invoke-Consulta($area, $modelo, $dax) {
  if ($dax -notmatch '^\s*(//[^\n]*\n\s*)*(DEFINE|EVALUATE)\s') { return [pscustomobject]@{ Codigo = 400; Texto = '{"error":{"message":"Só consultas de leitura são aceitas."}}' } }
  # O Power BI aceita até 120 consultas por minuto por pessoa.
  $falta = $IntervaloMs - ([DateTime]::UtcNow - $script:ultima).TotalMilliseconds
  if ($falta -gt 0) { Start-Sleep -Milliseconds ([int]$falta) }
  $script:ultima = [DateTime]::UtcNow
  $corpo = @{ queries = @(@{ query = $dax }); serializerSettings = @{ includeNulls = $true } } | ConvertTo-Json -Depth 5
  return Invoke-Servico 'POST' "$Api/v1.0/myorg/groups/$area/datasets/$modelo/executeQueries" $corpo
}

# ---------- definição do modelo publicado ----------
$acessoFabric = ''; $entrouNoFabric = $false
function Get-AcessoFabric {
  # Só quando o login do Power BI não tem o escopo do Fabric, e só se a empresa já tiver o módulo oficial Az.Accounts.
  if (-not (Get-Module -ListAvailable Az.Accounts)) { return '' }
  Import-Module Az.Accounts
  # Depois do primeiro login, o módulo renova o acesso sozinho; basta pedir de novo.
  if (-not $script:entrouNoFabric) {
    Write-Host '  O Fabric pediu outro login da Microsoft. Entre com a mesma conta.'
    Connect-AzAccount | Out-Null
    $script:entrouNoFabric = $true
  }
  $t = (Get-AzAccessToken -ResourceUrl 'https://api.fabric.microsoft.com').Token
  if ($t -is [securestring]) { $t = (New-Object System.Net.NetworkCredential '', $t).Password }
  return [string]$t
}
function New-Recusa([int]$codigo, [string]$texto) { return (@{ recusa = @{ codigo = $codigo; texto = $texto } } | ConvertTo-Json -Compress) }

function Get-Modelo($area, $modelo, $formato) {
  if ("$area" -notmatch '^[0-9a-fA-F-]{36}$' -or "$modelo" -notmatch '^[0-9a-fA-F-]{36}$' -or $formato -notin 'TMSL', 'TMDL') { return '{"erro":"Área ou modelo inválido."}' }
  $pedido = "$ApiFabric/v1/workspaces/$area/semanticModels/$modelo/getDefinition?format=$formato"
  # O acesso dura cerca de uma hora, e entre um relatório e outro pode passar mais que isso.
  if ($script:entrouNoFabric) { $script:acessoFabric = Get-AcessoFabric }
  $r = Invoke-Servico 'POST' $pedido '' $script:acessoFabric
  if (-not $script:acessoFabric -and ($r.Codigo -eq 401 -or $r.Texto -match 'InsufficientScopes')) {
    $script:acessoFabric = Get-AcessoFabric
    if ($script:acessoFabric) { $r = Invoke-Servico 'POST' $pedido '' $script:acessoFabric }
  }
  if ($r.Codigo -eq 200) { return $r.Texto }
  if ($r.Codigo -ne 202) { return New-Recusa $r.Codigo $r.Texto }
  # O endereço da operação é montado aqui, e não lido da resposta, para o acesso nunca ir a outro lugar.
  $operacao = if ($r.Resposta.Headers.Contains('x-ms-operation-id')) { [string](@($r.Resposta.Headers.GetValues('x-ms-operation-id'))[0]) } else { '' }
  if ($operacao -notmatch '^[0-9a-fA-F-]{36}$') { return New-Recusa 202 'O Fabric não informou a operação em andamento.' }
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds $(if ($teste) { 0 } else { 5 })
    $s = Invoke-Servico 'GET' "$ApiFabric/v1/operations/$operacao" '' $script:acessoFabric
    if ($s.Codigo -ne 200) { return New-Recusa $s.Codigo $s.Texto }
    $estado = ($s.Texto | ConvertFrom-Json).status
    if ($estado -eq 'Succeeded') {
      $f = Invoke-Servico 'GET' "$ApiFabric/v1/operations/$operacao/result" '' $script:acessoFabric
      if ($f.Codigo -eq 200) { return $f.Texto }
      return New-Recusa $f.Codigo $f.Texto
    }
    if ($estado -eq 'Failed') { return New-Recusa 200 $s.Texto }
  }
  return New-Recusa 0 'O Fabric passou de 5 minutos para montar a definição.'
}

# Um relatório publicado, pelo endereço que a pessoa colou.
$formatoDoCodigo = '[0-9a-fA-F-]{36}'
function Get-Publicado([string]$endereco) {
  if ($endereco -notmatch "^https://app\.powerbi\.com/groups/($formatoDoCodigo)/reports/($formatoDoCodigo)") { return @{ falta = 'O endereço do relatório não foi reconhecido. Ele começa com https://app.powerbi.com/groups/ e tem /reports/ no meio. A área pessoal (groups/me) não serve.' } }
  $area = $Matches[1]; $relatorio = $Matches[2]
  $r = Invoke-Servico 'GET' "$Api/v1.0/myorg/groups/$area/reports/$relatorio" ''
  if ($r.Codigo -ne 200) { return @{ falta = "O Power BI não encontrou o relatório desse endereço ($($r.Codigo)), ou a sua conta não pode vê-lo." } }
  $j = $r.Texto | ConvertFrom-Json
  return @{ area = $area; modelo = [string]$j.datasetId; areaDoModelo = $(if ($j.datasetWorkspaceId) { [string]$j.datasetWorkspaceId } else { $area }); publicado = @{ id = $relatorio; name = [string]$j.name; embedUrl = [string]$j.embedUrl } }
}

# Descobre a área e o modelo publicado: pelo endereço informado na tela ou pelo que o próprio PBIX diz.
function Find-Modelo($id, [string]$modelo, [string]$nomeArea, [string]$endereco) {
  if ($endereco) {
    $x = Get-Publicado $endereco
    if ($x.falta) { return $x }
    if ($entradas.Contains("$id")) { $enderecos["$id"] = $endereco; Save-Escolhas }
    # O modelo pode estar em outra área.
    return @{ area = $x.areaDoModelo; modelo = $x.modelo; areaDoRelatorio = $x.area; publicado = $x.publicado }
  }
  if ($modelo -notmatch "^$formatoDoCodigo$" -or -not $nomeArea) { return @{ falta = "O arquivo não diz em que área do Power BI o modelo está publicado." } }
  $filtro = [Uri]::EscapeDataString("name eq '$($nomeArea.Replace("'", "''"))'")
  $r = Invoke-Servico 'GET' "$Api/v1.0/myorg/groups?`$filter=$filtro" ''
  $areas = @(if ($r.Codigo -eq 200) { ($r.Texto | ConvertFrom-Json).value | Where-Object { $_.id } })
  if ($areas.Count -ne 1) { return @{ falta = "Não encontrei a área `"$nomeArea`" com a sua conta." } }
  return @{ area = [string]$areas[0].id; modelo = $modelo }
}

# Um PBIX grande quase só tem dados. Aqui vão as páginas e o resto, sem o modelo, que o kit pede ao serviço. O arquivo não é alterado.
function Get-SemDados([string]$caminho) {
  Add-Type -AssemblyName System.IO.Compression
  $entrada = [IO.File]::Open($caminho, 'Open', 'Read', 'ReadWrite')
  try {
    try { $pacote = New-Object IO.Compression.ZipArchive $entrada, ([IO.Compression.ZipArchiveMode]::Read) }
    catch { throw "Não consegui abrir $([IO.Path]::GetFileName($caminho)). Se ele tem rótulo de confidencialidade com criptografia, peça uma cópia que a sua conta possa abrir fora do Power BI." }
    $itens = @($pacote.Entries | Where-Object { $_.FullName -ne 'DataModel' -and $_.Name })
    if (($itens | Measure-Object Length -Sum).Sum -gt 300MB) { throw 'Mesmo sem os dados, o relatório passa de 300 MB.' }
    $memoria = New-Object IO.MemoryStream
    $novo = New-Object IO.Compression.ZipArchive $memoria, ([IO.Compression.ZipArchiveMode]::Create), $true
    foreach ($item in $itens) {
      $de = $item.Open(); $para = $novo.CreateEntry($item.FullName).Open()
      try { $de.CopyTo($para) } finally { $para.Close(); $de.Close() }
    }
    $novo.Dispose()
    return [Convert]::ToBase64String($memoria.ToArray())
  } finally { $entrada.Close() }
}
function Get-Entrada($id) {
  if (-not $entradas.Contains("$id")) { return '{"erro":"Relatório inválido."}' }
  $itens = $entradas["$id"].Arquivos
  $grande = { param($item) $item.Extension -eq '.pbix' -and $item.Length -gt $LimitePbix }
  if (($itens | Where-Object { -not (& $grande $_) } | Measure-Object Length -Sum).Sum -gt 300MB) { return '{"erro":"Os arquivos deste relatório passam de 300 MB. Use o PBIX sem os dados, um PBIT ou o projeto PBIP em .zip."}' }
  $partes = @($itens | ForEach-Object {
      $semDados = & $grande $_
      $conteudo = if ($semDados) { Get-SemDados $_.FullName } else { [Convert]::ToBase64String([IO.File]::ReadAllBytes($_.FullName)) }
      '{"nome":' + (ConvertTo-Json $_.Name -Compress) + ',"semDados":' + "$semDados".ToLower() + ',"conteudo":"' + $conteudo + '"}'
    })
  return '{"arquivos":[' + ($partes -join ',') + ']}'
}

# ---------- Databricks ----------
$acessoDbx = ''; $renovacaoDbx = ''; $falhaDbx = ''; $venceDbx = [DateTime]::MinValue
# Login oficial da pessoa no navegador (OAuth U2M com PKCE), como documentado pelo Databricks. Nada é gravado e não há senha no script.
function Get-AcessoDatabricks {
  if ($script:acessoDbx -and [DateTime]::UtcNow -lt $script:venceDbx) { return $script:acessoDbx }
  if (Update-Databricks) { return $script:acessoDbx }
  # Um login recusado não é tentado de novo a cada consulta.
  if ($script:falhaDbx) { throw $script:falhaDbx }
  try { return Connect-Databricks } catch { $script:falhaDbx = $_.Exception.Message; throw }
}
# O acesso obtido em um endereço nunca é usado em outro.
function Enter-Databricks([string]$texto) {
  $novo = Get-EnderecoDatabricks $texto
  if ($novo -ne $dbx.endereco) { $script:acessoDbx = ''; $script:renovacaoDbx = ''; $script:venceDbx = [DateTime]::MinValue }
  $script:falhaDbx = ''; $dbx.endereco = $novo
  Get-AcessoDatabricks | Out-Null
  Save-Escolhas
  return $novo
}
function Connect-Databricks {
  $url64 = { param($b) [Convert]::ToBase64String($b).TrimEnd('=').Replace('+', '-').Replace('/', '_') }
  $gerador = [Security.Cryptography.RandomNumberGenerator]::Create()
  $sorteio = New-Object byte[] 48; $gerador.GetBytes($sorteio); $verificador = & $url64 $sorteio
  $sorteio = New-Object byte[] 24; $gerador.GetBytes($sorteio); $estado = & $url64 $sorteio
  $sha = [Security.Cryptography.SHA256]::Create(); $desafio = & $url64 $sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($verificador))
  $volta = 'http://localhost:8020'
  $ouvinte = New-Object System.Net.HttpListener
  $ouvinte.Prefixes.Add("$volta/")
  try { $ouvinte.Start() } catch { throw 'Não consegui receber o login do Databricks: o endereço local localhost:8020 está em uso ou bloqueado.' }
  try {
    $chegada = $ouvinte.BeginGetContext($null, $null)
    $entrar = "$($dbx.endereco)/oidc/v1/authorize?client_id=databricks-cli&redirect_uri=$([Uri]::EscapeDataString($volta))&response_type=code&state=$estado&code_challenge=$desafio&code_challenge_method=S256&scope=$([Uri]::EscapeDataString('all-apis offline_access'))"
    Write-Host '  Entre no Databricks com a sua conta, na janela do navegador que abriu.'
    if ($teste) { $http.GetAsync($entrar) | Out-Null } else { Start-Process $entrar }
    $prazo = [DateTime]::UtcNow.AddMinutes(5); $codigo = ''
    while (-not $codigo) {
      if (-not $chegada.AsyncWaitHandle.WaitOne(1000)) { if ([DateTime]::UtcNow -gt $prazo) { throw 'O login do Databricks não foi concluído em 5 minutos.' }; continue }
      $c = $ouvinte.EndGetContext($chegada)
      $q = $c.Request.QueryString
      $certo = $q['state'] -ceq $estado
      $falha = if ($certo -and $q['error']) { "$($q['error']) $($q['error_description'])" } else { '' }
      if ($certo -and $q['code']) { $codigo = $q['code'] }
      $bytes = $utf8.GetBytes('<!doctype html><meta charset="utf-8"><p style="font:16px sans-serif">' + $(if ($codigo) { 'Login recebido. Pode fechar esta aba.' } else { 'Login não concluído. Volte à janela do kit.' }))
      $c.Response.ContentType = 'text/html; charset=utf-8'; $c.Response.OutputStream.Write($bytes, 0, $bytes.Length); $c.Response.Close()
      if ($falha) { throw "O Databricks recusou o login: $falha" }
      if (-not $codigo) { $chegada = $ouvinte.BeginGetContext($null, $null) }
    }
  } finally { $ouvinte.Close() }
  $campos = "client_id=databricks-cli&grant_type=authorization_code&scope=$([Uri]::EscapeDataString('all-apis offline_access'))&redirect_uri=$([Uri]::EscapeDataString($volta))&code_verifier=$verificador&code=$([Uri]::EscapeDataString($codigo))"
  $r = $http.PostAsync("$($dbx.endereco)/oidc/v1/token", (New-Object System.Net.Http.StringContent $campos, $utf8, 'application/x-www-form-urlencoded')).GetAwaiter().GetResult()
  $texto = $r.Content.ReadAsStringAsync().GetAwaiter().GetResult()
  if (-not $r.IsSuccessStatusCode) { throw "O Databricks não liberou o acesso ($([int]$r.StatusCode)). Peça ao administrador para permitir o login do aplicativo oficial databricks-cli." }
  Set-AcessoDatabricks ($texto | ConvertFrom-Json)
  return $script:acessoDbx
}
# O acesso e o código que o renova ficam só na memória desta execução.
function Set-AcessoDatabricks($j) {
  $script:acessoDbx = [string]$j.access_token
  if ($j.refresh_token) { $script:renovacaoDbx = [string]$j.refresh_token }
  $script:venceDbx = [DateTime]::UtcNow.AddSeconds([Math]::Max(60, [int]$j.expires_in - 300))
}
# O acesso dura cerca de uma hora. Renovar evita parar uma execução longa à espera de outro login. Se a renovação for recusada, o login é pedido de novo.
function Update-Databricks {
  if (-not $script:renovacaoDbx) { return $false }
  $campos = "client_id=databricks-cli&grant_type=refresh_token&refresh_token=$([Uri]::EscapeDataString($script:renovacaoDbx))"
  # Cada código de renovação é usado uma vez só; o serviço pode mandar outro na resposta.
  $anterior = $script:renovacaoDbx; $script:renovacaoDbx = ''
  try {
    $r = $http.PostAsync("$($dbx.endereco)/oidc/v1/token", (New-Object System.Net.Http.StringContent $campos, $utf8, 'application/x-www-form-urlencoded')).GetAwaiter().GetResult()
    if (-not $r.IsSuccessStatusCode) { return $false }
    $j = $r.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
    if (-not $j.access_token) { return $false }
    if (-not $j.refresh_token) { $script:renovacaoDbx = $anterior }
    Set-AcessoDatabricks $j
    return $true
  } catch { return $false }
}
function Invoke-Databricks([string]$metodo, [string]$caminho, [string]$corpo = '', [string]$versao = '2.0') {
  if (-not $dbx.endereco) { return [pscustomobject]@{ Codigo = 400; Texto = '{"erro":"Falta o endereço do Databricks."}' } }
  $r = Invoke-Servico $metodo "$($dbx.endereco)/api/$versao/$caminho" $corpo (Get-AcessoDatabricks)
  # Recusado por acesso vencido: o serviço não executou nada, então dá para repetir uma vez com o acesso renovado.
  if ($r.Codigo -eq 401 -and (Update-Databricks)) { $r = Invoke-Servico $metodo "$($dbx.endereco)/api/$versao/$caminho" $corpo $script:acessoDbx }
  return $r
}

# O que a conta da pessoa enxerga, para ela escolher na tela em vez de digitar.
function Get-Lista([string]$tipo, [string]$catalogo) {
  $versao = '2.0'; $campoId = 'name'; $campoNome = 'name'
  switch ($tipo) {
    'warehouses' { $caminho = 'sql/warehouses'; $campo = 'warehouses'; $campoId = 'id' }
    'genies' { $caminho = 'genie/spaces?page_size=100'; $campo = 'spaces'; $campoId = 'space_id'; $campoNome = 'title' }
    'catalogos' { $caminho = 'unity-catalog/catalogs?max_results=0'; $campo = 'catalogs'; $versao = '2.1' }
    'esquemas' { $caminho = "unity-catalog/schemas?max_results=0&catalog_name=$([Uri]::EscapeDataString($catalogo))"; $campo = 'schemas'; $versao = '2.1' }
    'grupos' { $caminho = 'preview/scim/v2/Groups?attributes=displayName&count=100'; $campo = 'Resources'; $campoId = 'displayName'; $campoNome = 'displayName' }
    default { throw 'Lista desconhecida.' }
  }
  $itens = New-Object System.Collections.ArrayList; $proxima = ''; $falta = ''
  # O limite de páginas evita prender a tela em empresas muito grandes. O que ficar de fora pode ser digitado.
  for ($i = 0; $i -lt 20; $i++) {
    $r = Invoke-Databricks 'GET' "$caminho$proxima" '' $versao
    if ($r.Codigo -ne 200) { $falta = "a sua conta não pôde listar ($($r.Codigo))."; break }
    $j = Read-Json $r.Texto
    $lidos = @($j.$campo | Where-Object { $_ })
    foreach ($x in $lidos) {
      if ($tipo -eq 'catalogos' -and $x.name -in 'system', 'samples') { continue }
      if ($tipo -eq 'esquemas' -and $x.name -eq 'information_schema') { continue }
      $detalhe = if ($tipo -eq 'warehouses') { if ($x.state -eq 'RUNNING') { 'ligado' } else { 'desligado' } } else { '' }
      [void]$itens.Add(@{ id = [string]$x.$campoId; nome = [string]$x.$campoNome; detalhe = $detalhe })
    }
    if ($tipo -eq 'grupos') {
      if (-not $lidos.Count -or ($i + 1) * 100 -ge [int]$j.totalResults) { break }
      $proxima = "&startIndex=$(($i + 1) * 100 + 1)"
    } else {
      if (-not $j.next_page_token) { break }
      $proxima = "$(if ($caminho.Contains('?')) { '&' } else { '?' })page_token=$([Uri]::EscapeDataString([string]$j.next_page_token))"
    }
  }
  return (@{ itens = @($itens | Sort-Object { $_.nome }); falta = $falta } | ConvertTo-Json -Depth 4 -Compress)
}

# Só leitura: começa com SELECT ou WITH, um comando só, e nenhuma palavra que grave fora de textos, nomes e comentários.
function Test-Leitura([string]$sql) {
  $limpo = [regex]::Replace($sql, "(?s)'(?:\\.|[^'\\])*'|`"(?:\\.|[^`"\\])*`"|``(?:[^``]|````)*``|/\*.*?\*/|--[^\r\n]*", ' x ')
  if ($limpo -match ';') { return $false }
  if ($limpo -notmatch '^\s*(SELECT|WITH)\b') { return $false }
  return $limpo -notmatch '\b(INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|COPY|GRANT|REVOKE|CALL|EXECUTE|REFRESH|OPTIMIZE|VACUUM|UNDROP|RESTORE|MSCK|CACHE|USE|SET|http_request|ai_\w+|remote_query|read_files)\b'
}
function Send-Sql([string]$sql) {
  $corpo = @{ warehouse_id = "$($dbx.warehouse)"; statement = $sql; wait_timeout = '30s'; on_wait_timeout = 'CONTINUE'; disposition = 'INLINE'; format = 'JSON_ARRAY' } | ConvertTo-Json
  return Invoke-Databricks 'POST' 'sql/statements' $corpo
}
# O conteúdo de uma visão nova segue a mesma regra das consultas. Na metric view, só passam as linhas que o kit escreve, e cada fórmula é conferida.
function Test-Visao([string]$sql) {
  if ($sql -cnotmatch '(?s)^CREATE VIEW (?<visao>(?:`(?:[^`]|``)+`\.){2}`(?<tipo>base|metricas)_\w+`)\s+(?<resto>.*)$') { return $false }
  $tipo = $Matches.tipo; $resto = $Matches.resto
  if ($tipo -ceq 'base') { return $resto -cmatch '(?s)^AS\s+(?<corpo>.*)$' -and (Test-Leitura $Matches.corpo) }
  if ($resto -cnotmatch '(?s)^WITH METRICS\s+LANGUAGE YAML\s+AS \$\$\n(?<yaml>.*)\n\$\$\s*$') { return $false }
  $yaml = $Matches.yaml
  if ($yaml.Contains('$$')) { return $false }
  foreach ($linha in $yaml -split '\n') {
    if ($linha -cmatch '^    expr: (?<formula>"(?:[^"\\]|\\.)*")$') {
      if (-not (Test-Leitura "SELECT $($Matches.formula | ConvertFrom-Json)")) { return $false }
    } elseif ($linha -cnotmatch '^(?:version: 1\.1|fields:|measures:|  - name: \w+|(?:comment|source|    display_name|    comment): "(?:[^"\\]|\\.)*")$') { return $false }
  }
  return $true
}
function Send-Criacao([string]$sql) {
  if (-not $podeCriarVisoes) { return [pscustomobject]@{ Codigo = 400; Texto = '{"erro":"A criação de visões não foi escolhida na tela."}' } }
  $alvo = [regex]::Escape("``$($dbx.catalogo)``.``$($dbx.esquema)``.``")
  # Só visões novas, só no esquema indicado e sem trocar nenhuma que já exista.
  if (-not $dbx.catalogo -or -not $dbx.esquema -or $sql -cnotmatch "^CREATE VIEW $alvo(base|metricas)_\w+``\s") { return [pscustomobject]@{ Codigo = 400; Texto = '{"erro":"Só é permitido criar as visões do kit no esquema escolhido na tela."}' } }
  if (-not (Test-Visao $sql)) { return [pscustomobject]@{ Codigo = 400; Texto = '{"erro":"A visão tem um comando que não é de leitura, e não foi criada."}' } }
  return Send-Sql $sql
}

# ---------- navegador ----------
if (-not $Navegador) {
  $candidatos = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) | Where-Object { $_ } | ForEach-Object { Join-Path $_ 'Microsoft\Edge\Application\msedge.exe' }
  $Navegador = $candidatos | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $Navegador) { Parar 'Não encontrei o Microsoft Edge. Informe o caminho com -Navegador.' }
}
$perfil = Join-Path ([IO.Path]::GetTempPath()) ("kit-databricks-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $perfil | Out-Null

# ---------- comparação da tela ----------
# Uma segunda janela, com perfil próprio, só quando a pessoa pede a comparação na tela do kit.
# Só ela abre o canal de automação do navegador, usado para fotografar e ler o texto da página. A janela principal nunca o abre.
$perfilDaComparacao = "$perfil-comparacao"
$processoDaComparacao = $null; $comparando = $false; $semSinal = 0; $trabalhos = '[]'; $resultadoDaComparacao = ''
function Open-Comparacao([string]$pedido) {
  if ($script:comparando) { throw 'A comparação já está aberta.' }
  $script:trabalhos = $pedido; $script:resultadoDaComparacao = ''; $script:semSinal = 0
  New-Item -ItemType Directory -Force $perfilDaComparacao | Out-Null
  # Escala fixa: sem isso, um Windows com zoom de 125% ou 150% desalinha as fotos.
  $opcoes = @('--remote-debugging-port=0', "--user-data-dir=`"$perfilDaComparacao`"", '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1400,950', "--app=`"${base}painel/comparar.html`"")
  $script:processoDaComparacao = Start-Process -FilePath $Navegador -ArgumentList $opcoes -PassThru
  $script:comparando = $true
}
function Close-Comparacao {
  $script:comparando = $false
  if ($script:aba) { try { Send-Aba $script:aba 'Browser.close' @{} | Out-Null } catch { }; $script:aba.Dispose(); $script:aba = $null }
  if ($script:processoDaComparacao -and -not $script:processoDaComparacao.HasExited) { Start-Sleep -Seconds 1; Stop-Process -Id $script:processoDaComparacao.Id -ErrorAction SilentlyContinue }
}
# O Edge pode continuar aberto em segundo plano depois que a janela fecha. Na dúvida, considera aberta.
function Test-JanelaDaComparacao {
  $arquivo = Join-Path $perfilDaComparacao 'DevToolsActivePort'
  if (-not (Test-Path -LiteralPath $arquivo)) { return $true }
  try {
    $script:portaAba = [int](Get-Content -LiteralPath $arquivo -TotalCount 1)
    return @(Get-Abas | Where-Object { $_.type -eq 'page' -and $_.url -like '*/comparar.html*' }).Count -gt 0
  } catch { return $true }
}
function Get-EstadoDaComparacao {
  if ($script:resultadoDaComparacao) { return $script:resultadoDaComparacao }
  # A janela dá sinal a cada poucos segundos. Conta perguntas sem sinal, e não horas: o computador pode ter dormido.
  $script:semSinal++
  $fechou = $script:semSinal -gt 10 -and ($script:processoDaComparacao.HasExited -or -not (Test-JanelaDaComparacao))
  if ($fechou -or $script:semSinal -gt 70) { Close-Comparacao; return '{"fechada":true}' }
  return '{}'
}

# Conversa com a aba pelo canal de automação do próprio Edge, só neste computador.
function Connect-Aba($endereco) {
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ws.Options.KeepAliveInterval = [TimeSpan]::FromSeconds(20)
  $prazo = New-Object System.Threading.CancellationTokenSource 15000
  $ws.ConnectAsync([Uri]$endereco, $prazo.Token).GetAwaiter().GetResult() | Out-Null
  return $ws
}
$contador = 0
function Send-Aba($ws, [string]$metodo, $parametros) {
  $script:contador++
  $n = $script:contador
  $mensagem = @{ id = $n; method = $metodo; params = $parametros } | ConvertTo-Json -Depth 10 -Compress
  $prazo = New-Object System.Threading.CancellationTokenSource 60000
  $bytes = $utf8.GetBytes($mensagem)
  $ws.SendAsync((New-Object 'System.ArraySegment[byte]' (, $bytes)), [Net.WebSockets.WebSocketMessageType]::Text, $true, $prazo.Token).GetAwaiter().GetResult() | Out-Null
  $buffer = New-Object byte[] 262144
  while ($true) {
    $memoria = New-Object IO.MemoryStream
    do {
      $parte = $ws.ReceiveAsync((New-Object 'System.ArraySegment[byte]' (, $buffer)), $prazo.Token).GetAwaiter().GetResult()
      $memoria.Write($buffer, 0, $parte.Count)
    } while (-not $parte.EndOfMessage)
    $texto = $utf8.GetString($memoria.ToArray())
    # Avisos do navegador chegam pelo mesmo canal; interessa só a resposta deste pedido.
    if ($texto -match "^\{`"id`":$n[,}]") {
      if ($texto -match '^\{"id":\d+,"error"') { throw "O navegador recusou ${metodo}: $($texto.Substring(0, [Math]::Min(300, $texto.Length)))" }
      return $texto
    }
  }
}
function Get-Abas { return @(((New-Object System.Net.WebClient).DownloadString("http://127.0.0.1:$script:portaAba/json/list") | ConvertFrom-Json) | ForEach-Object { $_ }) }

$aba = $null; $portaAba = 0; $semImagem = ''
function Connect-Painel {
  if ($script:aba -and $script:aba.State -eq 'Open') { return $true }
  if ($script:semImagem) { return $false }
  $arquivo = Join-Path $perfilDaComparacao 'DevToolsActivePort'
  for ($i = 0; $i -lt 20 -and -not (Test-Path -LiteralPath $arquivo); $i++) { Start-Sleep -Milliseconds 500 }
  if (-not (Test-Path -LiteralPath $arquivo)) {
    $script:semImagem = 'O Edge não abriu o canal de automação. A empresa pode ter bloqueado esse recurso (política RemoteDebuggingAllowed).'
    Write-Host "  $script:semImagem Sigo sem fotos e sem ler o texto da tela."
    return $false
  }
  $script:portaAba = [int]([IO.File]::ReadAllLines($arquivo)[0])
  $alvo = Get-Abas | Where-Object { $_.type -eq 'page' -and $_.url -like "$script:base*" } | Select-Object -First 1
  if (-not $alvo) { return $false }
  $script:aba = Connect-Aba $alvo.webSocketDebuggerUrl
  return $true
}

function Save-Foto($p) {
  if (-not (Connect-Painel)) { return (@{ erro = "$script:semImagem" } | ConvertTo-Json -Compress) }
  $r = Send-Aba $script:aba 'Page.captureScreenshot' @{ format = 'png'; clip = @{ x = [double]$p.x; y = [double]$p.y; width = [double]$p.l; height = [double]$p.a; scale = 1 } }
  if ($r -notmatch '"data":"([^"]+)"') { throw 'Foto vazia.' }
  [IO.File]::WriteAllBytes((Get-Destino $p.arquivo), [Convert]::FromBase64String($Matches[1]))
  return '{"ok":true}'
}

function Get-Textos($p) {
  if (-not (Connect-Painel)) { return (@{ erro = "$script:semImagem" } | ConvertTo-Json -Compress) }
  # O relatório do Power BI fica em um quadro de outra origem, com canal próprio.
  $alvo = Get-Abas | Where-Object { $_.type -eq 'iframe' -and $_.url -like "$($p.origem)*" } | Select-Object -Last 1
  if (-not $alvo) { return '{"erro":"Não encontrei o quadro do relatório."}' }
  $ws = Connect-Aba $alvo.webSocketDebuggerUrl
  try {
    $codigo = "JSON.stringify(" + [IO.File]::ReadAllText((Join-Path $raiz 'painel/textos.js'), $utf8).Trim() + "(document))"
    $r = Send-Aba $ws 'Runtime.evaluate' @{ expression = $codigo; returnByValue = $true }
    $r = Read-Json $r
    if ($r.result.exceptionDetails) { return '{"erro":"A leitura do texto falhou."}' }
    return '{"textos":' + $r.result.result.value + '}'
  } finally { $ws.Dispose() }
}

# ---------- servidor local do painel ----------
$execucao = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
$resultados = Join-Path $raiz "resultados/$execucao"
function Get-Destino([string]$nome) {
  if ($nome -notmatch '^[\w-]+(/[\w-]+)?\.(png|json|html|csv|sql|md|zip)$') { throw "Nome de arquivo inválido: $nome" }
  $destino = Join-Path $resultados $nome
  New-Item -ItemType Directory -Force (Split-Path $destino) | Out-Null
  return $destino
}

# O resultado parcial é regravado várias vezes. Ele só troca o anterior depois de estar inteiro no disco.
function Save-Texto([string]$destino, [string]$texto) {
  if ((Split-Path $destino -Leaf) -ne 'parcial.json' -or -not [IO.File]::Exists($destino)) { [IO.File]::WriteAllText($destino, $texto, $utf8); return }
  $novo = "$destino.novo"
  [IO.File]::WriteAllText($novo, $texto, $utf8)
  [IO.File]::Replace($novo, $destino, [NullString]::Value)
}
# O que a execução anterior deste relatório deixou guardado. Só vale a mais recente que chegou a ler alguma coisa.
function Get-Parcial([string]$id) {
  $pastaDasExecucoes = Join-Path $raiz 'resultados'
  if (-not $entradas.Contains($id) -or -not (Test-Path -LiteralPath $pastaDasExecucoes)) { return '{}' }
  $achado = Get-ChildItem -LiteralPath $pastaDasExecucoes -Directory | Where-Object { $_.Name -match '^\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d$' -and $_.Name -lt $execucao } | Sort-Object Name -Descending |
    ForEach-Object { Join-Path $_.FullName "$id/parcial.json" } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $achado) { return '{}' }
  return [IO.File]::ReadAllText($achado, $utf8)
}

$segredo = [guid]::NewGuid().ToString('N')
$servidor = $null
foreach ($porta in (Get-Random -InputObject (20000..45000) -Count 15)) {
  $tentativa = New-Object System.Net.HttpListener
  $tentativa.Prefixes.Add("http://localhost:$porta/$segredo/")
  try { $tentativa.Start(); $servidor = $tentativa; break } catch { $tentativa.Close() }
}
if (-not $servidor) { Parar 'Não consegui abrir o endereço local do painel. A empresa pode ter bloqueado servidores locais.' }
$base = "http://localhost:$porta/$segredo/"
$tipos = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.png' = 'image/png' }

# A página só carrega o que está nesta pasta e só conversa com este script.
$regras = "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; form-action 'none'; base-uri 'none'"

# Só a janela da comparação abre quadros, e só do Power BI.
$quadros = if ($teste) { $Api } else { 'https://*.powerbi.com https://*.fabric.microsoft.com' }
$regrasDaComparacao = "$regras; frame-src blob: $quadros"
if ($teste) { $regrasDaComparacao = $regrasDaComparacao.Replace("connect-src 'self'", "connect-src 'self' $Api") }

function Send-Resposta($c, [int]$codigo, [string]$tipo, [byte[]]$bytes, [string]$politica = $regras) {
  $c.Response.Headers['Content-Security-Policy'] = $politica
  $c.Response.Headers['X-Content-Type-Options'] = 'nosniff'
  $c.Response.StatusCode = $codigo
  $c.Response.ContentType = $tipo
  $c.Response.Headers['Cache-Control'] = 'no-store'
  $c.Response.ContentLength64 = $bytes.Length
  $c.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  $c.Response.Close()
}
function Get-Codigo($valor) { if ("$valor" -notmatch '^[\w-]{1,80}$') { throw 'Código inválido.' }; return "$valor" }
function Send-Json($c, [string]$json, [int]$codigo = 200) { Send-Resposta $c $codigo $tipos['.json'] $utf8.GetBytes($json) }

$argumentos = @("--user-data-dir=`"$perfil`"", '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1000,800', "--app=`"${base}painel/databricks.html`"")
$processo = Start-Process -FilePath $Navegador -ArgumentList $argumentos -PassThru
Write-Host "Painel aberto. Responda às perguntas nele e deixe as duas janelas abertas até terminar."

$fim = $false; $vazias = 0; $falta = ''
try {
  $espera = $servidor.BeginGetContext($null, $null)
  while (-not $fim) {
    if (-not $espera.AsyncWaitHandle.WaitOne(2000)) {
      # O painel dá sinal a cada poucos segundos; sem ele, a janela foi fechada. Conta esperas, e não horas: o computador pode ter dormido.
      $vazias++
      if ($vazias -gt 90) { Write-Host 'O painel foi fechado antes do fim.'; break }
      continue
    }
    $c = $servidor.EndGetContext($espera)
    $espera = $servidor.BeginGetContext($null, $null)
    $vazias = 0
    try {
      $caminho = [Web.HttpUtility]::UrlDecode($c.Request.Url.AbsolutePath).Substring($segredo.Length + 2)
      $p = $null
      if ($c.Request.HttpMethod -eq 'POST' -and $caminho -notin 'api/adicionar', 'api/gravar') {
        $leitor = New-Object IO.StreamReader $c.Request.InputStream, $utf8
        $corpo = $leitor.ReadToEnd()
        if ($caminho -notin 'api/salvar', 'api/comparar/abrir', 'api/comparar/fim') { $p = Read-Json $corpo }
      }
      switch -Regex ($caminho) {
        '^api/sinal$' { if ($p.janela -eq 'comparar') { $semSinal = 0 }; Send-Json $c '{}'; break }
        '^api/config$' {
          Send-Json $c ('{"escolhas":' + (Get-Escolhas) + ',"relatorios":' + (Get-ListaRelatorios) + ',"pedidos":[' + (@($pedidos | ForEach-Object { ConvertTo-Json $_ -Compress }) -join ',') + '],"automatico":' + "$Automatico".ToLower() + ',"respondido":' + "$respondido".ToLower() + '}'); break
        }
        '^api/relatorios$' { Send-Json $c ('{"relatorios":' + (Get-ListaRelatorios) + '}'); break }
        '^api/adicionar$' {
          # Lido do endereço bruto, sempre em UTF-8, para não errar os acentos do nome.
          $q = [Web.HttpUtility]::ParseQueryString($c.Request.Url.Query, $utf8)
          Send-Json $c (@{ id = Add-Arquivo $c.Request $q['nome'] $q['relatorio'] } | ConvertTo-Json -Compress); break
        }
        '^api/fazer$' { Set-Fazer $p; Save-Escolhas; Send-Json $c '{}'; break }
        '^api/catalogo/lembrar$' { if ($entradas.Contains("$($p.id)")) { $catalogos["$($p.id)"] = ConvertTo-Tabela $p.mapa; Save-Escolhas }; Send-Json $c '{}'; break }
        '^api/comparar/lembrar$' { if ($entradas.Contains("$($p.id)")) { $comparacoes["$($p.id)"] = ConvertTo-Tabela $p.escolha; Save-Escolhas }; Send-Json $c '{}'; break }
        '^api/escolhas$' { Set-Escolhas $p; Save-Escolhas; Send-Json $c '{"ok":true}'; break }
        '^api/databricks/entrar$' { Send-Json $c (@{ endereco = Enter-Databricks $p.endereco } | ConvertTo-Json -Compress); break }
        '^api/databricks/listar$' { Send-Json $c (Get-Lista $p.tipo $p.catalogo); break }
        '^api/localizar$' { Send-Json $c (Find-Modelo $p.id $p.modelo $p.area $p.endereco | ConvertTo-Json -Depth 4 -Compress); break }
        '^api/publicado$' { Send-Json $c (Get-Publicado $p.endereco | ConvertTo-Json -Depth 4 -Compress); break }
        '^api/publicados$' { $r = Invoke-Servico 'GET' "$Api/v1.0/myorg/groups/$(Get-Codigo $p.area)/reports" ''; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/modelo$' { Send-Json $c (Get-Modelo $p.area $p.modelo $p.formato); break }
        '^api/entrada$' { Send-Json $c (Get-Entrada $p.id); break }
        '^api/atualizacao$' { $r = Invoke-Servico 'GET' "$Api/v1.0/myorg/groups/$($p.area)/datasets/$($p.modelo)/refreshes?`$top=1" ''; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/databricks/consulta$' {
          if (-not (Test-Leitura $p.sql)) { Send-Json $c '{"erro":"Só consultas de leitura são aceitas."}' 400; break }
          $r = Send-Sql $p.sql; Send-Json $c $r.Texto $r.Codigo; break
        }
        '^api/databricks/criar$' { $r = Send-Criacao $p.sql; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/databricks/estado$' { $r = Invoke-Databricks 'GET' "sql/statements/$(Get-Codigo $p.id)"; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/databricks/cancelar$' { $r = Invoke-Databricks 'POST' "sql/statements/$(Get-Codigo $p.id)/cancel" '{}'; Send-Json $c '{}' $r.Codigo; break }
        '^api/databricks/parte$' { $r = Invoke-Databricks 'GET' "sql/statements/$(Get-Codigo $p.id)/result/chunks/$([int]$p.parte)"; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/genie/perguntar$' { $r = Invoke-Databricks 'POST' "genie/spaces/$(Get-Codigo $p.espaco)/start-conversation" (@{ content = [string]$p.pergunta } | ConvertTo-Json); Send-Json $c $r.Texto $r.Codigo; break }
        '^api/genie/(mensagem|resultado)$' {
          $caminhoGenie = "genie/spaces/$(Get-Codigo $p.espaco)/conversations/$(Get-Codigo $p.conversa)/messages/$(Get-Codigo $p.mensagem)"
          if ($caminho -eq 'api/genie/resultado') { $caminhoGenie += "/attachments/$(Get-Codigo $p.anexo)/query-result" }
          $r = Invoke-Databricks 'GET' $caminhoGenie; Send-Json $c $r.Texto $r.Codigo; break
        }
        '^api/genie/criar$' {
          if (-not $podeCriarGenie) { Send-Json $c '{"erro":"A criação da Genie não foi escolhida na tela."}' 400; break }
          $r = Invoke-Databricks 'POST' 'genie/spaces' (@{ title = [string]$p.title; description = [string]$p.description; warehouse_id = "$($dbx.warehouse)"; serialized_space = [string]$p.serialized_space } | ConvertTo-Json); Send-Json $c $r.Texto $r.Codigo; break
        }
        '^api/genie/lembrar$' { if ($entradas.Contains("$($p.id)")) { $dbx.genies["$($p.id)"] = Get-Codigo $p.espaco; Save-Escolhas }; Send-Json $c '{}'; break }
        '^api/consulta$' { $r = Invoke-Consulta $p.area $p.modelo $p.dax; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/parcial$' { Send-Json $c (Get-Parcial $p.id); break }
        '^api/salvar$' { Save-Texto (Get-Destino $c.Request.QueryString['arquivo']) $corpo; Send-Json $c '{"ok":true}'; break }
        '^api/gravar$' {
          $saida = [IO.File]::Create((Get-Destino $c.Request.QueryString['arquivo']))
          try { $c.Request.InputStream.CopyTo($saida) } finally { $saida.Close() }
          Send-Json $c '{"ok":true}'; break
        }
        '^api/comparar/abrir$' { Open-Comparacao $corpo; Send-Json $c '{}'; break }
        '^api/comparar/estado$' { Send-Json $c (Get-EstadoDaComparacao); break }
        '^api/(acesso|tela|foto|textos|comparar/(trabalhos|fim))$' { if (-not $comparando) { Send-Json $c '{"erro":"A comparação da tela não foi pedida."}' 404; break } }
        '^api/comparar/trabalhos$' { Send-Json $c $trabalhos; break }
        '^api/comparar/fim$' { $resultadoDaComparacao = $corpo; Send-Json $c '{}'; Close-Comparacao; break }
        '^api/acesso$' { Send-Json $c (@{ token = (Get-Acesso) } | ConvertTo-Json -Compress); break }
        '^api/tela$' {
          if (Connect-Painel) { Send-Aba $aba 'Emulation.setDeviceMetricsOverride' @{ width = [int]$p.l; height = [int]$p.a; deviceScaleFactor = 1; mobile = $false } | Out-Null; Send-Json $c '{"ok":true}' }
          else { Send-Json $c (@{ erro = "$semImagem" } | ConvertTo-Json -Compress) }
          break
        }
        '^api/foto$' { Send-Json $c (Save-Foto $p); break }
        '^api/textos$' { Send-Json $c (Get-Textos $p); break }
        '^api/passo$' { Write-Host "  $($p.texto)"; Send-Json $c '{}'; break }
        '^api/fim$' { Send-Json $c '{}'; $fim = $true; break }
        '^api/falta$' { Send-Json $c '{}'; $falta = [string]$p.texto; $fim = $true; break }
        '^painel/[\w. -]+\.(html|js|json)$' {
          if (-not $conferidos[$caminho]) { Send-Json $c '{"erro":"Arquivo fora da lista do kit."}' 404; break }
          $f = Join-Path $raiz $caminho; Send-Resposta $c 200 $tipos[[IO.Path]::GetExtension($f)] ([IO.File]::ReadAllBytes($f)) $(if ($caminho -eq 'painel/comparar.html') { $regrasDaComparacao } else { $regras }); break }
        '^resultados/' { $f = Get-Destino ($caminho.Substring(11)); Send-Resposta $c 200 $tipos[[IO.Path]::GetExtension($f)] ([IO.File]::ReadAllBytes($f)); break }
        default { Send-Json $c '{"erro":"Endereço desconhecido."}' 404 }
      }
    } catch {
      Write-Host "  Falha em ${caminho}: $($_.Exception.Message)"
      try { Send-Json $c (@{ erro = $_.Exception.Message; parar = [bool]$falhaDbx } | ConvertTo-Json -Compress) 500 } catch { }
    }
  }
} finally {
  $servidor.Close()
  Close-Comparacao
  if ($processo -and -not $processo.HasExited) { Start-Sleep -Seconds 1; Stop-Process -Id $processo.Id -ErrorAction SilentlyContinue }
  # Os perfis são temporários e só existem para esta execução.
  Start-Sleep -Seconds 1
  foreach ($pasta in $perfil, $perfilDaComparacao) { Remove-Item -LiteralPath $pasta -Recurse -Force -ErrorAction SilentlyContinue }
}
# 3: falta algo que só a pessoa pode responder. 1: o painel fechou antes do fim.
if ($falta) { Write-Host "FALTA: $falta" -ForegroundColor Yellow; exit 3 }
if ($Automatico -and -not $fim) { exit 1 }
$relatorioFinal = Join-Path $resultados 'relatorio.html'
if (Test-Path -LiteralPath $relatorioFinal) { Write-Host "Pronto: $relatorioFinal" -ForegroundColor Green; if ($env:OS -eq 'Windows_NT' -and -not $Automatico) { Invoke-Item -LiteralPath $relatorioFinal } }
