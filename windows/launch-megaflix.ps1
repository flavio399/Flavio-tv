$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$megaExe = Join-Path $env:LOCALAPPDATA "Programs\megaflixapp\MegaFlix.exe"
if (-not (Test-Path -LiteralPath $megaExe)) {
  [System.Windows.Forms.MessageBox]::Show("MegaFlix não encontrado: $megaExe", "FLÁVIO TV") | Out-Null
  exit 1
}
if (-not ("FlavioMegaToast" -as [type])) {
Add-Type -TypeDefinition @"
using System;
using System.Drawing;
using System.Windows.Forms;
public class FlavioMegaToast : Form {
  public FlavioMegaToast() {
    FormBorderStyle = FormBorderStyle.None;
    StartPosition = FormStartPosition.Manual;
    TopMost = true; ShowInTaskbar = false;
    BackColor = Color.FromArgb(22,31,48); ForeColor = Color.White;
    Size = new Size(460,76); Opacity = 0.96;
    Label label = new Label();
    label.Dock = DockStyle.Fill; label.TextAlign = ContentAlignment.MiddleCenter;
    label.Font = new Font("Segoe UI",15,FontStyle.Bold);
    label.ForeColor = Color.White;
    label.Text = "Para fechar o MegaFlix, pressione ALT + F4";
    Controls.Add(label);
  }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams {
    get {
      CreateParams cp = base.CreateParams;
      cp.ExStyle |= 0x08000000 | 0x00000020 | 0x00000080;
      return cp;
    }
  }
  public void ShowToast() {
    Rectangle area = Screen.PrimaryScreen.WorkingArea;
    Location = new Point(area.Left + (area.Width-Width)/2, area.Top+24);
    Show();
    Timer timer = new Timer(); timer.Interval = 10000;
    timer.Tick += (s,e) => { timer.Stop(); Close(); };
    timer.Start(); Application.Run(this);
  }
}
"@
}
$process = Start-Process -FilePath $megaExe -PassThru
try { [FlavioMegaToast]::new().ShowToast() } catch {}
try { Wait-Process -Id $process.Id -ErrorAction SilentlyContinue } catch {}
