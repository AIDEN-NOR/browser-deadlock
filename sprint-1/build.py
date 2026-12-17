from pathlib import Path
import re
d=Path(__file__).resolve().parent
s="""<!doctype html><meta charset=utf-8><title>Cursed Apple | Латунный Мост</title>
<style>body{margin:0;background:#111426;color:#ffdc94;font:16px Arial;overflow:hidden}header,section{position:fixed;left:50%;transform:translateX(-50%);background:#101420ed;text-align:center;padding:15px;z-index:200}header{top:0;left:auto;right:0;transform:none;font:13px monospace}section{top:22%;width:min(80vw,490px);border:1px solid #c29759;padding:28px;line-height:1.6}h1{font:42px Georgia;margin:10px}p{color:#eee}button{background:#83eed7;border:none;padding:14px 36px;margin-top:20px;cursor:pointer;font:bold 16px Arial}</style>
<body><header></header><section><b> C U R S E D　 A P P L E　 /　 1949 </b><h1></h1><p></p>WASD · движение　 Пробел · огонь по ближайшему<br>Q · клеймо　 E · молния　 R · шторм<br>B · купить клинок　 Цель · победить троих<br><button>В бой　↵</button></section><script>"""
s+=(d/'three.min.js').read_text()+'\n</script><script type=module>\nconst lore='+(d/'src/lore.json').read_text()+';\n'
for i in 'enemyAI economy abilities hud world main'.split():
 t=(d/f'src/{i}.js').read_text()
 s+=re.sub('^export (default .*|\\{.*|)','',t,flags=re.M)+'\n'
(d/'index.html').write_text(s+'</script>')
