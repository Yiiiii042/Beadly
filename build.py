"""Rebuild the portable index.html from the modular source using standard Python 3."""
from pathlib import Path
import json, re, base64

root = Path(__file__).resolve().parent
src = root / 'src'
def data_url(kind, content):
    return "data:" + kind + ";base64," + base64.b64encode(content).decode("ascii")

html = (src/'index.html').read_text(encoding='utf-8')
logo = data_url("image/svg+xml", (src/'logo.svg').read_bytes())
html = html.replace('"logo.svg"', '"'+logo+'"')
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
(root/'index.html').write_text(html,encoding="utf-8")
