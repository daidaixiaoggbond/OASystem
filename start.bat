@echo off
chcp 65001 >nul
title 项目管理系统

cd /d "%~dp0"

echo.
echo ========================================
echo   项目管理系统
echo ========================================
echo.

if not exist "node_modules" (
    echo 正在安装依赖...
    call npm install
    if %errorlevel% neq 0 (
        echo.
        echo ❌ 依赖安装失败！
        pause
        exit /b %errorlevel%
    )
) else (
    echo ✅ 依赖已安装
)

echo.
echo 🚀 正在启动服务器...
echo.
echo ========================================
echo  服务器启动后，浏览器会自动打开
echo ========================================
echo.
echo 默认账号:
echo - 超级管理员: admin / admin123
echo - 技术组组长: leader1 / leader123
echo - 技术组成员: member1 / member123
echo - 标书组成员: bid1 / bid123
echo - 标书组成员: bid2 / bid123
echo - 市场组组长: leader2 / leader123
echo - 市场组成员: member2 / member123
echo.
echo ========================================
echo.

REM 启动服务器并在后台运行
start "项目管理系统" cmd /c "node server.js"

REM 等待服务器启动
timeout /t 3 /nobreak >nul

REM 自动打开浏览器
echo 🌐 正在打开浏览器...
start http://localhost:3001

echo.
echo ✅ 系统已启动！
echo.
echo 按任意键关闭此窗口（服务器将继续运行）
pause >nul
