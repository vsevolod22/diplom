"""Install checksum-pinned Linux executables into an empty worker build directory."""

import concurrent.futures
import hashlib
import io
from pathlib import Path
import sys
import tarfile
import urllib.request

ARCH = sys.argv[1]
OUT = Path(sys.argv[2])
if ARCH not in ("amd64", "arm64"):
    raise SystemExit("Expected amd64 or arm64")
x86 = ARCH == "amd64"
machine = "x86_64" if x86 else "arm64"
dockle_arch = "64bit" if x86 else "ARM64"
TOOLS = [
    (
        "syft",
        f"anchore/syft/releases/download/v1.58.0/syft_1.58.0_linux_{ARCH}.tar.gz",
        "8bf6b1b9f1cd0b9eaca595f8f4b45f5d2815850a5b0f78d31fac0023772d24e8",
        "3d9c44f7ce58599d3bd81461dfec1db79d0df5590485376831b079896448b1e2",
    ),
    (
        "grype",
        f"anchore/grype/releases/download/v0.124.0/grype_0.124.0_linux_{ARCH}.tar.gz",
        "eac3d7bfde660dcf286c32da3e470e1dd957fe5fe31bf4b32967587b35fb28fe",
        "aa47fcf12b17facbb55c7d620ce2eb819e2bc4a2fd3f1b5a67c416532cb5f145",
    ),
    # 2.x supports detached .sig files. 3.x expects a Sigstore bundle.
    (
        "cosign",
        f"sigstore/cosign/releases/download/v2.6.6/cosign-linux-{ARCH}",
        "5fa3aa8eb78b8bdb29f129ee080a7581b411fa2240e270174f8b0ce18ef78905",
        "542d347f063b024a68bdf6f84927f5093b9684c843021a04b0ecdf2fef9e39d7",
    ),
    (
        "hadolint",
        f"hadolint/hadolint/releases/download/v2.17.0/hadolint-linux-{machine}",
        "f6b18723466c74b16396a3d9a7018a7822592978a7246ddb6f4e2de1357706b3",
        "10253e832d05a2a0abeae267260d2b046517b7e6249340f55672b6eb300f6ecf",
    ),
    (
        "dockle",
        f"goodwithtech/dockle/releases/download/v0.4.15/dockle_0.4.15_Linux-{dockle_arch}.tar.gz",
        "8bfc9183d1d3d67800edb45bea4bb63ddf1d28bec5f89944075a07007d79caad",
        "14c2fbcd675afaa0f1717e97ab71eee178dabdef676066189f49bad0f53b8762",
    ),
    (
        "conftest",
        f"open-policy-agent/conftest/releases/download/v0.71.1/conftest_0.71.1_Linux_{machine}.tar.gz",
        "c3f6b2a753bd56e377a1e51a95ae3e057f926f2e9139f7d5b5dfbbaf810f7985",
        "218c682e110ae7e826dc14a746a6f9b43eb782643dbe730b771fd305634e3f47",
    ),
]


def install(tool):
    name, path, amd, arm = tool
    with urllib.request.urlopen("https://github.com/" + path, timeout=120) as response:
        data = response.read(256 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != (amd if x86 else arm):
        raise ValueError(f"{name}: unexpected archive checksum")
    if path.endswith(".tar.gz"):
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
            data = archive.extractfile(name).read()
    target = OUT / name
    target.write_bytes(data)
    target.chmod(0o755)
    print(name, "OK")


OUT.mkdir(exist_ok=True, parents=True)
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    list(pool.map(install, TOOLS))
