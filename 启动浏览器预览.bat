@echo off
chcp 65001 >nul
title 六十甲子易经灵签 - 本地浏览器预览
cd /d "%~dp0"
echo 正在启动本地预览服务，请稍候...
start "" http://127.0.0.1:4173/
python -m http.server 4173 --bind 127.0.0.1 --directory dist
pause
