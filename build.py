"""Rebuild the portable index.html from the modular source using standard Python 3."""
from pathlib import Path
import json, re, base64, gzip

root = Path(__file__).resolve().parent
src = root / 'src'
def data_url(kind, content):
    return "data:" + kind + ";base64," + base64.b64encode(content).decode("ascii")

html = (src/'index.html').read_text(encoding='utf-8')
logo = data_url("image/svg+xml", (src/'logo.svg').read_bytes())
html = html.replace('"logo.svg"', '"'+logo+'"')
petcatmeme = data_url("image/svg+xml", (src/'pet-catmeme.svg').read_bytes())
html = html.replace('"pet-catmeme.svg"', '"'+petcatmeme+'"')
style = (src/'style.css').read_text(encoding='utf-8')
html = html.replace('<link rel="stylesheet" href="style.css">','<style>\n'+style+'\n</style>')
modules = {}
for script in sorted(src.glob("*.js")):
    js = script.read_text(encoding="utf-8")
    js = re.sub(r"""(\bfrom\s*["'])\./([A-Za-z0-9_.-]+\.js)(["'])""",r"\1beadly/\2\3", js)
    modules['beadly/'+script.name] = data_url('text/javascript;charset=utf-8',js.encode())
lic = (src/'THREE-LICENSE.txt').read_text(encoding="utf-8")
bundle = '<!--\n'+lic+'\n-->\n<script type="importmap">'+json.dumps({"imports":modules})+'</script>\n<script type="module">import "beadly/app.js";</script>'
assert '<script type="module" src="app.js"></script>' in html
html = html.replace('<script type="module" src="app.js"></script>',bundle)
# Embed the 3D navigation diorama as a gzip-compressed base64 payload so the
# portable index.html remains one double-clickable offline file.  The home hub
# inflates it in the browser with DecompressionStream('gzip').
marker = '<!-- NAV_SCENE_DATA -->'
assert marker in html
scene = (src/'nav-scene.glb').read_bytes()
packed = base64.b64encode(gzip.compress(scene, compresslevel=9, mtime=0)).decode('ascii')
html = html.replace(marker, '<script id="navSceneData" type="application/octet-stream">'+packed+'</script>')
(root/'index.html').write_text(html,encoding="utf-8")
