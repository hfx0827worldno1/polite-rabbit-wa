# Build a single windowed exe. Run this on Windows.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $MyInvocation.MyCommand.Path)

python -m pip install -r requirements.txt pyinstaller
python -m PyInstaller --noconfirm --clean --onefile --windowed --name PoliteRabbit-Win `
  --icon assets/polite_rabbit.ico `
  --add-data "assets;assets" `
  --hidden-import pystray `
  --hidden-import pystray._win32 `
  --hidden-import pynput.keyboard._win32 `
  --hidden-import pynput.mouse._win32 `
  --hidden-import PIL `
  --hidden-import pyperclip `
  --hidden-import edge_tts `
  --hidden-import aiohttp `
  --collect-all edge_tts `
  main.py

Write-Host "EXE=$(Join-Path (Get-Location) 'dist\PoliteRabbit-Win.exe')"
