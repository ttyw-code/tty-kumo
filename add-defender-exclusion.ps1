# 以管理员身份运行：把 tty-kumo 项目目录与 Electron 缓存目录
# 加入 Windows Defender 排除项。
#
# 背景：electron-builder 打包时会把 200MB+ 的 electron.exe 解压到
#   dist\win-unpacked.tmp
# Defender 的实时扫描会锁住刚写出的文件，导致最后的 rename 报：
#   EPERM: operation not permitted, rename '...\win-unpacked.tmp' -> '...\win-unpacked'
#
# 用法：在资源管理器里右键本文件 →「以管理员身份运行」。
# 本机当前账号不是管理员，所以没法由脚本自己提权。

$ErrorActionPreference = 'Stop'

$principal = New-Object Security.Principal.WindowsPrincipal(
  [Security.Principal.WindowsIdentity]::GetCurrent()
)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host '需要管理员权限：请右键本文件，选择「以管理员身份运行」。' -ForegroundColor Red
  Read-Host '按回车退出'
  exit 1
}

$targets = @(
  'D:\workspace\tty-kumo',
  "$env:LOCALAPPDATA\electron\Cache"
)

$current = @(Get-MpPreference | Select-Object -ExpandProperty ExclusionPath)

foreach ($target in $targets) {
  if ($current -contains $target) {
    Write-Host "已存在：$target" -ForegroundColor Gray
  } else {
    Add-MpPreference -ExclusionPath $target
    Write-Host "已加入：$target" -ForegroundColor Green
  }
}

Write-Host ''
Write-Host '当前 Defender 排除项：' -ForegroundColor Cyan
Get-MpPreference | Select-Object -ExpandProperty ExclusionPath | ForEach-Object {
  Write-Host "  $_"
}

Read-Host '按回车退出'
