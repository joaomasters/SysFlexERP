# Instala o SysFlex Agente TEF neste computador de caixa.
# Rode como administrador, na pasta descompactada do pacote:
#   powershell -ExecutionPolicy Bypass -File .\instalar.ps1
$ErrorActionPreference = "Stop"

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw "Abra o PowerShell como administrador e rode de novo."
}

$programa = Join-Path $env:ProgramFiles "SysFlexTEF"
$dados = Join-Path $env:ProgramData "SysFlexTEF"
$kit = Join-Path $dados "clisitef"

# Fecha o agente aberto, se houver, para atualizar os arquivos
Get-Process SysFlexTEF -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1

New-Item -ItemType Directory -Force $programa, $dados, $kit | Out-Null
Copy-Item -Recurse -Force (Join-Path $PSScriptRoot "SysFlexTEF\*") $programa
$exe = Join-Path $programa "SysFlexTEF.exe"

# Abre junto com o Windows (para qualquer usuário), com a pasta do kit CliSiTef como pasta de trabalho
$atalho = Join-Path $env:ProgramData "Microsoft\Windows\Start Menu\Programs\StartUp\SysFlex Agente TEF.lnk"
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($atalho)
$lnk.TargetPath = $exe
$lnk.WorkingDirectory = $kit
$lnk.Description = "SysFlex Agente TEF"
$lnk.WindowStyle = 7
$lnk.Save()

Start-Process -FilePath $exe -WorkingDirectory $kit -WindowStyle Hidden
Start-Sleep -Seconds 4
try {
    $s = Invoke-RestMethod "http://127.0.0.1:17580/status" -TimeoutSec 5
    Write-Host "Agente TEF rodando: modo $($s.modo), versao $($s.versao)." -ForegroundColor Green
} catch {
    Write-Host "O agente nao respondeu. Veja o log em $dados\logs" -ForegroundColor Yellow
}
Write-Host ""
Write-Host "Configuracao: $dados\agente-tef.properties"
Write-Host "Kit CliSiTef:  copie a DLL e o CliSiTef.ini para $kit"
Write-Host "Depois de mudar a configuracao, reinicie o computador (ou rode este instalador de novo)."
