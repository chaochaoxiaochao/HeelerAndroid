"""Verify the tested debug build, then stage only the installable phone APK."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from zipfile import ZipFile

from evidence import verify_ci, verify_pages


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


os.chdir(Path(__file__).resolve().parents[1])
tools = Path(os.environ["ANDROID_HOME"]) / "build-tools/35.0.0"
apk_dir = Path("build/outputs/apk/debug")
meta = json.loads((apk_dir / "output-metadata.json").read_text())
require(meta["applicationId"] == "dev.heeler" and meta["variantName"] == "debug", "Wrong app")
item, = meta["elements"]
version = item["versionName"]
require(re.fullmatch(r"[0-9]+(?:\.[0-9]+){2}(?:-[A-Za-z0-9.-]+)?", version), "Invalid version")
apk = apk_dir / item["outputFile"]
test_apk = Path("build/outputs/apk/androidTest/debug/HeelerAndroid-debug-androidTest.apk")
for bundle in (apk, test_apk):
    subprocess.run([tools / "apksigner", "verify", "--verbose", bundle], check=True)
subprocess.run([tools / "zipalign", "-c", "-P", "16", "4", apk], check=True)

if os.environ.get("GITHUB_ACTIONS") == "true":
    verify_ci(Path("build/ci"))
report = verify_pages(Path("build/ci/pages"))
with ZipFile(apk) as package:
    require(package.testzip() is None, "Corrupt APK")
    apk_assets = {n[len("assets/"):] for n in package.namelist() if n.startswith("assets/") and not n.endswith("/")}
    require(bool(apk_assets) and apk_assets == set(report["assets"]), "UI asset inventory mismatch")
    for name, expected in report["assets"].items():
        require(digest(package.read("assets/" + name)) == expected, f"Untested asset {name}")
    for abi in ("armeabi-v7a", "arm64-v8a", "x86", "x86_64"):
        lib = f"{abi}/libheeler_pty.so"
        require(package.read("lib/" + lib) == (Path("jniLibs") / lib).read_bytes(), f"Wrong {abi} library")

target = Path("build/dist") / f"Heeler-{version}-debug.apk"
target.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(apk, target)
checksum = f"{digest(target.read_bytes())}  {target.name}"
Path("build/ci/SHA256SUMS").write_text(checksum + "\n")
print(f"{len(report['pages'])} screenshots, {len(report['checks'])} UI checks, "
      f"{len(report['assets'])} verified assets, 4 verified ABIs")
print(checksum)
if "GITHUB_OUTPUT" in os.environ:
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"apk={target}", file=output)
