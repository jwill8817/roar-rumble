@echo off
title Roar Rumble - keep this window open while you play
cd /d "%~dp0"
rem Prefer the Python that Windows Firewall already lets other devices reach.
set "PY=%LOCALAPPDATA%\Python\pythoncore-3.14-64\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" server.py %*
pause
