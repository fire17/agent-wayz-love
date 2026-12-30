@echo off
cd /d "%~dp0"
call bin\wayz.cmd demo
if errorlevel 1 pause
