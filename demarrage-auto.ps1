# ==========================================================
# demarrage-auto.ps1 - lance Mon Campus avec Windows
# ----------------------------------------------------------
# Activer  :  powershell -ExecutionPolicy Bypass -File .\demarrage-auto.ps1
# Retirer  :  powershell -ExecutionPolicy Bypass -File .\demarrage-auto.ps1 -Retirer
# Cree (ou supprime) un raccourci dans le dossier Demarrage de
# Windows qui lance lancer.ps1 en arriere-plan, sans fenetre.
# ==========================================================
param([switch]$Retirer)

$startup = [Environment]::GetFolderPath('Startup')
$lnk = Join-Path $startup 'Mon Campus (serveur local).lnk'

if ($Retirer) {
  if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host 'Demarrage automatique retire.' }
  else { Write-Host 'Le demarrage automatique n etait pas active.' }
  return
}

$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
# wscript + lancer-cache.vbs : aucune fenetre, meme avec Windows Terminal
$s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$s.Arguments = '"' + (Join-Path $PSScriptRoot 'lancer-cache.vbs') + '"'
$s.WorkingDirectory = $PSScriptRoot
$s.Description = 'Serveur local de Mon Campus (http://localhost:8080)'
$s.Save()
Write-Host "Demarrage automatique active : $lnk"
