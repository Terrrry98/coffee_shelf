@echo off
cd /d "%~dp0"
title Coffee Shelf
node server.js
if errorlevel 1 pause
