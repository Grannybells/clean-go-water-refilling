@echo off
title Clean ^& Go print service
cd /d "%~dp0"
node server.js
pause
