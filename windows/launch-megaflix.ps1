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
