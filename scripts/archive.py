"""Assemble local handoffs and verify archive contents against the built artifacts."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
from hashlib import sha256

root = Path(__file__).resolve().parents[1]
out = root / "release"
win = out / "iWonder-win32-x64"
mac = out / "iWonder-Mac-arm64.zip"
notices_file=out / "THIRD-PARTY.txt"
notices_file.write_bytes((root/"dist/THIRD-PARTY.txt").read_bytes())
windows = out / "iWonder-Windows-x64.zip"
guide = out / "iWonder-Guide.html"
def add_extras(archive):
    for f in [root / "README.md", notices_file, guide, *sorted((root / "docs").glob("*")), *sorted((root / "examples").glob("*"))]:
        name = "iWonder/" + (f.name if f.parent == out else f.relative_to(root).as_posix())
        if name not in archive.namelist():
            archive.write(f, name)
with ZipFile(windows, "w", ZIP_DEFLATED, compresslevel=5) as z:
    for f in sorted(win.rglob("*")):
        if f.is_file():
            z.write(f, "iWonder/" + f.relative_to(win).as_posix())
    add_extras(z)
with ZipFile(mac, "a", ZIP_DEFLATED) as z:
    add_extras(z)
for file in [windows, mac]:
    with ZipFile(file) as z:
        assert z.testzip() is None
        assert len(z.namelist()) == len(set(z.namelist()))
        data = z.read("iWonder/iWonder.app/Contents/Resources/reader.asar" if file == mac else "iWonder/resources/app.asar")
        assert data == (win / "resources/app.asar").read_bytes()
        print(file.name, file.stat().st_size, len(z.namelist()), "entries OK")
web = out / "iWonder-Mobile-Web.zip"
tools = out / "iWonder-Agent.zip"
with ZipFile(web, "w", ZIP_DEFLATED) as z:
    for f in sorted((out/"mobile").rglob("*")):
        if f.is_file():
            z.write(f,f.relative_to(out/"mobile").as_posix())
with ZipFile(tools,"w",ZIP_DEFLATED) as z:
    for name in ("iwonder-cli.cjs","iwonder-mcp.cjs","THIRD-PARTY.txt"):
        z.write(out/"agent"/name,"iWonder/agent/"+name)
    z.write(root/"docs/agents.md","iWonder/docs/agents.md")
    z.write(root/"docs/cloud.md","iWonder/docs/cloud.md")
    z.write(root/"docs/bundle.schema.json","iWonder/docs/bundle.schema.json")
    for f in (root/"examples").glob("*.json"):
        z.write(f,"iWonder/examples/"+f.name)
source=out/"iWonder-source.zip"
android=out/"iWonder-Android.apk"
ios=out/"iWonder-iOS-Xcode.zip"
for file in [source,android,ios,web,tools,windows,mac]:
    with ZipFile(file) as z:
        assert z.testzip() is None,file.name
        assert len(z.namelist())==len(set(z.namelist()))
        assert not any(Path(i).is_absolute() or '..' in Path(i).parts or i.lower().endswith(('.local','.p12','.jks','.sqlite','.dev.vars','.keystore','.env')) for i in z.namelist())
        if file==android:
            assert not any(i.startswith("res/raw/") and i.lower().endswith((".crt",".pem",".key")) for i in z.namelist())
            assert "res/xml/test_security.xml" not in z.namelist()
            for f in (out/"mobile").rglob("*"):
                if f.is_file() and f.suffix != ".ico":
                    assert z.read("assets/"+f.relative_to(out/"mobile").as_posix()) == f.read_bytes()
        if file in (windows,mac):
            assert z.read("iWonder/iWonder-Guide.html")==guide.read_bytes()
            assert z.read("iWonder/README.md")== (root / "README.md").read_bytes()
            for f in (root/"docs").glob("*"):
                if f.is_file():
                    assert z.read("iWonder/docs/"+f.name)==f.read_bytes()
            prefix="iWonder/"+("resources/" if file==windows else "iWonder.app/Contents/Resources/")+"agent/"
            assert z.read(prefix+"iwonder-mcp.cjs")== (out/"agent/iwonder-mcp.cjs").read_bytes()
        if file==source:
            for name in ("package.json","desktop/schema.cjs","README.md","desktop/collect.cjs","src/App.jsx"):
                assert z.read("iWonder/"+name).replace(b"\r\n",b"\n") == (root/name).read_bytes().replace(b"\r\n",b"\n")
            assert not any(s in i for s in ("/artifacts/","/node_modules/","/.wrangler/","/release/") for i in z.namelist())
        if file==web:
            assert z.read("index.html")== (out/"mobile/index.html").read_bytes()
        print("Verified",file.name)
files=[windows,mac,android,ios,web,tools,out/"iWonder.html",source,guide]
with (out/"SHA256SUMS.txt").open("w",encoding="ascii") as manifest:
    for f in files:
        manifest.write(sha256(f.read_bytes()).hexdigest()+"  "+f.name+"\n")
for line in (out/"SHA256SUMS.txt").read_text("ascii").splitlines():
    value,name=line.split("  ")
    assert sha256((out/name).read_bytes()).hexdigest()==value
print("Checksums OK for",len(files),"artifacts")
