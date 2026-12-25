<#
Do Power BI ao Databricks: lê a definição do modelo publicado, converte as medidas e compara os números com o Power BI.
Por padrão só lê. Tudo o que grava fora desta pasta vem desligado em config.json: criarVisoes (Unity Catalog) e criarGenie (Databricks).
Os relatórios vão na pasta entrada, e os resultados ficam na pasta resultados.

Uso:  .\homologar.ps1                      (todos os relatórios da pasta entrada)
      .\homologar.ps1 -Relatorio vendas    (um só)
#>
param(
  [string[]]$Relatorio = @(),
  [string]$Navegador = '',
  [string]$Api = 'https://api.powerbi.com',
  [string]$ApiFabric = 'https://api.fabric.microsoft.com',
  [int]$IntervaloMs = 520
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.Web
$utf8 = New-Object System.Text.UTF8Encoding $false
$raiz = $PSScriptRoot

# Resumo (SHA-256) de INTEGRIDADE.json, que lista o resumo de cada arquivo do kit. Como fica dentro deste script,
# a assinatura do script protege o kit inteiro. Preenchido por fonte/selar.mjs.
$selo = 'e76cb6ae2d39941cc07f4f193c4e575de95d07e1bb73fdb3de01d1d0d6d141be'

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

# O config.json é de cada pessoa e fica fora do Git. Na primeira vez, sai do modelo.
$arquivoConfig = Join-Path $raiz 'config.json'
if (-not (Test-Path -LiteralPath $arquivoConfig)) { Copy-Item -LiteralPath (Join-Path $raiz 'config.exemplo.json') -Destination $arquivoConfig }
$config = [IO.File]::ReadAllText($arquivoConfig, $utf8)
try { $opcoes = $config | ConvertFrom-Json } catch { Parar 'O config.json tem um erro de escrita, como uma vírgula ou aspas faltando. Corrija, ou apague o arquivo para começar de novo pelo modelo.' }
$dbx = $opcoes.databricks
$teste = $Api -like 'http://127.0.0.1:*'
if ($dbx.endereco) {
  $dbx.endereco = ([string]$dbx.endereco).TrimEnd('/')
  if ($dbx.endereco -notmatch '^https://[\w.-]+\.(azuredatabricks\.net|cloud\.databricks\.com|gcp\.databricks\.com)$' -and -not ($teste -and $dbx.endereco -match '^http://127\.0\.0\.1:\d+$')) { Parar "O endereço do Databricks em config.json não foi reconhecido: $($dbx.endereco)" }
  if ("$($dbx.warehouse)" -notmatch '^[0-9a-fA-F]*$') { Parar 'O "warehouse" em config.json é só o código no fim do endereço do SQL warehouse.' }
  foreach ($nome in $dbx.catalogo, $dbx.esquema) { if ("$nome" -notmatch '^\w*$') { Parar 'Catálogo e esquema, em config.json, aceitam só letras, números e sublinhado.' } }
}

# ---------- relatórios da pasta entrada ----------
# Um arquivo solto é um relatório. Uma pasta também: nela cabem o PBIX e, se for o caso, o arquivo do modelo.
$extensoes = '.pbix', '.pbit', '.bim', '.tmdl', '.zip'
$entradas = [ordered]@{}
foreach ($item in @(Get-ChildItem -LiteralPath (Join-Path $raiz 'entrada') -ErrorAction SilentlyContinue | Sort-Object Name)) {
  if ($item.PSIsContainer) { $nome = $item.Name; $arquivos = @(Get-ChildItem -LiteralPath $item.FullName -File | Where-Object { $_.Extension -in $extensoes } | Sort-Object Name) }
  else { $nome = $item.BaseName; $arquivos = @($item | Where-Object { $_.Extension -in $extensoes }) }
  if (-not $arquivos.Count) { continue }
  $id = ($nome -replace '[^\w-]+', '-').Trim('-')
  if (-not $id -or $entradas.Contains($id)) { Parar "Há dois relatórios com o mesmo nome na pasta entrada: $nome. Mude o nome de um deles." }
  $entradas[$id] = [pscustomobject]@{ Id = $id; Nome = $nome; Arquivos = $arquivos }
}
if (-not $entradas.Count) { Parar 'A pasta entrada está vazia. Copie para ela o PBIX do relatório e rode de novo.' }
$pedidos = @($Relatorio | ForEach-Object { $_ -split ',' } | ForEach-Object { ($_.Trim() -replace '[^\w-]+', '-').Trim('-') } | Where-Object { $_ })
foreach ($id in $pedidos) { if (-not $entradas.Contains($id)) { Parar "Não achei $id na pasta entrada. Ela tem: $(@($entradas.Keys) -join ', ')." } }
if (-not $pedidos.Count) { $pedidos = @($entradas.Keys) }

# ---------- login ----------
if (-not (Get-Module -ListAvailable MicrosoftPowerBIMgmt.Profile)) {
  Write-Host 'Falta o módulo oficial da Microsoft para o Power BI. Ele será instalado só para o seu usuário; o Windows pode pedir confirmação.'
  try { Install-Module MicrosoftPowerBIMgmt.Profile -Scope CurrentUser } catch { Parar "Não consegui instalar o módulo MicrosoftPowerBIMgmt.Profile. Peça à TI para instalá-lo. Detalhe: $($_.Exception.Message)" }
}
Import-Module MicrosoftPowerBIMgmt.Profile
Write-Host 'Entre com a sua conta de trabalho na janela da Microsoft.'
try { Connect-PowerBIServiceAccount | Out-Null } catch { Parar "O login não foi concluído. Detalhe: $($_.Exception.Message)" }
# O módulo renova o acesso sozinho quando ele vence; por isso é pedido de novo a cada uso.
function Get-Acesso { $a = Get-PowerBIAccessToken; return ([string]$a['Authorization']) -replace '^Bearer\s+', '' }

# ---------- chamadas ao Power BI ----------
if ([Net.WebRequest]::DefaultWebProxy) { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials }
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
$acessoFabric = ''
function Get-AcessoFabric {
  # Só quando o login do Power BI não tem o escopo do Fabric, e só se a empresa já tiver o módulo oficial Az.Accounts.
  if (-not (Get-Module -ListAvailable Az.Accounts)) { return '' }
  Import-Module Az.Accounts
  Write-Host '  O Fabric pediu outro login da Microsoft. Entre com a mesma conta.'
  Connect-AzAccount | Out-Null
  $t = (Get-AzAccessToken -ResourceUrl 'https://api.fabric.microsoft.com').Token
  if ($t -is [securestring]) { $t = (New-Object System.Net.NetworkCredential '', $t).Password }
  return [string]$t
}
function New-Recusa([int]$codigo, [string]$texto) { return (@{ recusa = @{ codigo = $codigo; texto = $texto } } | ConvertTo-Json -Compress) }

function Get-Modelo($area, $modelo, $formato) {
  if ("$area" -notmatch '^[0-9a-fA-F-]{36}$' -or "$modelo" -notmatch '^[0-9a-fA-F-]{36}$' -or $formato -notin 'TMSL', 'TMDL') { return '{"erro":"Área ou modelo inválido."}' }
  $pedido = "$ApiFabric/v1/workspaces/$area/semanticModels/$modelo/getDefinition?format=$formato"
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

# Descobre a área e o modelo publicado: pelo endereço escrito em config.json ou pelo que o próprio PBIX diz.
function Find-Modelo($id, [string]$modelo, [string]$nomeArea) {
  $codigo = '[0-9a-fA-F-]{36}'
  $endereco = if ($opcoes.relatorios) { [string]$opcoes.relatorios.$id } else { '' }
  if ($endereco) {
    if ($endereco -notmatch "^https://app\.powerbi\.com/groups/($codigo)/reports/($codigo)") { return @{ falta = 'O endereço do relatório em config.json não foi reconhecido. Copie do navegador, com o relatório aberto na área de trabalho, no formato https://app.powerbi.com/groups/.../reports/... A área pessoal (groups/me) não serve.' } }
    $area = $Matches[1]; $relatorio = $Matches[2]
    $r = Invoke-Servico 'GET' "$Api/v1.0/myorg/groups/$area/reports/$relatorio" ''
    if ($r.Codigo -ne 200) { return @{ falta = "O Power BI não encontrou o relatório do endereço em config.json ($($r.Codigo)), ou a sua conta não pode vê-lo." } }
    $j = $r.Texto | ConvertFrom-Json
    # O modelo pode estar em outra área.
    if ($j.datasetWorkspaceId) { $area = [string]$j.datasetWorkspaceId }
    return @{ area = $area; modelo = [string]$j.datasetId }
  }
  $ajuda = "Escreva o endereço do relatório em config.json, assim: `"relatorios`": { `"$id`": `"https://app.powerbi.com/groups/.../reports/...`" }"
  if ($modelo -notmatch "^$codigo$" -or -not $nomeArea) { return @{ falta = "O arquivo não diz em que área do Power BI o modelo está publicado. $ajuda" } }
  $filtro = [Uri]::EscapeDataString("name eq '$($nomeArea.Replace("'", "''"))'")
  $r = Invoke-Servico 'GET' "$Api/v1.0/myorg/groups?`$filter=$filtro" ''
  $areas = @(if ($r.Codigo -eq 200) { ($r.Texto | ConvertFrom-Json).value | Where-Object { $_.id } })
  if ($areas.Count -ne 1) { return @{ falta = "Não encontrei a área `"$nomeArea`" com a sua conta. $ajuda" } }
  return @{ area = [string]$areas[0].id; modelo = $modelo }
}

function Get-Entrada($id) {
  if (-not $entradas.Contains("$id")) { return '{"erro":"Relatório inválido."}' }
  $itens = $entradas["$id"].Arquivos
  if (($itens | Measure-Object Length -Sum).Sum -gt 300MB) { return '{"erro":"Os arquivos deste relatório passam de 300 MB. Use o PBIX sem os dados, um PBIT ou o projeto PBIP em .zip."}' }
  $partes = @($itens | ForEach-Object { '{"nome":' + (ConvertTo-Json $_.Name -Compress) + ',"conteudo":"' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($_.FullName)) + '"}' })
  return '{"arquivos":[' + ($partes -join ',') + ']}'
}

# ---------- Databricks ----------
$acessoDbx = ''; $falhaDbx = ''; $venceDbx = [DateTime]::MinValue
# Login oficial da pessoa no navegador (OAuth U2M com PKCE), como documentado pelo Databricks. Nada é gravado e não há senha no script.
function Get-AcessoDatabricks {
  if ($script:acessoDbx -and [DateTime]::UtcNow -lt $script:venceDbx) { return $script:acessoDbx }
  # Um login recusado não é tentado de novo a cada consulta.
  if ($script:falhaDbx) { throw $script:falhaDbx }
  try { return Connect-Databricks } catch { $script:falhaDbx = $_.Exception.Message; throw }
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
    $entrar = "$($dbx.endereco)/oidc/v1/authorize?client_id=databricks-cli&redirect_uri=$([Uri]::EscapeDataString($volta))&response_type=code&state=$estado&code_challenge=$desafio&code_challenge_method=S256&scope=all-apis"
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
  $campos = "client_id=databricks-cli&grant_type=authorization_code&scope=all-apis&redirect_uri=$([Uri]::EscapeDataString($volta))&code_verifier=$verificador&code=$([Uri]::EscapeDataString($codigo))"
  $r = $http.PostAsync("$($dbx.endereco)/oidc/v1/token", (New-Object System.Net.Http.StringContent $campos, $utf8, 'application/x-www-form-urlencoded')).GetAwaiter().GetResult()
  $texto = $r.Content.ReadAsStringAsync().GetAwaiter().GetResult()
  if (-not $r.IsSuccessStatusCode) { throw "O Databricks não liberou o acesso ($([int]$r.StatusCode)). Peça ao administrador para permitir o login do aplicativo oficial databricks-cli." }
  $j = $texto | ConvertFrom-Json
  $script:acessoDbx = [string]$j.access_token
  $script:venceDbx = [DateTime]::UtcNow.AddSeconds([Math]::Max(60, [int]$j.expires_in - 300))
  return $script:acessoDbx
}
function Invoke-Databricks([string]$metodo, [string]$caminho, [string]$corpo = '') {
  if (-not $dbx.endereco) { return [pscustomobject]@{ Codigo = 400; Texto = '{"erro":"Falta o endereço do Databricks em config.json."}' } }
  return Invoke-Servico $metodo "$($dbx.endereco)/api/2.0/$caminho" $corpo (Get-AcessoDatabricks)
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
function Send-Criacao([string]$sql) {
  if ($dbx.criarVisoes -ne $true) { return [pscustomobject]@{ Codigo = 400; Texto = '{"erro":"A criação de visões está desligada em config.json."}' } }
  $alvo = [regex]::Escape("``$($dbx.catalogo)``.``$($dbx.esquema)``.``")
  # Só visões novas, só no esquema indicado e sem trocar nenhuma que já exista.
  if (-not $dbx.catalogo -or -not $dbx.esquema -or $sql -cnotmatch "^CREATE VIEW $alvo(base|metricas)_\w+``\s") { return [pscustomobject]@{ Codigo = 400; Texto = '{"erro":"Só é permitido criar as visões do kit no esquema indicado em config.json."}' } }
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

# ---------- servidor local do painel ----------
$execucao = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
$resultados = Join-Path $raiz "resultados/$execucao"
New-Item -ItemType Directory -Force $resultados | Out-Null
function Get-Destino([string]$nome) {
  if ($nome -notmatch '^[\w-]+(/[\w-]+)?\.(png|json|html|csv|sql|md)$') { throw "Nome de arquivo inválido: $nome" }
  $destino = Join-Path $resultados $nome
  New-Item -ItemType Directory -Force (Split-Path $destino) | Out-Null
  return $destino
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

function Send-Resposta($c, [int]$codigo, [string]$tipo, [byte[]]$bytes) {
  $c.Response.Headers['Content-Security-Policy'] = $regras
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
Write-Host "Painel aberto. Deixe esta janela e a do painel abertas até terminar."
Write-Host "Resultados em $resultados"

$fim = $false; $sinal = [DateTime]::UtcNow
try {
  $espera = $servidor.BeginGetContext($null, $null)
  while (-not $fim) {
    if (-not $espera.AsyncWaitHandle.WaitOne(2000)) {
      # O painel dá sinal a cada poucos segundos; sem ele, a janela foi fechada.
      if (([DateTime]::UtcNow - $sinal).TotalSeconds -gt 180) { Write-Host 'O painel foi fechado antes do fim.'; break }
      continue
    }
    $c = $servidor.EndGetContext($espera)
    $espera = $servidor.BeginGetContext($null, $null)
    $sinal = [DateTime]::UtcNow
    try {
      $caminho = [Web.HttpUtility]::UrlDecode($c.Request.Url.AbsolutePath).Substring($segredo.Length + 2)
      $p = $null
      if ($c.Request.HttpMethod -eq 'POST') {
        $leitor = New-Object IO.StreamReader $c.Request.InputStream, $utf8
        $corpo = $leitor.ReadToEnd()
        if ($caminho -ne 'api/salvar') { $p = $corpo | ConvertFrom-Json }
      }
      switch -Regex ($caminho) {
        '^api/sinal$' { Send-Json $c '{}'; break }
        '^api/config$' {
          $lista = @($pedidos | ForEach-Object { '{"id":' + (ConvertTo-Json $_ -Compress) + ',"nome":' + (ConvertTo-Json $entradas[$_].Nome -Compress) + '}' })
          Send-Json $c ('{"config":' + $config + ',"relatorios":[' + ($lista -join ',') + ']}'); break
        }
        '^api/localizar$' { Send-Json $c (Find-Modelo $p.id $p.modelo $p.area | ConvertTo-Json -Compress); break }
        '^api/modelo$' { Send-Json $c (Get-Modelo $p.area $p.modelo $p.formato); break }
        '^api/entrada$' { Send-Json $c (Get-Entrada $p.id); break }
        '^api/atualizacao$' { $r = Invoke-Servico 'GET' "$Api/v1.0/myorg/groups/$($p.area)/datasets/$($p.modelo)/refreshes?`$top=1" ''; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/databricks/consulta$' {
          if (-not (Test-Leitura $p.sql)) { Send-Json $c '{"erro":"Só consultas de leitura são aceitas."}' 400; break }
          $r = Send-Sql $p.sql; Send-Json $c $r.Texto $r.Codigo; break
        }
        '^api/databricks/criar$' { $r = Send-Criacao $p.sql; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/databricks/estado$' { $r = Invoke-Databricks 'GET' "sql/statements/$(Get-Codigo $p.id)"; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/databricks/parte$' { $r = Invoke-Databricks 'GET' "sql/statements/$(Get-Codigo $p.id)/result/chunks/$([int]$p.parte)"; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/genie/perguntar$' { $r = Invoke-Databricks 'POST' "genie/spaces/$(Get-Codigo $p.espaco)/start-conversation" (@{ content = [string]$p.pergunta } | ConvertTo-Json); Send-Json $c $r.Texto $r.Codigo; break }
        '^api/genie/(mensagem|resultado)$' {
          $caminhoGenie = "genie/spaces/$(Get-Codigo $p.espaco)/conversations/$(Get-Codigo $p.conversa)/messages/$(Get-Codigo $p.mensagem)"
          if ($caminho -eq 'api/genie/resultado') { $caminhoGenie += "/attachments/$(Get-Codigo $p.anexo)/query-result" }
          $r = Invoke-Databricks 'GET' $caminhoGenie; Send-Json $c $r.Texto $r.Codigo; break
        }
        '^api/genie/criar$' {
          if ($dbx.criarGenie -ne $true) { Send-Json $c '{"erro":"A criação da Genie está desligada em config.json."}' 400; break }
          $r = Invoke-Databricks 'POST' 'genie/spaces' (@{ title = [string]$p.title; description = [string]$p.description; warehouse_id = "$($dbx.warehouse)"; serialized_space = [string]$p.serialized_space } | ConvertTo-Json); Send-Json $c $r.Texto $r.Codigo; break
        }
        '^api/consulta$' { $r = Invoke-Consulta $p.area $p.modelo $p.dax; Send-Json $c $r.Texto $r.Codigo; break }
        '^api/salvar$' { [IO.File]::WriteAllText((Get-Destino $c.Request.QueryString['arquivo']), $corpo, $utf8); Send-Json $c '{"ok":true}'; break }
        '^api/passo$' { Write-Host "  $($p.texto)"; Send-Json $c '{}'; break }
        '^api/fim$' { Send-Json $c '{}'; $fim = $true; break }
        '^painel/[\w. -]+\.(html|js|json)$' {
          if (-not $conferidos[$caminho]) { Send-Json $c '{"erro":"Arquivo fora da lista do kit."}' 404; break }
          $f = Join-Path $raiz $caminho; Send-Resposta $c 200 $tipos[[IO.Path]::GetExtension($f)] ([IO.File]::ReadAllBytes($f)); break }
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
  if ($processo -and -not $processo.HasExited) { Start-Sleep -Seconds 1; Stop-Process -Id $processo.Id -ErrorAction SilentlyContinue }
  # O perfil é temporário e só existe para esta execução.
  Start-Sleep -Seconds 1
  Remove-Item -LiteralPath $perfil -Recurse -Force -ErrorAction SilentlyContinue
}
$relatorioFinal = Join-Path $resultados 'relatorio.html'
if (Test-Path -LiteralPath $relatorioFinal) { Write-Host "Pronto: $relatorioFinal" -ForegroundColor Green; if ($env:OS -eq 'Windows_NT') { Invoke-Item -LiteralPath $relatorioFinal } }
