@echo off
chcp 65001 >nul
setlocal EnableExtensions

cd /d "%~dp0"
if "%~1"=="--open-only" goto :OPEN_BROWSER
title HE THONG QUAN LY CU TRU - CHE DO OFFLINE (CONG 4000)

echo ============================================================================
echo   CONG AN TINH THAI NGUYEN - CONG AN PHUONG QUYET THANG
echo   HE THONG QUAN LY CU TRU (CHAY OFFLINE 100%% - SQLITE CUC BO)
echo ============================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [LOI] May tinh chua cai dat Node.js. Vui long cai dat Node.js LTS truoc khi chay.
  pause
  exit /b 1
)

if not exist "server\node_modules" (
  echo [LOI] Chua co thu vien server\node_modules. Vui long chay "npm run install:all" khi co mang lan dau.
  pause
  exit /b 1
)

if not exist "client\dist\index.html" (
  echo [THONG BAO] Chua co ban build giao dien client\dist. Dang tu dong build...
  call npm.cmd --prefix client run build
  if errorlevel 1 (
    echo [LOI] Build giao dien that bai.
    pause
    exit /b 1
  )
)

set "NODE_ENV=production"
set "OFFLINE_MODE=true"
set "PORT=4000"
set "DB_CLIENT=sqlite"

echo Dia chi truy cap tren may nay:
echo   - http://localhost:4000
echo.
echo Dia chi truy cap cho cac may khac trong cung mang noi bo (LAN / Wi-Fi):
node -e "const os=require('os');const ips=[];for(const k of Object.keys(os.networkInterfaces()))for(const n of os.networkInterfaces()[k])if((n.family==='IPv4'||n.family===4)&&!n.internal)ips.push('http://'+n.address+':4000');if(ips.length){ips.forEach(u=>console.log('  - '+u));}else{console.log('  - (Khong phat hien IP mang LAN - chi dung tren may nay)');}"
echo.
echo Luu y: KHONG tat cua so nay trong khi dang su dung phan mem.
echo        Muon tat phan mem, chi can dong cua so nay hoac nhan Ctrl+C.
echo ============================================================================
echo.

netstat -ano | findstr /R /C:":4000 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo [THONG BAO] May chu da duoc bat san o cong 4000. Dang mo trinh duyet...
  call :OPEN_BROWSER
  pause
  exit /b 0
)

start "" /B cmd /c "ping -n 3 127.0.0.1 >nul & call "%~f0" --open-only"
node server\src\index.js
if errorlevel 1 (
  echo.
  echo [LOI] May chu dung dot ngot. Vui long kiem tra thong bao o tren.
  pause
)
exit /b 0

:OPEN_BROWSER
set "CHROME_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined CHROME_EXE (
  start "" "%CHROME_EXE%" "http://localhost:4000"
) else (
  start "" "http://localhost:4000"
)
exit /b 0
