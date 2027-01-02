@echo off
setlocal
title Abrir o Copilot no projeto
set "PASTA=%~dp0"
if "%PASTA:~0,2%"=="\\" goto rede
cd /d "%~dp0"
if not exist "%~dp0AGENTS.md" goto incompleto
rem Resolve o erro "PowerShell 6+ (pwsh) is not available" e abre o Copilot CLI nesta pasta.
rem Ate a versao 1.0.44, o Copilot so roda comandos pelo pwsh (PowerShell 7). Da 1.0.45 em diante, sem o pwsh, ele usa o powershell.exe que ja vem no Windows. O pwsh da Microsoft Store so e reconhecido direito da 1.0.55 em diante.
rem So instala ou atualiza algo depois de um S na tela. Nao pede administrador por conta propria, nao muda regra de scripts e so ajusta o PATH desta janela.
set "ATUALIZOU="
set "INSTALOU="

set "PSWIN=%SystemRoot%\System32\WindowsPowerShell\v1.0"
set "ACHADO="
for %%X in (powershell.exe) do set "ACHADO=%%~$PATH:X"
if not defined ACHADO if exist "%PSWIN%\powershell.exe" set "PATH=%PATH%;%PSWIN%"

:verificar
set "COP="
for %%X in (copilot.cmd) do set "COP=%%~$PATH:X"
for %%X in (copilot.exe) do if not "%%~$PATH:X"=="" set "COP=%%~$PATH:X"
if not defined COP goto semcopilot

rem Procura o pwsh: no PATH, na pasta padrao e na Microsoft Store.
set "PWSH="
set "LOJA="
set "MINIMA=45"
for %%X in (pwsh.exe) do set "PWSH=%%~$PATH:X"
if defined PWSH goto testarpwsh
if not exist "%ProgramFiles%\PowerShell\7\pwsh.exe" goto pwshloja
set "PWSH=%ProgramFiles%\PowerShell\7\pwsh.exe"
set "PATH=%PATH%;%ProgramFiles%\PowerShell\7"
goto testarpwsh
:pwshloja
if exist "%LOCALAPPDATA%\Microsoft\WindowsApps\pwsh.exe" set "PWSH=%LOCALAPPDATA%\Microsoft\WindowsApps\pwsh.exe"
if not defined PWSH goto versao
:testarpwsh
"%PWSH%" -NoProfile -Command "exit 0" <nul >nul 2>&1
if errorlevel 1 goto versao
if /i "%PWSH:\WindowsApps\=%"=="%PWSH%" goto abrir
set "MINIMA=55"

:versao
set "VERSAO="
set "SAIDA=%TEMP%\copilot-versao-%RANDOM%%RANDOM%.txt"
call "%COP%" --version <nul >"%SAIDA%" 2>nul
for /f "usebackq tokens=1-6" %%A in ("%SAIDA%") do call :lerversao "%%A" "%%B" "%%C" "%%D" "%%E" "%%F"
del "%SAIDA%" >nul 2>&1
if not defined VERSAO goto corrigir
for /f "tokens=1-3 delims=." %%A in ("%VERSAO%") do (
  if %%A GTR 1 goto abrir
  if %%A EQU 1 if %%B GTR 0 goto abrir
  if %%A EQU 1 if %%C GEQ %MINIMA% goto abrir
)

:corrigir
echo.
if defined VERSAO echo O Copilot instalado e a versao %VERSAO%. Sem um PowerShell 7 que ele reconheca, ele precisa da 1.0.%MINIMA% ou mais nova.
if not defined VERSAO echo Nao consegui ler a versao do Copilot, e nao achei um PowerShell 7 que ele reconheca.
if defined ATUALIZOU goto oferecerpwsh
set "ATUALIZOU=1"
call :perguntar "Atualizar o Copilot agora? Nao precisa do PowerShell 7."
if errorlevel 1 goto oferecerpwsh
for %%P in ("%COP%") do if exist "%%~dpPnode_modules\@github\copilot\" goto pelonpm
if /i not "%COP:\WinGet\=%"=="%COP%" goto pelowinget
call "%COP%" update
goto verificar
:pelonpm
call npm install -g @github/copilot@latest
goto verificar
:pelowinget
call winget upgrade --id GitHub.Copilot --exact --source winget
goto verificar

:oferecerpwsh
if defined INSTALOU goto naodeu
set "INSTALOU=1"
set "WINGET="
for %%X in (winget.exe winget.cmd) do if not "%%~$PATH:X"=="" set "WINGET=1"
if exist "%LOCALAPPDATA%\Microsoft\WindowsApps\winget.exe" set "WINGET=1"
if not defined WINGET goto naodeu
call :perguntar "Instalar o PowerShell 7 da Microsoft? Ele fica ao lado do atual. O Windows pode pedir administrador; se voce nao for, recuse."
if errorlevel 1 goto naodeu
call winget install --id Microsoft.PowerShell --exact --source winget
goto verificar

:abrir
echo Tudo certo. Abrindo o Copilot, sem permissao para git push.
echo Para comecar ou retomar, peca: Use a skill /conduzir-entrega
call "%COP%" --deny-tool="shell(git push)" %*
if errorlevel 1 goto saiucomerro
exit /b 0
:saiucomerro
echo.
echo O Copilot fechou com erro. A mensagem esta acima.
goto fim

:semcopilot
echo Nao achei o Copilot CLI neste computador. Nada foi instalado.
echo Se a empresa permite, instale por https://docs.github.com/copilot/how-tos/copilot-cli e abra este arquivo de novo.
goto kit
:naodeu
echo.
echo O Copilot ainda nao consegue rodar comandos aqui.
echo Se a empresa bloqueia instalacoes, peca a TI: "Atualizar o GitHub Copilot CLI para a 1.0.55 ou mais nova, ou instalar o PowerShell 7".
:kit
echo.
echo O kit converte o relatorio sem o Copilot e sem o PowerShell 7.
if not exist "%~dp0kit-databricks\INICIAR.cmd" goto fim
call :perguntar "Abrir o kit agora?"
if errorlevel 1 goto fim
call "%~dp0kit-databricks\INICIAR.cmd"
exit /b 1
:rede
echo O projeto esta em uma pasta de rede, e este arquivo nao roda de la. Nada foi executado.
echo Copie a pasta inteira para este computador e abra de novo.
goto fim
:incompleto
echo Este arquivo precisa ficar na pasta do projeto. Nada foi executado.
echo Se voce abriu de dentro do .zip, extraia o .zip inteiro e abra de novo.
:fim
pause
exit /b 1

:perguntar
set "RESPOSTA="
echo.
echo %~1
set /p "RESPOSTA=Digite S para sim, ou so Enter para nao: "
if /i "%RESPOSTA%"=="S" exit /b 0
if /i "%RESPOSTA%"=="SIM" exit /b 0
exit /b 1

rem Guarda a primeira palavra no formato 1.0.129. Palavra com letra nao conta.
:lerversao
if defined VERSAO exit /b 0
if "%~1"=="" exit /b 0
for /f "tokens=1-3 delims=.-" %%A in ("%~1") do call :sonumeros "%%A" "%%B" "%%C"
shift
goto lerversao
:sonumeros
if "%~3"=="" exit /b 0
set "LETRA="
for /f "delims=0123456789" %%Z in ("%~1%~2%~3") do set "LETRA=1"
if not defined LETRA set "VERSAO=%~1.%~2.%~3"
exit /b 0
