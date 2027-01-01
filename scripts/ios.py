"""Generate the Xcode handoff with offline read assets and check project references."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
import base64,json,plistlib,re,sys,shutil
root=Path(__file__).resolve().parents[1]
project=root/'mobile/ios'
mobile=root/'release/mobile'
bundle=root/'release/iWonder-iOS-Xcode.zip'
html=(root/'artifacts/iOS-index.html').read_text('utf8')
assert '<script type="module"' not in html
body=html.split("<script>",1)[1].split("</script>")[0]
assert len(body)>1000000
checksum=base64.b64encode(sha256(body.encode('utf8')).digest()).decode('ascii')
assert 'sha256-'+checksum in html
assert 'src="./assets' not in html
for url in re.findall('href="\\./([^"]+)"',html):
    assert (mobile/url).is_file()
info=plistlib.loads((project/'Info.plist').read_bytes())
assert info["CFBundleDisplayName"]=='iWonder'
web=project/'web'
web.mkdir(exist_ok=True)
(web/'assets').mkdir(exist_ok=True)
files=[f for f in mobile.rglob('*') if f.is_file() and f.suffix in ('.png','.css','.webp','.txt')]
for f in files:
    shutil.copyfile(f,web/f.relative_to(mobile))
(web/'index.html').write_bytes(html.encode('utf8'))
source=(project/'iWonderApp.swift').read_bytes()
sys.path.insert(0,str(root/'artifacts/ios-check'))
try:
    from openstep_parser import OpenStepDecoder
    import tree_sitter,tree_sitter_swift
except ImportError:
    print("Install openstep-parser, tree-sitter-swift and tree-sitter for syntax checks")
else:
    parser=tree_sitter.Parser(tree_sitter.Language(tree_sitter_swift.language()))
    assert not parser.parse(source).root_node.has_error
    data=OpenStepDecoder.ParseFromFile((project/'iWonder.xcodeproj/project.pbxproj').open())
    objects=data['objects']
    for obj in objects.values():
        if obj['isa']=='PBXFileReference' and obj.get('sourceTree')=='<group>':
            assert (project/obj['path']).exists()
    refs=set(re.findall(r'\b[A-Z0-9]{24}\b',json.dumps(data)))
    assert refs==set(objects)
    print('Swift syntax and PBX references OK')
with ZipFile(bundle,'w',ZIP_DEFLATED) as z:
    paths=[project/'iWonderApp.swift',project/'iWonder.xcodeproj/project.pbxproj',project/'Info.plist',web/'index.html',*sorted((project/'Assets.xcassets').rglob('*'))]
    paths.extend(web/f.relative_to(mobile) for f in files)
    for f in paths:
        if f.is_file():z.write(f,'iWonder/'+f.relative_to(project).as_posix())
with ZipFile(bundle) as z:
    assert z.testzip() is None
    assert z.read('iWonder/iWonderApp.swift')==source
    assert z.read('iWonder/web/index.html')==html.encode('utf8')
print('Verified Xcode source bundle. Compile and signing require Xcode.')
