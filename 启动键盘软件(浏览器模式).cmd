@echo off
rem 启动键盘软件（浏览器模式）：用普通浏览器标签页打开界面
rem 关闭最后一个标签页后，后台服务同样会自动退出（可在设置里关闭该行为）
setlocal
cd /d "%~dp0"
set "PY=%~dp0runtime\python\pythonw.exe"
if not exist "%PY%" set "PY=pythonw.exe"
start "" "%PY%" "%~dp0app\main.py" --open --browser
endlocal
