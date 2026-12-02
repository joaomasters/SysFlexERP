# Gera o pacote do SysFlex Agente TEF para instalar nos caixas:
#   target\SysFlexTEF-<versao>.zip  (programa com Java embutido + instalar.ps1 + LEIA-ME.txt)
#
# Requisitos na máquina de quem empacota: JDK 17+ (com jpackage) e Maven.
#   .\empacotar.ps1 -Mvn C:\caminho\mvn.cmd -Jdk "C:\Program Files\Eclipse Adoptium\jdk-21..."
param(
    [string]$Mvn = "mvn",
    [string]$Jdk = $env:JAVA_HOME
)
# Programas externos (mvn, jpackage) escrevem no stderr sem ser erro: confere-se o código de saída
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

$versao = "1.0.0"
$env:JAVA_HOME = $Jdk
& $Mvn -q package
if ($LASTEXITCODE -ne 0) { throw "Falha no build/testes" }

$entrada = "target\entrada"
$saida = "target\pacote"
Remove-Item -Recurse -Force $entrada, $saida -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $entrada | Out-Null
Copy-Item "target\agente-tef.jar" $entrada

& (Join-Path $Jdk "bin\jpackage.exe") `
    --type app-image `
    --name SysFlexTEF `
    --app-version $versao `
    --vendor "JGP Tecnologia" `
    --description "SysFlex Agente TEF" `
    --input $entrada `
    --main-jar agente-tef.jar `
    --main-class com.sysflex.tef.Main `
    --add-modules "java.base,java.logging,java.net.http,java.sql,java.desktop,jdk.httpserver,jdk.charsets,jdk.localedata" `
    --java-options "-Dfile.encoding=UTF-8" `
    --dest $saida
if ($LASTEXITCODE -ne 0) { throw "Falha no jpackage" }

Copy-Item "instalar.ps1", "LEIA-ME.txt" $saida
$zip = "target\SysFlexTEF-$versao.zip"
Remove-Item $zip -ErrorAction SilentlyContinue
Compress-Archive -Path "$saida\*" -DestinationPath $zip -Force -ErrorAction Stop
Write-Host "Pacote pronto: $((Resolve-Path $zip).Path)"
