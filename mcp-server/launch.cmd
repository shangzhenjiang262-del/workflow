@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1

set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

set "ENTRY=%~dp0dist\index.js"
if not exist "%ENTRY%" (
  echo [pm-workflow-mcp] 未找到 dist\index.js，请先执行: cd mcp-server ^&^& npm run build >&2
  exit /b 1
)

"%NODE_EXE%" "%ENTRY%"
