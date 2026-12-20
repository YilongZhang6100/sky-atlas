"""Build a J2000 catalogue for the interactive atlas; inputs pinned to a catalogue revision."""
import json
from culture import histories, identify, source
from overlays import milky_way
from pathlib import Path
from urllib.request import urlopen
import numpy as np
import astropy.units as u
from astropy.coordinates import SkyCoord
root = Path(__file__).parent
base = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/7e720a3de062059d4c5400a379146a601d9010e0/'
def read(name):
    return json.load(urlopen(base+'data/'+name+'.json'))['features']
stars = read('stars.6')
layers = []
points = {}
def point(p):
    return points.setdefault((round(p[0] % 360, 4), p[1]),len(points))
catalog = [[point(x['geometry']['coordinates']),x['properties']['mag']] for x in stars]
for suffix in ['', '.cn']:
    names = read('constellations'+suffix)
    lines = read('constellations.lines'+suffix)
    if not suffix:
        western_ids = [x['id'] for x in names]
    layer = []
    for x,y in zip(names,lines,strict=True):
        assert x['id']==y['id']
        fields = x['properties']
        name = fields['name'] + (' · '+fields['en'] if suffix else '')
        layer.append([name, point(x['geometry']['coordinates']), [[point(p) for p in line] for line in y['geometry']['coordinates']]])
    layers.append(layer)
ra, dec = np.array(list(points)).T
data = dict(points=list(points), stars=catalog, layers=layers)
mw = read('mw')
data['milkyWay'] = [upper + lower for upper, lower in
                    zip(milky_way(mw), milky_way(mw, -1), strict=True)]
# J2000 equatorial meridians, using the determinative stars in Stellarium's
# Chinese sky culture (skycultures/chinese/index.json, lunar_system).
names = '角亢氐房心尾箕斗牛女虚危室壁奎娄胃昴毕觜参井鬼柳星张翼轸'
hip = [65474, 69427, 72622, 78265, 80112, 82514, 88635, 92041,
       100345, 102618, 106278, 109074, 113963, 1067, 4463, 8903,
       12719, 17499, 20889, 26207, 26727, 30343, 41822, 42313,
       46390, 48356, 53740, 59803]
by_hip = {s['id']: s['geometry']['coordinates'] for s in stars}
starts = np.unwrap([by_hip[i][0] for i in hip], period=360)
edges = np.append(starts, starts[0] + 360)
assert np.all(np.diff(edges) > 0)
def sector(ra_deg):
    return int(np.searchsorted(edges, starts[0] + (ra_deg - starts[0]) % 360, side='right') - 1)

data['mansions'] = [dict(name=name, ra=start) for name, start in zip(names, starts, strict=True)]
data['figureSectors'] = [sector(ra[c]) for _,c,_ in layers[1]]
modern_index = json.load(urlopen(source+'modern/index.json'))
data['histories'], data['historiesZh'] = histories(layers, western_ids, modern_index)
data['members'] = identify(base, read, layers, points, modern_index, catalog)
member_coords = SkyCoord([ra[s['i']] for s in data['members']]*u.deg,
                         [dec[s['i']] for s in data['members']]*u.deg)
for s, region in zip(data['members'], member_coords.get_constellation(short_name=True), strict=True):
    s['westRegion'] = western_ids.index(region)
    s['mansion'] = sector(ra[s['i']])
(root/'sky.js').write_text('const sky = '+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n')
print(len(data['members']), 'searchable stars and', len(data['mansions']), 'mansion boundaries in J2000 coordinates')
