@echo off
rem 启动键盘软件：本地服务 + Edge 独立窗口（无地址栏，像真软件）
rem 关闭该窗口后，后台服务会在几秒内自动退出（可在设置里关闭该行为）
setlocal
cd /d "%~dp0"
set "PY=%~dp0runtime\python\pythonw.exe"
if not exist "%PY%" set "PY=pythonw.exe"
start "" "%PY%" "%~dp0app\main.py" --open
endlocal
