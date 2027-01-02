import argparse
import hashlib
import json
import re
import stat
import subprocess
from pathlib import Path

ROOT = Path("/srv/xmarching")
APPS = ("api", "admin", "learn", "web")
ARCHIVES = {"source.tgz", *(app + ".tgz" for app in APPS)}


def require(ok, location):
    if not ok:
        raise ValueError(f"核验未通过，保留原文件 {location}")


def directory(path):
    require(path.resolve(strict=True) == path and path.is_dir(), path)
    return path


def regular(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_size > 0, path)
    return path


def verify_manifest(folder, name):
    manifest = regular(folder / name)
    names = set()
    for line in manifest.read_text().splitlines():
        digest, sep, item = line.partition("  ")
        require(sep and re.fullmatch("[0-9a-f]{64}", digest) and item not in names, manifest)
        require(Path(item).parts and not Path(item).is_absolute() and ".." not in Path(item).parts, manifest)
        if name == "PAYLOAD.sha256":
            require(item in ARCHIVES | {"TREE", "REVISION"}, manifest)
        path = folder / item
        require(path.resolve(strict=True) == path, path)
        with regular(path).open("rb") as handle:
            require(hashlib.file_digest(handle, "sha256").hexdigest() == digest, path)
        names.add(item)
    require(names, manifest)
    return names


def verify(tag):
    require(re.fullmatch("[0-9a-f]{12}", tag), "版本号")
    current = (ROOT / "current").resolve(strict=True)
    release = directory(ROOT / "releases" / tag)
    inbox = directory(ROOT / "incoming" / tag)
    require(current.parent == ROOT / "releases" and release != current, release)
    regular(release / "switch.completed")
    for name in ("REVISION", "PAYLOAD.sha256"):
        require(regular(inbox / name).read_bytes() == regular(release / name).read_bytes(), name)
    revision = (release / "REVISION").read_text().strip()
    require(re.fullmatch(tag + "[0-9a-f]{28}", revision), release)
    payload = verify_manifest(inbox, "PAYLOAD.sha256")
    require({"REVISION", "TREE", "source.tgz"} <= payload, inbox)
    require(re.fullmatch("[0-9a-f]{40}", (inbox / "TREE").read_text().strip()), inbox)
    archives = payload & ARCHIVES
    require(archives == {f.name for f in inbox.glob("*.tgz")}, inbox)
    sources = verify_manifest(directory(release / "source"), "SOURCE.sha256")
    require({"server/package.json", "server/prisma/schema.prisma", "pnpm-lock.yaml"} <= sources, release)
    ops = verify_manifest(directory(release / "ops"), "OPS.sha256")
    require({"compose.yml", "nginx.conf", "nginx-shared.conf", "upgrade.override.yml"} <= ops, release)
    for app in APPS:
        record = regular(release / (app + ".image.id")).read_text().split()
        image = f"xmarching-beijing-{app}:{tag}"
        actual = subprocess.check_output(
            [
                "docker", "image", "inspect", "--format",
                '{{.Id}} {{.Architecture}} {{index .Config.Labels "org.opencontainers.image.revision"}}',
                image,
            ],
            text=True,
        ).split()
        require(len(record) == 3 and record == actual and record[1] == "amd64", image)
        require(record[2] == revision, image)
    return {
        "revision": revision,
        "manifest": hashlib.sha256((inbox / "PAYLOAD.sha256").read_bytes()).hexdigest(),
        "sources": len(sources),
        "archives": {f: (inbox / f).stat().st_size for f in sorted(archives)},
    }


def preview():
    parser = argparse.ArgumentParser(description="只读核验已完成发布的旧版中转包")
    parser.add_argument("versions", nargs="+")
    versions = parser.parse_args().versions
    require(len(versions) == len(set(versions)), "版本列表")
    return [verify(tag) for tag in versions]


if __name__ == "__main__":
    print(json.dumps(preview(), indent=2))
