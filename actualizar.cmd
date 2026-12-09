@echo off
cd /d "%~dp0"
echo Actualizando Harecover desde GitHub...
git pull --ff-only origin main
if errorlevel 1 (
  echo.
  echo Si falla, prueba: git pull https://github.com/Miguepgv/harecover.git main
  pause
  exit /b 1
)
echo.
echo Listo. Si npm run dev ya esta abierto, espera 2s o pulsa F5.
pause
