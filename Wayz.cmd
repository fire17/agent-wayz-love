@echo off
setlocal DisableDelayedExpansion
set "WAYZ_LAUNCHER=Wayz.cmd"
set "wayz_node=%~dp0.runtime\node\node.exe"
if exist "%~dp0.runtime\" goto bundled
for %%N in (node.exe) do set "wayz_node=%%~$PATH:N"
if defined wayz_node goto launch
echo Agent Wayz Love needs Node.js 22+ on PATH or the full Windows portable ZIP. 1>&2
exit /b 1
:bundled
if exist "%wayz_node%" goto launch
echo Bundled Node.js is missing. Extract the full Windows x64 ZIP to a new directory. 1>&2
exit /b 1
:launch
"%wayz_node%" "%~dp0wayz.cjs" %*
exit /b %errorlevel%
