#!/usr/bin/env python3
from pathlib import Path
import json

p = Path("node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/BridgeWebChromeClient.java")
s = p.read_text(encoding="utf-8")
start = s.find("    private void showFilePicker(")
end = s.find("    private String[] getValidTypes", start)
if start < 0 or end < 0:
    raise SystemExit("Método showFilePicker não encontrado.")
method = """    private void showFilePicker(final ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);
        activityListener = activityResult -> {
            Uri[] result = null;
            Intent data = activityResult.getData();
            if (activityResult.getResultCode() == Activity.RESULT_OK && data != null) {
                result = WebChromeClient.FileChooserParams.parseResult(activityResult.getResultCode(), data);
            }
            filePathCallback.onReceiveValue(result);
        };
        try { activityLauncher.launch(intent); }
        catch (ActivityNotFoundException unavailable) {
            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
            fallback.addCategory(Intent.CATEGORY_OPENABLE);
            fallback.setType("*/*");
            try { activityLauncher.launch(fallback); }
            catch (ActivityNotFoundException noPicker) { filePathCallback.onReceiveValue(null); }
        }
    }

"""
p.write_text(s[:start] + method + s[end:], encoding="utf-8")

app_id = json.loads(Path("capacitor.config.json").read_text(encoding="utf-8"))["appId"]
package_path = Path("android/app/src/main/java") / Path(*app_id.split("."))
package_path.mkdir(parents=True, exist_ok=True)
plugin = package_path / "NativeFilePickerPlugin.java"
java = """package PKG;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

@CapacitorPlugin(name = "NativeFilePicker")
public class NativeFilePickerPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "pickerResult");
    }

    @ActivityCallback
    private void pickerResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != android.app.Activity.RESULT_OK || uri == null) {
            call.reject("Seleção cancelada.");
            return;
        }
        try (InputStream input = getContext().getContentResolver().openInputStream(uri);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IllegalStateException("Não foi possível ler o arquivo.");
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                output.write(buffer, 0, count);
                if (output.size() > 5 * 1024 * 1024) throw new IllegalStateException("O arquivo ultrapassa 5 MB.");
            }
            JSObject response = new JSObject();
            response.put("name", uri.getLastPathSegment() == null ? "lista.m3u" : uri.getLastPathSegment());
            response.put("mimeType", getContext().getContentResolver().getType(uri));
            response.put("base64", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP));
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Falha ao ler arquivo: " + error.getMessage(), error);
        }
    }
}
"""
plugin.write_text(java.replace("PKG", app_id), encoding="utf-8")

activities = list(Path("android/app/src/main/java").rglob("MainActivity.java"))
if not activities:
    raise SystemExit("MainActivity.java não encontrada.")
main = activities[0]
source = main.read_text(encoding="utf-8")
if "NativeFilePickerPlugin.class" not in source:
    marker = "public class MainActivity extends BridgeActivity {"
    if marker not in source:
        raise SystemExit("Estrutura MainActivity não reconhecida.")
    source = source.replace(marker, marker + """
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(NativeFilePickerPlugin.class);
        super.onCreate(savedInstanceState);
    }
""")
    main.write_text(source, encoding="utf-8")
print("Plugin nativo de seleção de arquivos criado e registrado.")
