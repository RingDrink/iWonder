"""Assemble an internal Android package from local build tools. No credentials are shipped."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import os,shutil,subprocess,secrets,tempfile
root=Path(__file__).resolve().parents[1]
tools=root/'artifacts/android'
jdk=next(tools.glob("jdk-21*/bin"))
source=root/"mobile/android"
dest=root/'release/iWonder-Android.apk'
with tempfile.TemporaryDirectory(prefix="apk-work-",dir=tools) as work:
    work=Path(work)
    def run(binary,*args):
        subprocess.run([str(binary),*map(str,args)],check=True,cwd=work)
    def java(name,*args):
        run(jdk/(name+'.exe' if os.name=='nt' else name),*args)
    jar=tools/'android.jar'
    res=work/'res/drawable'
    res.mkdir(parents=True)
    shutil.copyfile(root/'public/icon.png',res/'iwonder.png')
    aapt=tools/("aapt2.exe" if os.name=="nt" else "aapt2")
    run(aapt,"compile","--dir","res","-o","res.zip")
    manifest=(source/"AndroidManifest.xml").read_text("utf8").replace("<manifest ",'<manifest package="app.iwonder.reader" ',1)
    (work/"AndroidManifest.xml").write_text(manifest,encoding="utf8")
    run(aapt,"link","-I",jar,"--manifest",work/"AndroidManifest.xml","-o","unsigned.apk","res.zip")
    java("javac","-encoding","UTF-8","--release","8","-cp",jar,"-d","classes",source/"src/ReaderActivity.java")
    java("jar","cf","classes.jar","-C","classes",".")
    (work/"dex").mkdir()
    java("java","-cp",tools/"r8.jar","com.android.tools.r8.D8","--lib",jar,"--min-api","26","--output","dex","classes.jar")
    with ZipFile(work/"unsigned.apk","a",ZIP_DEFLATED) as z:
        z.write(work/"dex/classes.dex","classes.dex")
        for asset in (root/"release/mobile").rglob("*"):
            if asset.is_file() and asset.suffix!=".ico":
                z.write(asset,"assets/"+asset.relative_to(root/"release/mobile").as_posix())
    keyfile=tools/'test-key.local'
    p12=tools/'iwonder.p12'
    if not p12.exists():
        if not keyfile.exists():
            with keyfile.open('x',encoding='ascii') as f:f.write(secrets.token_urlsafe(32))
        java('keytool','-genkeypair','-alias','iwonder','-keystore',p12,'-storetype','PKCS12','-storepass:file',keyfile,'-keyalg','RSA','-keysize','3072','-validity','3650','-dname','CN=iWonder Internal Beta')
    java("javac","-cp",tools/'apksig.jar',"-d",".",root/"scripts/SignApk.java")
    shutil.copyfile(keyfile,work/keyfile.name)
    shutil.copyfile(p12,work/p12.name)
    java("java","-cp",str(tools/'apksig.jar')+os.pathsep+".","SignApk",dest)
    with ZipFile(dest) as z:
        assert z.testzip() is None
        table=z.getinfo("resources.arsc")
        z.fp.seek(table.header_offset+28)
        start=table.header_offset+30+len(table.filename)+int.from_bytes(z.fp.read(2),"little")
        assert table.compress_type==0 and start%4==0,"resources.arsc must be stored and 4-byte aligned"
        assert z.read("classes.dex").startswith(b'dex\n')
        assert z.read("assets/index.html")== (root/'release/mobile/index.html').read_bytes()
        for file in (root/'release/mobile/assets').iterdir():
            assert z.read("assets/assets/"+file.name)==file.read_bytes()
    print("Verified APK content",dest.stat().st_size)
