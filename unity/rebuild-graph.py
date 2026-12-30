"""Refresh the browser's source and compiler links from the drive built here."""
import json,re,shutil
from pathlib import Path
root=Path(__file__).resolve().parent
site=root/'profile-site'
drive=root/'drive'
graph=json.loads((root/'drive.wasm.love-map.json').read_text())
units=graph['units']
table={}
for i,u in enumerate(units):
    path=drive/Path(u['file']).name
    if not path.is_file() or not u['line']:
        continue
    lines=path.read_text().splitlines()
    at=u['line']-1
    stop=next((k+1 for k in range(at,len(lines)) if lines[k].startswith('}') or (k==at and lines[k].rstrip().endswith('}'))),min(at+60,len(lines)))
    u['code']='\n'.join(lines[at:stop])
for path in sorted(drive.glob('*.blood')):
    source=path.read_text()
    for match in re.finditer(r'@export\("([a-z0-9_]+)"\)',source):
        pos=match.start()
        code=source[pos:source.index('\n}',pos)+2]
        function=re.search(r'fn (\w+)\(',code)[1]
        [unit]=[i for i,u in enumerate(units) if u['name']=='drive.'+function and u['file']==path.name]
        table[match[1]]={'file':path.name,'line':source[:pos].count('\n')+1,'code':code,'unit':unit}
assert set(['wayz_alert_frame','wayz_alert_focus','wayz_meters'])<=table.keys()
(site/'source.json').write_text(json.dumps({'table':table,'units':units}))
shutil.copy2(root/'drive.wasm',site/'drive.wasm')
print(len(units),'compiler nodes',len(table),'exports',len(table)-2,'observable functions')
