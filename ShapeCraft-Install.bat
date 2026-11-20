@echo off
title ShapeCraft Installer
echo Installing ShapeCraft...
powershell -ExecutionPolicy Bypass -NoProfile -Command "irm https://shapecraft.ai/install.ps1 | iex"
echo.
pause
