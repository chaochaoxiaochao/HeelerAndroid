"""Verify the signed release APK and stage GitHub Release assets."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from zipfile import ZipFile


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def parse_match(pattern, text, label):
    match = re.search(pattern, text, re.MULTILINE)
    require(match is not None, f"Could not find {label}")
    return match.group(1)


os.chdir(Path(__file__).resolve().parents[1])
tag = os.environ.get("RELEASE_TAG", "").strip()
require(bool(tag), "RELEASE_TAG is required")

tools = Path(os.environ["ANDROID_HOME"]) / "build-tools/35.0.0"
apk_dir = Path("build/outputs/apk/release")
meta = json.loads((apk_dir / "output-metadata.json").read_text())
require(meta["applicationId"] == "dev.heeler" and meta["variantName"] == "release", "Wrong app or variant")
item, = meta["elements"]
version = item["versionName"]
version_code = item["versionCode"]
require(re.fullmatch(r"[0-9]+(?:\.[0-9]+){2}(?:-[A-Za-z0-9.-]+)?", version), f"Invalid version: {version}")
require(tag == f"v{version}", f"Tag {tag} does not match build.gradle versionName {version}")

apk = apk_dir / item["outputFile"]
require(apk.is_file(), f"Release APK not found: {apk}")
require(not apk.name.endswith("-unsigned.apk"), f"Refusing to release unsigned APK: {apk.name}")

sig = subprocess.run(
    [tools / "apksigner", "verify", "--verbose", "--print-certs", apk],
    check=True,
    capture_output=True,
    text=True,
)
sig_output = sig.stdout + "\n" + sig.stderr
signer_dn = parse_match(r"^Signer #1 certificate DN:\s*(.+)$", sig_output, "signer DN").strip()
signer_sha256 = parse_match(r"^Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]{64})$", sig_output, "signer SHA-256").lower()

subprocess.run([tools / "zipalign", "-c", "-P", "16", "4", apk], check=True)

with ZipFile(apk) as package:
    require(package.testzip() is None, "Corrupt APK")
    for abi in ("armeabi-v7a", "arm64-v8a", "x86", "x86_64"):
        lib = f"{abi}/libheeler_pty.so"
        require(package.read("lib/" + lib) == (Path("jniLibs") / lib).read_bytes(), f"Wrong {abi} library")

gradle_text = Path("build.gradle").read_text()
min_sdk = int(parse_match(r"\bminSdk\s+(\d+)", gradle_text, "minSdk"))
target_sdk = int(parse_match(r"\btargetSdk\s+(\d+)", gradle_text, "targetSdk"))
plugin_version = parse_match(r'pinnedPlugin\s*=\s*\{\s*version:\s*"([^"]+)"', Path("assets/plugins.js").read_text(), "pinnedPlugin version")
upstream_ios_ref = parse_match(
    r"repository:\s*ZingerLittleBee/Heeler\s*\n\s*ref:\s*([0-9a-f]{40})",
    Path(".github/workflows/android.yml").read_text(),
    "upstream iOS ref",
)

source_sha = os.environ.get("GITHUB_SHA", "").strip()
if not source_sha:
    source_sha = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()

out_dir = Path("build/release")
out_dir.mkdir(parents=True, exist_ok=True)
asset_name = f"HeelerAndroid-{version}-release.apk"
target = out_dir / asset_name
shutil.copyfile(apk, target)

apk_sha256 = digest(target.read_bytes())
checksum_path = out_dir / "SHA256SUMS"
checksum_line = f"{apk_sha256}  {asset_name}"
checksum_path.write_text(checksum_line + "\n")

manifest = {
    "version": version,
    "version_code": version_code,
    "tag": tag,
    "source": source_sha,
    "upstream_ios_ref": upstream_ios_ref,
    "plugin": plugin_version,
    "application_id": meta["applicationId"],
    "platform": "ANDROID",
    "min_sdk": min_sdk,
    "target_sdk": target_sdk,
    "ci_run_id": os.environ.get("GITHUB_RUN_ID", ""),
    "published_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "apk_asset": asset_name,
    "apk_sha256": apk_sha256,
    "signer_dn": signer_dn,
    "signer_sha256": signer_sha256,
}
manifest_path = out_dir / "build-manifest.json"
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")

title = f"{version} ({version_code}) - Android"
prerelease = "true" if "-" in version else "false"
print(f"Verified {asset_name} ({title}), signer {signer_dn}, 4 ABIs")
print(checksum_line)

if "GITHUB_OUTPUT" in os.environ:
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        for key, value in (
            ("apk", target),
            ("checksums", checksum_path),
            ("manifest", manifest_path),
            ("version", version),
            ("version_code", version_code),
            ("title", title),
            ("prerelease", prerelease),
            ("asset_name", asset_name),
        ):
            print(f"{key}={value}", file=output)
