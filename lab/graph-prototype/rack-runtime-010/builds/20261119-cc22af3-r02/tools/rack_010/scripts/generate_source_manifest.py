#!/usr/bin/env python3
"""Record exact repository dependencies from the ONLINE-010 compiler depfiles."""

from __future__ import annotations

import argparse
import csv
import hashlib
import pathlib
import shlex
import subprocess
import sys

MUTABLE_COMMIT = "f4cfa7697095a28d292bff758beb51deb49b5a86"
STMLIB_COMMIT = "e3bd7c9cc00e4364166f9905c0509b6ffd0535ec"
STMLIB_REPO_DEFAULT = pathlib.Path(
    "/Users/hoho_mini/Desktop/MI/eurorack-master_HOHO/stmlib")


def run_git(repo: pathlib.Path, *args: str) -> str:
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()


def tree_blobs(repo: pathlib.Path, commit: str) -> dict[str, str]:
    raw = subprocess.check_output(
        ["git", "-C", str(repo), "ls-tree", "-r", "-z", "--full-tree", commit])
    result: dict[str, str] = {}
    for record in raw.split(b"\0"):
        if not record:
            continue
        metadata, path = record.split(b"\t", 1)
        mode, kind, oid = metadata.decode("ascii").split(" ")
        if kind == "blob":
            result[path.decode("utf-8", errors="surrogateescape")] = oid
    return result


def parse_depfile(path: pathlib.Path) -> list[pathlib.Path]:
    content = path.read_text(errors="replace").replace("\\\n", " ")
    if ":" not in content:
        return []
    dependencies = shlex.split(content.split(":", 1)[1])
    return [pathlib.Path(item).resolve() for item in dependencies
            if pathlib.Path(item).is_file()]


def sha256(path: pathlib.Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--wasm-build", type=pathlib.Path, required=True)
    parser.add_argument("--staging-root", type=pathlib.Path, required=True)
    parser.add_argument("--stmlib-repo", type=pathlib.Path,
                        default=STMLIB_REPO_DEFAULT)
    parser.add_argument("--output", type=pathlib.Path, required=True)
    args = parser.parse_args()

    repo = pathlib.Path(__file__).resolve().parents[3]
    project_root = repo.resolve()
    staging_root = args.staging_root.resolve()
    stmlib_stage = (staging_root / "stmlib-e3bd7c9/stmlib").resolve()
    mutable_repo = repo / "reference/mutable-instruments"
    stmlib_repo = args.stmlib_repo.resolve()
    mutable_blobs = tree_blobs(mutable_repo, MUTABLE_COMMIT)
    stmlib_blobs = tree_blobs(stmlib_repo, STMLIB_COMMIT)
    mutable_tree = run_git(mutable_repo, "rev-parse", f"{MUTABLE_COMMIT}^{{tree}}")
    stmlib_tree = run_git(stmlib_repo, "rev-parse", f"{STMLIB_COMMIT}^{{tree}}")

    deps: set[pathlib.Path] = set()
    depfiles = sorted((args.wasm_build / "CMakeFiles").rglob("*.o.d"))
    if not depfiles:
        raise SystemExit(f"no compiler dependency files under {args.wasm_build}")
    for depfile in depfiles:
        deps.update(parse_depfile(depfile))

    rows: list[dict[str, str]] = []
    errors: list[str] = []
    for path in sorted(deps):
        component = ""
        source_path = ""
        commit = ""
        tree = ""
        blob = ""
        license_name = ""
        if path.is_relative_to(staging_root):
            if path.is_relative_to(stmlib_stage):
                component = "stmlib"
                source_path = path.relative_to(stmlib_stage).as_posix()
                commit, tree, license_name = STMLIB_COMMIT, stmlib_tree, "MIT"
                blob = stmlib_blobs.get(source_path, "")
            else:
                component = "Mutable Instruments upstream"
                source_path = path.relative_to(staging_root).as_posix()
                commit, tree, license_name = MUTABLE_COMMIT, mutable_tree, "MIT (STM32F code)"
                blob = mutable_blobs.get(source_path, "")
        elif path.is_relative_to(project_root):
            component = "GOHO project"
            source_path = path.relative_to(project_root).as_posix()
            blob = run_git(repo, "hash-object", "--", str(path))
            license_name = "GOHO project source"
        else:
            continue

        file_hash = sha256(path)
        if component == "Mutable Instruments upstream" or component == "stmlib":
            if not blob:
                errors.append(f"fixed tree lacks dependency: {component}:{source_path}")
            else:
                staged_blob = subprocess.check_output(
                    ["git", "hash-object", str(path)], text=True).strip()
                if staged_blob != blob:
                    errors.append(f"staged upstream differs from fixed Git blob: {source_path}")
        elif component == "GOHO project":
            source_path = source_path
        role = "compiled translation unit" if path.suffix in {".cc", ".cpp", ".c"} \
            else "included build dependency"
        rows.append({
            "component": component,
            "source_path": source_path,
            "role": role,
            "fixed_commit": commit,
            "fixed_tree": tree,
            "git_blob_oid": blob,
            "sha256": file_hash,
            "license": license_name,
        })

    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 2
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(f"Wrote {len(rows)} resolved compiler dependencies to {args.output}")
    print(f"Translation units: {sum(row['role'] == 'compiled translation unit' for row in rows)}")
    print(f"Upstream Mutable/stmlib inputs: {sum(row['component'] != 'GOHO project' for row in rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
