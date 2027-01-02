@echo off
setlocal
set "PASTA=%~dp0"
set SAIDA=3
set "ESPERAR=pause"
rem Na execucao automatica ninguem aperta uma tecla no fim. Saida 3 quer dizer que falta algo da pessoa ou da TI.
if /i "%~1"=="-Automatico" set "ESPERAR="
if "%PASTA:~0,2%"=="\\" goto rede
cd /d "%~dp0"
if not exist "%~dp0homologar.ps1" goto incompleto
rem Aberto pelo PowerShell 7 ou pelo VS Code, este arquivo herda ajustes que impedem o Windows PowerShell de ler a regra. Aqui ele volta ao padrao do Windows.
set "PSModulePath="
set "PSExecutionPolicyPreference="
rem Descobre a regra da empresa para scripts. Nao altera nenhuma configuracao e nao passa por cima dela.
rem 0 = regra atual ja permite; 10 = Windows no padrao de fabrica; 20 = assinado e valido; 30 = exige assinatura; 40 = scripts desligados; 50 = arquivo baixado e ainda bloqueado pelo Windows; 60 = nao deu para ler a regra, e nada e executado.
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; try { $l=@{}; Get-ExecutionPolicy -List | ForEach-Object { $l[[string]$_.Scope]=[string]$_.ExecutionPolicy }; if(-not $l['MachinePolicy'] -or -not $l['LocalMachine']){ exit 60 }; $r='Undefined'; foreach($e in 'MachinePolicy','UserPolicy','CurrentUser','LocalMachine'){ if($l[$e] -and $l[$e] -ne 'Undefined'){ $r=$l[$e]; break } }; if($r -eq 'Restricted'){ exit 40 }; $ok=(Get-AuthenticodeSignature -LiteralPath '.\homologar.ps1').Status -eq 'Valid'; if($r -eq 'AllSigned'){ if($ok){ exit 20 }; exit 30 }; if(-not $ok -and $r -in 'RemoteSigned','Undefined' -and (Get-Item -LiteralPath '.\homologar.ps1' -Stream Zone.Identifier -ErrorAction SilentlyContinue)){ exit 50 }; if($r -eq 'Undefined'){ exit 10 }; exit 0 } catch { exit 60 }"
set REGRA=%errorlevel%
if %REGRA%==0 goto direto
if %REGRA%==20 goto direto
if %REGRA%==10 goto padrao
if %REGRA%==30 goto assinar
if %REGRA%==40 goto desligado
if %REGRA%==50 goto baixado
echo Nao consegui ler a regra de scripts deste computador. Nada foi executado. Envie PARA-A-TI.md para a TI.
goto fim
:direto
powershell.exe -NoProfile -File "%~dp0homologar.ps1" %*
set SAIDA=%errorlevel%
goto fim
:padrao
rem Nenhuma regra definida: permite scripts locais so nesta execucao.
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0homologar.ps1" %*
set SAIDA=%errorlevel%
goto fim
:rede
echo O kit esta em uma pasta de rede, e o Windows nao roda este arquivo de la. Nada foi executado.
echo Copie a pasta inteira para este computador, por exemplo para Documentos, e abra de novo.
goto fim
:incompleto
echo Falta o homologar.ps1 ao lado deste arquivo. Nada foi executado.
echo Se voce abriu de dentro do .zip, extraia o .zip inteiro para uma pasta deste computador e abra de novo.
goto fim
:assinar
echo Este computador so aceita scripts assinados, e o homologar.ps1 ainda nao tem assinatura valida.
echo Nada foi executado. Envie esta pasta para a TI: o arquivo PARA-A-TI.md explica o que revisar e como assinar.
goto fim
:desligado
echo A execucao de scripts esta desligada neste computador. Nada foi executado.
echo Envie esta pasta para a TI: o arquivo PARA-A-TI.md explica o que revisar e liberar.
goto fim
:baixado
echo O Windows marcou este script como baixado da internet e nao vai executa-lo assim. Nada foi executado.
echo Se a empresa permitir: botao direito no arquivo .zip, Propriedades, Desbloquear, OK, e extraia de novo.
echo Se a opcao nao aparecer ou voce tiver duvida, envie a pasta para a TI com o arquivo PARA-A-TI.md.
:fim
%ESPERAR%
exit /b %SAIDA%
