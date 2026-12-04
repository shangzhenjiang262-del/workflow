@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1

set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

set "ENTRY=%~dp0dist\http.js"
if not exist "%ENTRY%" (
  echo [pm-workflow-mcp] 未找到 dist\http.js，请先执行: cd mcp-server ^&^& npm run build >&2
  exit /b 1
)

if not defined PM_MCP_PORT set "PM_MCP_PORT=3770"
if not defined PM_MCP_HOST set "PM_MCP_HOST=0.0.0.0"
if not defined PM_API_BASE set "PM_API_BASE=http://192.168.2.102:3765"

"%NODE_EXE%" "%ENTRY%"
