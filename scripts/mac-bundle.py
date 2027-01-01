"""Cross-build an Apple Silicon launcher without modifying the upstream Electron bundle."""
import copy
import json
import os
from pathlib import Path
import plistlib
import shutil
import struct
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
archive = root / "release/iWonder-win32-x64/resources/app.asar"
output = root / "release/iWonder-Mac-arm64.zip"
tools = root / "artifacts/apple"
tools.mkdir(parents=True, exist_ok=True)
launcher = tools / "iWonder"
go = tools / "go/bin" / ("go.exe" if os.name == "nt" else "go")
if not go.exists():
    if not shutil.which("go"):
        raise RuntimeError("A Go toolchain is required for the arm64 launcher")
    go = Path(shutil.which("go"))
env = dict(os.environ, CGO_ENABLED="0", GOOS="darwin", GOARCH="arm64",
           GOENV="off", GOCACHE=str(tools/"cache"), GOTOOLCHAIN="local",
           GOPROXY="off", GOFLAGS="", GOPATH=str(tools/"path"))
if os.name == "nt":
    env.update(APPDATA=str(tools/"config"), LOCALAPPDATA=str(tools/"local"))
subprocess.run([go,"build","-trimpath","-buildvcs=false","-ldflags=-s -w -buildid=",
                "-o",launcher,"./scripts/mac-launcher.go"],cwd=root,env=env,check=True)
golib = Path(subprocess.check_output([go,"env","GOROOT"],env=env,text=True).strip())
runtime = subprocess.check_output([
    "node", "-e",
    "require('@electron/get').downloadArtifact({artifactName:'electron',"
    "version:require('electron/package.json').version,platform:'darwin',"
    "arch:'arm64'}).then(p=>process.stdout.write(p))"
], cwd=root, text=True)
app = "iWonder/iWonder.app/Contents/"
resources = app + "Resources/"
helpers = app + "Helpers/"
main = app + "MacOS/iWonder"
binfile = "Electron.app/Contents/MacOS/Electron"
version = json.loads((root/"package.json").read_text("utf8"))["version"]

def check_arch(data):
    assert data[:8] == bytes.fromhex("cffaedfe0c000001"), "expected ARM64 Mach-O"
    count = struct.unpack_from("<I", data, 16)[0]
    offset = 32
    commands = []
    for _ in range(count):
        kind,size = struct.unpack_from("<II",data,offset)
        assert size >= 8 and offset+size <= len(data)
        commands.append(kind)
        offset += size
    assert 0x1d in commands, "expected LC_CODE_SIGNATURE in binary"

with ZipFile(runtime) as src, ZipFile(output, "w", ZIP_DEFLATED, compresslevel=5) as dst:
    upstream = plistlib.loads(src.read("Electron.app/Contents/Info.plist"))
    info = dict(CFBundleName="iWonder", CFBundleDisplayName="iWonder",
                CFBundleIdentifier="app.iwonder.reader", CFBundleDevelopmentRegion="zh_CN",
                CFBundleExecutable="iWonder", CFBundlePackageType="APPL",
                CFBundleShortVersionString=version, CFBundleVersion=version,
                CFBundleIconFile="iWonder.icns", NSHighResolutionCapable=True,
                LSMinimumSystemVersion=upstream["LSMinimumSystemVersion"],
                LSApplicationCategoryType="public.app-category.education")
    dst.writestr(app+"Info.plist",plistlib.dumps(info))
    for original in src.infolist():
        item = copy.copy(original)
        prefix = helpers if original.filename.startswith("Electron.app/") else resources+"electron/"
        item.filename = prefix + original.filename
        dst.writestr(item, src.read(original))
    entry = ZipInfo(main)
    entry.create_system = 3
    entry.external_attr = 0o100755 << 16
    dst.writestr(entry, launcher.read_bytes(),compress_type=ZIP_DEFLATED)
    dst.write(root/"desktop/icon.icns", resources+"iWonder.icns")
    dst.write(golib/"LICENSE", resources+"LICENSE-Go.txt")
    dst.write(archive, resources+"reader.asar")
    for tool in sorted((root/"release/agent").glob("*")):
        if tool.is_file():
            dst.write(tool,resources+"agent/"+tool.name)
    dst.write(root / "README.md", "iWonder/README.md")

with ZipFile(output) as z, ZipFile(runtime) as upstream:
    assert z.testzip() is None
    assert plistlib.loads(z.read(app+"Info.plist"))["CFBundleExecutable"] == "iWonder"
    assert z.read(resources+"iWonder.icns")[:4] == b"icns"
    for item in (main, helpers+binfile):
        check_arch(z.read(item))
        assert (z.getinfo(item).external_attr >> 16) & 0o111
    assert z.read(resources+"reader.asar") == archive.read_bytes()
    assert any((i.external_attr >> 16) & 0o170000 == 0o120000 for i in z.infolist())
    for item in upstream.infolist():
        if item.filename.startswith("Electron.app/"):
            packed = z.getinfo(helpers+item.filename)
            assert (packed.CRC, packed.file_size, packed.external_attr) == (item.CRC,item.file_size,item.external_attr)
print("Mac ARM64 .app archive verified. Launch, Developer ID signing and notarization require macOS.")
