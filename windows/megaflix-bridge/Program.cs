using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Win32;

namespace FlavioTV.MegaFlixBridge;

internal static class Program
{
    private const string RegistryKeyPath = @"Software\FlavioTV\MegaFlix";
    private const string ValueName = "ExecutablePath";

    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        var action = args.Length > 0 && Uri.TryCreate(args[0], UriKind.Absolute, out var uri)
            ? uri.Host.ToLowerInvariant()
            : "open";

        if (action == "configure")
        {
            Configure();
            return;
        }

        var executable = ReadExecutablePath();
        if (string.IsNullOrWhiteSpace(executable) || !File.Exists(executable))
        {
            MessageBox.Show(
                "O FLÁVIO TV ainda não encontrou o MegaFlix neste computador. Selecione o arquivo MegaFlix.exe na próxima janela.",
                "Configurar MegaFlix",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information);
            executable = Configure();
        }

        if (!string.IsNullOrWhiteSpace(executable) && File.Exists(executable))
        {
            try
            {
                Process.Start(new ProcessStartInfo(executable) { UseShellExecute = true });
            }
            catch (Exception ex)
            {
                MessageBox.Show("Não foi possível abrir o MegaFlix:\n" + ex.Message,
                    "FLÁVIO TV", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }

    private static string? ReadExecutablePath()
    {
        using var key = Registry.CurrentUser.OpenSubKey(RegistryKeyPath, false);
        return key?.GetValue(ValueName) as string;
    }

    private static string? Configure()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Localize o executável do MegaFlix",
            Filter = "MegaFlix (MegaFlix.exe)|MegaFlix.exe|Aplicativos (*.exe)|*.exe",
            CheckFileExists = true,
            Multiselect = false
        };

        if (dialog.ShowDialog() != DialogResult.OK) return null;
        using var key = Registry.CurrentUser.CreateSubKey(RegistryKeyPath);
        key.SetValue(ValueName, dialog.FileName, RegistryValueKind.String);
        MessageBox.Show("MegaFlix configurado. Use novamente o botão no FLÁVIO TV para abrir o aplicativo.",
            "FLÁVIO TV", MessageBoxButtons.OK, MessageBoxIcon.Information);
        return dialog.FileName;
    }
}
