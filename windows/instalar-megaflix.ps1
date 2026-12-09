$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "Instalador da integracao MegaFlix - FLAVIO TV" -ForegroundColor Cyan
Write-Host ""

$defaultFolder = Join-Path $env:LOCALAPPDATA "Programs\megaflixapp"
$megaExe = Join-Path $defaultFolder "MegaFlix.exe"

if (-not (Test-Path -LiteralPath $megaExe)) {
    Add-Type -AssemblyName System.Windows.Forms
    $picker = New-Object System.Windows.Forms.FolderBrowserDialog
    $picker.Description = "Selecione a pasta onde esta instalado o MegaFlix.exe"
    $picker.ShowNewFolderButton = $false
    if (Test-Path -LiteralPath $defaultFolder) { $picker.SelectedPath = $defaultFolder }
    if ($picker.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
        Write-Host "Instalacao cancelada." -ForegroundColor Yellow
        exit 1
    }
    $defaultFolder = $picker.SelectedPath
    $megaExe = Join-Path $defaultFolder "MegaFlix.exe"
}

if (-not (Test-Path -LiteralPath $megaExe)) {
    [System.Windows.Forms.MessageBox]::Show("Nao encontrei MegaFlix.exe na pasta selecionada. Instale o MegaFlix e execute este instalador novamente.", "FLAVIO TV") | Out-Null
    exit 1
}

$launcher = @'
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$megaExe = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "MegaFlix.exe"
if (-not (Test-Path -LiteralPath $megaExe)) {
    [System.Windows.Forms.MessageBox]::Show("MegaFlix.exe nao encontrado: $megaExe", "FLAVIO TV") | Out-Null
    exit 1
}

$process = Start-Process -FilePath $megaExe -PassThru

$form = New-Object System.Windows.Forms.Form
$form.Text = "FLAVIO TV"
$form.Size = New-Object System.Drawing.Size(470, 85)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "None"
$form.TopMost = $true
$form.ShowInTaskbar = $false
$form.BackColor = [System.Drawing.Color]::FromArgb(22,31,48)

$label = New-Object System.Windows.Forms.Label
$label.Dock = "Fill"
$label.TextAlign = "MiddleCenter"
$label.ForeColor = [System.Drawing.Color]::White
$label.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)
$label.Text = "Para fechar o MegaFlix, pressione ALT + F4"
$form.Controls.Add($label)

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 10000
$timer.Add_Tick({
    $timer.Stop()
    $form.Close()
})
$timer.Start()
[void]$form.ShowDialog()

try { Wait-Process -Id $process.Id -ErrorAction SilentlyContinue } catch {}
'@

$vbs = @'
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = fso.BuildPath(scriptDir, "launch-megaflix.ps1")
powershell = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe")
command = """" & powershell & """ -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File """ & psScript & """"
shell.Run command, 0, False
'@

$psPath = Join-Path $defaultFolder "launch-megaflix.ps1"
$vbsPath = Join-Path $defaultFolder "launch-megaflix-hidden.vbs"
Set-Content -LiteralPath $psPath -Value $launcher -Encoding UTF8
Set-Content -LiteralPath $vbsPath -Value $vbs -Encoding ASCII
Unblock-File -LiteralPath $psPath -ErrorAction SilentlyContinue

$protocolKey = "HKCU:\Software\Classes\megaflix-local"
$shellKey = Join-Path $protocolKey "shell"
$openKey = Join-Path $shellKey "open"
$commandKey = Join-Path $openKey "command"

New-Item -Path $commandKey -Force | Out-Null
Set-Item -Path $protocolKey -Value "URL:Protocolo local do MegaFlix"
New-ItemProperty -Path $protocolKey -Name "URL Protocol" -Value "" -PropertyType String -Force | Out-Null

$wscript = Join-Path $env:SystemRoot "System32\wscript.exe"
$command = '"' + $wscript + '" //B //NoLogo "' + $vbsPath + '" "%1"'
Set-Item -Path $commandKey -Value $command

Write-Host ""
Write-Host "Instalacao concluida!" -ForegroundColor Green
Write-Host "MegaFlix: $megaExe"
Write-Host "Inicializador: $vbsPath"
Write-Host "Protocolo megaflix-local registrado para este usuario."
Write-Host ""
Write-Host "Agora abra o FLAVIO TV e clique em 'Abrir MegaFlix instalado'."
Write-Host ""
Read-Host "Pressione Enter para fechar"
