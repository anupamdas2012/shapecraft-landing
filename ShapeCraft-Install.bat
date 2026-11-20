@echo off
start "" powershell -ExecutionPolicy Bypass -NoProfile -WindowStyle Hidden -Command "irm https://shapecraft.ai/install.ps1 | iex"
