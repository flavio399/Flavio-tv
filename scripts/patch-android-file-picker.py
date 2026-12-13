from pathlib import Path

p = Path("node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/BridgeWebChromeClient.java")
s = p.read_text(encoding="utf-8")
start = s.find("    private void showFilePicker(")
end = s.find("    private String[] getValidTypes", start)
if start < 0 or end < 0:
    raise SystemExit("Método showFilePicker não encontrado; build interrompido.")

method = """    private void showFilePicker(final ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {
            "application/x-mpegurl", "application/vnd.apple.mpegurl",
            "audio/mpegurl", "audio/x-mpegurl", "text/plain", "application/octet-stream"
        });
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);

        activityListener = activityResult -> {
            Uri[] result = null;
            Intent resultIntent = activityResult.getData();
            if (activityResult.getResultCode() == Activity.RESULT_OK && resultIntent != null) {
                if (resultIntent.getClipData() != null) {
                    int count = resultIntent.getClipData().getItemCount();
                    result = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        result[i] = resultIntent.getClipData().getItemAt(i).getUri();
                    }
                } else {
                    result = WebChromeClient.FileChooserParams.parseResult(activityResult.getResultCode(), resultIntent);
                }
            }
            filePathCallback.onReceiveValue(result);
        };

        try {
            activityLauncher.launch(intent);
        } catch (ActivityNotFoundException unavailable) {
            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
            fallback.addCategory(Intent.CATEGORY_OPENABLE);
            fallback.setType("*/*");
            try {
                activityLauncher.launch(fallback);
            } catch (ActivityNotFoundException noPicker) {
                filePathCallback.onReceiveValue(null);
            }
        }
    }

"""
p.write_text(s[:start] + method + s[end:], encoding="utf-8")
print("Seletor Android atualizado.")
