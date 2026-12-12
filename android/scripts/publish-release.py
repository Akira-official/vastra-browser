"""Stage an Android release for the website's in-app update feed.

Copies the signed release APK into public_html/releases/android/ and writes
latest.json, which the app checks (Updater.FEED). Upload both files to the
same path on vastra.vyomagroup.online to ship the update.

Run after `./gradlew assembleRelease`:
    python android/scripts/publish-release.py "What changed, in one or two lines"
"""
import hashlib
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APP = os.path.join(ROOT, "android", "app")
APK = os.path.join(APP, "build", "outputs", "apk", "release", "app-release.apk")
OUT = os.path.join(ROOT, "public_html", "releases", "android")
BASE_URL = "https://vastra.vyomagroup.online/releases/android"

gradle = open(os.path.join(APP, "build.gradle.kts"), encoding="utf-8").read()
code = int(re.search(r"versionCode\s*=\s*(\d+)", gradle).group(1))
name = re.search(r'versionName\s*=\s*"([^"]+)"', gradle).group(1)

if not os.path.exists(APK):
    sys.exit("Build the release first: ./gradlew assembleRelease")

os.makedirs(OUT, exist_ok=True)
file_name = f"Vastra-{name}.apk"
dest = os.path.join(OUT, file_name)
shutil.copyfile(APK, dest)

# A stable name too, so the website's download buttons always give the newest version.
shutil.copyfile(dest, os.path.join(OUT, "Vastra.apk"))

h = hashlib.sha256()
with open(dest, "rb") as f:
    for chunk in iter(lambda: f.read(1 << 20), b""):
        h.update(chunk)

feed = {
    "versionCode": code,
    "versionName": name,
    "url": f"{BASE_URL}/{file_name}",
    "sha256": h.hexdigest(),
    "size": os.path.getsize(dest),
    "notes": sys.argv[1] if len(sys.argv) > 1 else "",
}
with open(os.path.join(OUT, "latest.json"), "w", encoding="utf-8") as f:
    json.dump(feed, f, indent=2)
print(json.dumps(feed, indent=2))
