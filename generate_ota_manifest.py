import base64
import hashlib
import json
import mimetypes
import os
import re
import time
import uuid

dist_dir = os.path.dirname(os.path.abspath(__file__))
dist_path = os.path.join(dist_dir, "dist")
metadata_path = os.path.join(dist_path, "metadata.json")
app_json_path = os.path.join(dist_dir, "app.json")
output_path = os.path.join(dist_path, "android-index.json")

if not os.path.exists(metadata_path):
    print("metadata.json not found in dist/")
    exit(1)

with open(metadata_path, "r", encoding="utf-8") as f:
    data = json.load(f)

app_expo = {}
runtime_version = "58.0.0"
if os.path.exists(app_json_path):
    with open(app_json_path, "r", encoding="utf-8") as f:
        app_data = json.load(f)
        app_expo = app_data.get("expo", {}) or {}
        runtime_version = str(app_expo.get("runtimeVersion") or "58.0.0")

android_info = data.get("fileMetadata", {}).get("android", {})
bundle_rel = android_info.get("bundle", "")
assets_info = android_info.get("assets", [])


def b64url_sha256(file_path: str) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as fp:
        for chunk in iter(lambda: fp.read(65536), b""):
            h.update(chunk)
    return base64.urlsafe_b64encode(h.digest()).rstrip(b"=").decode("ascii")


bundle_abs = os.path.join(dist_path, bundle_rel)
if not bundle_rel or not os.path.isfile(bundle_abs):
    print(f"Android bundle not found: {bundle_abs}")
    exit(1)

match = re.search(r"index-([a-f0-9]+)\.(?:hbc|js)", bundle_rel)
bundle_hash_key = match.group(1) if match else hashlib.md5(bundle_rel.encode()).hexdigest()
manifest_uuid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"genie-ota:{runtime_version}:{bundle_hash_key}"))
base_raw = "https://raw.githubusercontent.com/post4ex/genie-app/main/dist/"

asset_entries = []
for a in assets_info:
    rel = a.get("path")
    if not rel:
        continue
    abs_p = os.path.join(dist_path, rel)
    if not os.path.isfile(abs_p):
        continue
    ext = str(a.get("ext") or "").lstrip(".")
    file_ext = f".{ext}" if ext else ""
    ctype, _ = mimetypes.guess_type(f"file{file_ext}")
    asset_entries.append({
        "hash": b64url_sha256(abs_p),
        "key": os.path.basename(rel),
        "contentType": ctype or "application/octet-stream",
        "fileExtension": file_ext,
        "url": f"{base_raw}{rel}",
    })

manifest = {
    "id": manifest_uuid,
    "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()),
    "runtimeVersion": runtime_version,
    "launchAsset": {
        "hash": b64url_sha256(bundle_abs),
        "key": bundle_hash_key,
        "contentType": "application/javascript",
        "fileExtension": ".bundle",
        "url": f"{base_raw}{bundle_rel}",
    },
    "assets": asset_entries,
    "metadata": {},
    "extra": {
        "expoClient": app_expo,
    },
}

with open(output_path, "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2)

print(
    f"Generated {output_path} (id={manifest_uuid}, runtimeVersion={runtime_version}, "
    f"bundleKey={bundle_hash_key}, assets={len(asset_entries)})"
)
