# Met le site en ligne : envoie toutes les modifications sur GitHub.
# Le site de Maëlle (https://liam6251.github.io/Brig-Ma-lle/) se met à jour tout seul ~1 minute après.
# Lancer dans PowerShell depuis ce dossier :  .\publier.ps1  (ou .\publier.ps1 "ce que j'ai changé")
param([string]$message = "Mise à jour du site")
Set-Location $PSScriptRoot
git pull --no-edit
git add -A
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "Rien de nouveau à publier."; exit 0 }
git commit -m $message
git push origin main
if ($?) { Write-Host "Publié ! Le site en ligne sera à jour dans environ 1 minute." }
