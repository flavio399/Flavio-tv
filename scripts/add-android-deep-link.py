#!/usr/bin/env python3
"""Add the FLÁVIO TV 2 custom URL handler to the generated Capacitor manifest."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET

manifest_path = Path("android/app/src/main/AndroidManifest.xml")
if not manifest_path.is_file():
    raise SystemExit(f"Manifesto Android não encontrado: {manifest_path}")

ANDROID = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
tree = ET.parse(manifest_path)
root = tree.getroot()
application = root.find("application")
if application is None:
    raise SystemExit("Elemento <application> não encontrado no manifesto.")

activity = None
for candidate in application.findall("activity"):
    for intent_filter in candidate.findall("intent-filter"):
        for action in intent_filter.findall("action"):
            if action.get(ANDROID + "name") == "android.intent.action.MAIN":
                activity = candidate
                break
        if activity is not None:
            break
    if activity is not None:
        break

if activity is None:
    raise SystemExit("Activity principal (MAIN) não encontrada no manifesto.")

activity.set(ANDROID + "launchMode", "singleTask")
activity.set(ANDROID + "exported", "true")

already_added = False
for intent_filter in activity.findall("intent-filter"):
    for data in intent_filter.findall("data"):
        if data.get(ANDROID + "scheme") == "flaviotv" and data.get(ANDROID + "host") == "open":
            already_added = True
            break
    if already_added:
        break

if not already_added:
    intent_filter = ET.SubElement(activity, "intent-filter")
    ET.SubElement(intent_filter, "action", {ANDROID + "name": "android.intent.action.VIEW"})
    ET.SubElement(intent_filter, "category", {ANDROID + "name": "android.intent.category.DEFAULT"})
    ET.SubElement(intent_filter, "category", {ANDROID + "name": "android.intent.category.BROWSABLE"})
    ET.SubElement(intent_filter, "data", {
        ANDROID + "scheme": "flaviotv",
        ANDROID + "host": "open",
    })

tree.write(manifest_path, encoding="utf-8", xml_declaration=True)

# Increment the Android version so this build can update the already-installed APK.
gradle_path = Path("android/app/build.gradle")
if not gradle_path.is_file():
    raise SystemExit(f"Arquivo Gradle não encontrado: {gradle_path}")
gradle = gradle_path.read_text(encoding="utf-8")
gradle, code_count = re.subn(r"(versionCode\\s+)\\d+", r"\\g<1>2", gradle, count=1)
gradle, name_count = re.subn(r"""(versionName\\s+)[\\"'][^\\"']+[\\"']""", r'\\g<1>"2.0.1"', gradle, count=1)
if code_count != 1 or name_count != 1:
    raise SystemExit("Não foi possível atualizar versionCode/versionName com segurança.")
gradle_path.write_text(gradle, encoding="utf-8")
print("Deep link flaviotv://open configurado; Android versionCode 2 / versionName 2.0.1.")
