# firebase-tools con una cartella di configurazione alternativa (quella standard è bloccata dai permessi).
# Uso: .\scripts\firebase-alt.ps1 login   oppure   .\scripts\firebase-alt.ps1 deploy (via firebase:publish, che passa la configurazione web alla build)
param([string]$Action = 'login')
$env:XDG_CONFIG_HOME = Join-Path $env:USERPROFILE '.config-firebase'
if ($Action -eq 'deploy') { npm.cmd run firebase:publish } else { npx.cmd --yes firebase-tools@15.34 $Action }
