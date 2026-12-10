@echo off
title Cam Nang Cong Dan So - Sach Dien Tu 3D (45 Trang)
cd /d "%~dp0"
echo ====================================================
echo  DANG MO SACH DIEN TU 3D - CAM NANG CONG DAN SO...
echo ====================================================
where node >nul 2>nul
if %ERRORLEVEL% equ 0 (
    echo Khoi chay may chu cuc bo voi Node.js...
    node server.js
) else (
    echo Mo truc tiep tren trinh duyet...
    start "" "%~dp0index.html"
)
pause
