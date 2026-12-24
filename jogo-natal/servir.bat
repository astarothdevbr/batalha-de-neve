@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=%1
if "%PORT%"=="" set PORT=8080

set IP=127.0.0.1
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
  set "TMPIP=%%a"
)
if defined TMPIP (
  for /f "tokens=1" %%b in ("%TMPIP%") do set IP=%%b
)

echo ==================================================
echo   Jogo Natal - O Presente Perdido
echo ==================================================
echo.
echo   No celular (mesmo Wi-Fi), abra:
echo       http://%IP%:%PORT%
echo.
echo   Neste PC: http://localhost:%PORT%
echo.
echo   Deixe esta janela aberta enquanto jogam.
echo   Feche a janela para parar o servidor.
echo ==================================================
echo.
python -m http.server %PORT% --bind 0.0.0.0
echo.
echo Servidor encerrado.
pause
