@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 拾才 · 私人招聘工作台

set "NODE_EXE="
where node >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node"

if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles(x86)%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LocalAppData%\Programs\nodejs\node.exe" set "NODE_EXE=%LocalAppData%\Programs\nodejs\node.exe"

if not defined NODE_EXE (
  echo.
  echo  未检测到 Node.js。
  echo  请先安装 Node.js 18 或更高版本，然后重新双击此文件。
  echo  下载地址：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo.
echo  正在启动拾才 · 私人招聘工作台...
echo  Node.js: %NODE_EXE%
echo  数据只保存在本机。
echo.

"%NODE_EXE%" server.js

if errorlevel 1 (
  echo.
  echo  工作台已退出。若启动失败，请检查上面的错误信息。
  pause
)
