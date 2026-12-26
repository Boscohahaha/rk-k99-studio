@echo off
setlocal
curl.exe -s -X POST "http://127.0.0.1:52799/api/quit" -H "Content-Type: application/json" -d "{}" >nul 2>nul
endlocal
