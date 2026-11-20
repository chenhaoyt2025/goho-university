#!/usr/bin/env python3
"""Create the pinned runtime manifest for the experimental Rack 011 package."""

from __future__ import annotations

import hashlib
import json
import subprocess
from pathlib import Path


SCRIPT_DIR = Path(__file__).resolve().parent
PACKAGE_ROOT = SCRIPT_DIR.parents[1]
REQUIRED_FILES = (
    "tools/rack_008/web/patch_adapter.mjs",
    "tools/rack_011/web/goho_rack_011.mjs",
    "tools/rack_011/web/goho_rack_011.wasm",
    "tools/rack_011/web/goho_rack_011_worklet_processor_v3.mjs",
    "tools/rack_011/web/patch_adapter_v2.mjs",
    "tools/rack_011/web/patch_adapter_v3.mjs",
    "tools/rack_011/web/rack_controller_v3.mjs",
)


def main() -> None:
    repo_root = Path(subprocess.check_output(
        ["git", "rev-parse", "--show-toplevel"], cwd=PACKAGE_ROOT, text=True
    ).strip())
    source_head = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=repo_root, text=True
    ).strip()
    files = []
    for relative in REQUIRED_FILES:
        path = PACKAGE_ROOT / relative
        if not path.is_file():
            raise SystemExit(f"Missing required Rack 011 runtime asset: {path}")
        data = path.read_bytes()
        files.append({
            "path": relative,
            "size_bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
        })

    manifest = {
        "handoff": "GOHO Rack 011",
        "status": "EXPERIMENTAL",
        "build_id": PACKAGE_ROOT.name,
        "source_head": source_head,
        "abi": "GOHO Rack C ABI v2",
        "patch_schema": "goho.rack-patch.v3",
        "sample_rate_hz": 48000,
        "real_chrome_audio_worklet": "NOT_RUN",
        "sources": {
            "mutable_instruments": "cc22af34662eb8558d10101cfdec3cebbb1add18",
            "beads": "f4cfa7697095a28d292bff758beb51deb49b5a86",
            "stmlib_source_folder": "stmlib-e3bd7c9",
        },
        "files": files,
    }
    encoded = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode()
    output = PACKAGE_ROOT / "MANIFEST.json"
    output.write_bytes(encoded)
    print(f"Wrote {output}")
    print(f"MANIFEST_SHA256={hashlib.sha256(encoded).hexdigest()}")


if __name__ == "__main__":
    main()
