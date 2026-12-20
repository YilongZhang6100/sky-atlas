"""Build cultural notes and identify the stars in the chart and figure outlines."""
import json
import re
from urllib.request import urlopen
from babel.messages.pofile import read_po

revision = '082db163f5a5339d1c69dbf30aa9cd28a20d65a6'
source = f'https://raw.githubusercontent.com/Stellarium/stellarium/{revision}/skycultures/'


def histories(layers, western_ids, modern_index):
    modern = urlopen(source+'modern/description.md').read().decode()
    sections = dict(re.findall(r'^##### (.+)\n\s*\n([^\n]+)', modern, re.M))
    translations = f'https://raw.githubusercontent.com/Stellarium/stellarium/{revision}/po/stellarium-skycultures-descriptions/zh_CN.po'
    prefix = 'Description of Modern constellation '
    with urlopen(translations) as stream:
        messages = read_po(stream)
    paragraphs = {comment.removeprefix(prefix): message.string.split('\n')[0]
                  for message in messages for comment in message.auto_comments
                  if comment.startswith(prefix)}
    western_zh = {}
    western = {}
    for obj in modern_index['constellations']:
        text = sections[obj['common_name']['english']]
        translated = paragraphs[obj['common_name']['english']]
        western_zh[obj['id'].split()[-1]] = re.sub(r'\s*\[#\d+\]|[_*]', '', translated).strip()
        western[obj['id'].split()[-1]] = re.sub(r'\s*\[#\d+\]|[_*]', '', text).strip()

    chinese = urlopen(source+'chinese/description.md').read().decode()
    table = chinese.split('### The list of Xingguans')[1].split('### Deep Space')[0]
    entries = []
    for row in table.splitlines():
        if not row.startswith('|<notr>'):
            continue
        name, pronunciation, gloss, primary, added = [
            re.sub('</?notr>', '', col).strip(' *') for col in row.split('|')[1:6]]
        if not primary:
            region, region_en = name, gloss
        elif primary != '/':
            entries.append((name.split('(')[0], region, region_en, primary))
    eastern = []
    eastern_zh = []
    regions = {
        '紫微垣': '紫微垣环绕北天极，象征天帝的宫室和内廷。',
        '太微垣': '太微垣象征天帝处理政务的朝廷，群臣与官员各有对应的星官。',
        '天市垣': '天市垣象征人间的市场，设有垣墙、店铺和度量器具。',
        '近南极星区': '明末，天文学家参照欧洲星图，在南天极附近增设了一批星官。'
    }
    stories = {
        '北斗': '四星为斗魁，三星为斗柄。古人观察斗柄在黄昏时的指向来辨别季节。',
        '织女': '织女一是这个星官中最亮的星。七夕传说中，织女与牛郎隔着银河相望，每年在鹊桥相会。',
        '河鼓': '河鼓象征银河边的战鼓，居中的河鼓二就是七夕传说中的牛郎星。',
        '勾陈': '勾陈一就是今天的北极星，位于北天极附近。'
    }
    for title, _, _ in layers[1]:
        native, gloss = title.split(' · ', 1)
        name, _, qualifier = native.partition('(')
        candidates = [e for e in entries if e[0] == name and
                      (not qualifier or qualifier == '附官)' or e[1] == qualifier.rstrip(')'))]
        assert len(candidates) == 1, (native, candidates)
        _, region, region_en, primary = candidates[0]
        note = f'Traditional Chinese charts group {name} ({gloss}) with the {region_en} ({region}). '
        if region == '紫微垣':
            note += 'This northern enclosure mapped the imperial residence and its household onto the circumpolar sky.'
        elif region == '太微垣':
            note += 'This enclosure depicted the emperor’s court, with ministers and officers among its stars.'
        elif region == '天市垣':
            note += 'Here the sky was imagined as a marketplace, complete with walls, stalls and measures for trade.'
        elif region.endswith('宿'):
            note += 'Star catalogues used the mansions to organize nearby figures. A mansion’s defining star also supplied a meridian for measuring positions.'
        else:
            note += 'Late Ming astronomers drew on European charts to extend the Chinese sky figures around the south celestial pole.'
        special = {
            '北斗': 'The four-star bowl and three-star handle form a ladle. As the Dipper turned around the pole, the direction of its handle helped mark the seasons.',
            '织女': 'In the Qixi story, the Weaver Girl is separated from the Cowherd by the celestial river, the Milky Way. Vega is her brightest star.',
            '河鼓': 'The name depicts a drum beside the celestial river. Its central star, Altair, is also the Cowherd in the Qixi story.',
            '勾陈': 'Its first star, 勾陈一, is Polaris. The figure belongs to the group of stars surrounding the celestial emperor.',
        }
        if name in special:
            note = special[name] + ' ' + note
        if primary.isdigit():
            note += f' The catalogue lists {primary} primary star' + ('s.' if primary != '1' else '.')
        eastern.append(note)
        context = regions.get(region, '古人以二十八宿划分天区，以各宿距星所在的赤经圈作为量度天体位置的起点。')
        count = f'星表列有{primary}颗正星。' if primary.isdigit() else ''
        eastern_zh.append(stories.get(name, '') + f'传统星图将{name}归入{region}。' + count + context)
    assert all(western_zh.values()) and len(western_zh) == 88
    return ([[western[i] for i in western_ids], eastern],
            [[western_zh[i] for i in western_ids], eastern_zh])


def identify(base, read, layers, points, modern_index, plotted):
    def key(p):
        return round(p[0] % 360, 4), p[1]

    vertices = {i for layer in layers for _, _, paths in layer for path in paths for i in path}
    wanted = vertices.union(i for i, _ in plotted)
    catalog = {key(x['geometry']['coordinates']): x for x in read('stars.8')}
    west, east = [json.load(urlopen(base+'data/'+name+'.json'))
                  for name in ['starnames', 'starnames.cn']]
    records = []
    for coord, i in points.items():
        if i not in wanted:
            continue
        row = catalog.get(key(coord))
        if row:
            hip, mag = row['id'], row['properties']['mag']
        else:
            # Guest House III, third vertex of Stellarium CON chinese 057.
            assert key(coord) == (15.1374, 65.1151), coord
            hip, mag = 4714, None
        w, e = west.get(str(hip), {}), east.get(str(hip), {})
        designation = ' '.join(filter(None, [w.get('desig'), w.get('c')]))
        western = w.get('name') or designation or f'HIP {hip}'
        chinese = e.get('name') or w.get('zh') or f'HIP {hip}'
        # Show the numbered Heart name on the chart and retain the older name.
        alternate = w.get('zh', '')
        if hip == 80763:
            chinese, alternate = alternate, chinese
        variants = [v['english'] for v in modern_index['common_names'].get(f'HIP {hip}', [])
                    if v.get('references') and v.get('english') and v['english'] != western
                    and (hip, v['english']) != (65378, 'Alcor')]
        search = [e.get('pinyin'), w.get('hd')]
        if w.get('flam') and w.get('c'):
            search.append(w['flam']+' '+w['c'])
        if hip == 80763:
            search.extend(['Xin Xiu Er', 'Alpha Scorpii'])
        records.append(dict(i=i, hip=hip, mag=mag, names=[western, chinese],
                            aliases=variants[:2], designation=designation, cnGloss=e.get('en',''), cnAlt=alternate,
                            search=[v for v in search if v and v!=designation]))
    assert len(records) == len({s["hip"] for s in records}) == len(wanted)
    return records
