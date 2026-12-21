"""Create an offline copy of the root WebGL game with its local models."""
import base64
import json
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
def data(path, mime):
    return 'data:' + mime + ';base64,' + base64.b64encode(path.read_bytes()).decode()

def inline(match):
    path = root / match[1]
    code = path.read_text(encoding='utf8')
    if path.name in ('skinned-hero.js','ren.js','landmarks.js'):
        code = code.replace("if (window.location && window.location.protocol === 'file:') return;", '')
        code = re.sub(r'\bfetch\(', 'loadEmbeddedModel(', code)
    if path.name == 'engine3d.js':
        code = re.sub(r'assets/heroes/surfaces.png\?v=\d+', data(root/'assets/heroes/surfaces.png','image/png'), code)
    return '<script>\n' + code.replace('</script>',r'<\/script>') + '\n</script>'

html = (root/'index.html').read_text(encoding='utf8')
html = re.sub(r'<link rel="stylesheet" href="([^"?]+)[^"]*" />',lambda m:'<style>'+(root/m[1]).read_text()+'</style>',html)
assets = {path.relative_to(root).as_posix(): data(path,'model/gltf-binary') for path in (root/'assets').rglob('*.glb')}
loader = '<script>const loadEmbeddedModel=(()=>{const models='+json.dumps(assets)+';return url=>fetch(models[url.split("?")[0]])})();</script>'
html = html.replace('</head>',loader+'</head>')
html = re.sub(r'<script src="([^"?]+)[^"]*"></script>',inline,html)
Path(sys.argv[1]).write_text(html,encoding='utf8')
