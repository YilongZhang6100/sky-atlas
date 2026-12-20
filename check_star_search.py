"""Exercise star lookup across cultures, the horizon and the 24-hour window."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as runner:
    browser = runner.chromium.launch()
    for width in (1280,390):
        page = browser.new_page(viewport={'width':width,'height':900},has_touch=width<500)
        errors = []
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.set_default_timeout(6000)
        page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
        page.fill('#start','2026-12-19T23:17')
        page.click('#set-start')
        assert page.evaluate('sky.stars.every(([i]) => byPoint.has(i))')
        assert page.evaluate('sky.members.length===5144 && new Set(sky.members.map(s=>s.hip)).size===5144')
        def check_menu():
            assert page.evaluate("""()=>{
              const rows=Array.from(el('star').options,o=>o.value);
              return new Set(rows).size===5145 && rows.length===5145;
            }""")
        check_menu()
        for query,hip in [('anTaRe',80763),('心宿二',80763),('大火',80763),('α Sco',80763),
                          ('alpha scorpii',80763),('HIP 80763',80763),('HD 148478',80763),
                          ('参宿四',27989),('Regulus',49669),('天狼星',32349),
                          ('角宿一',65474),('辅',65477),('Keid',19849),('织女一',91262)]:
            assert page.evaluate('q=>findStars(q)[0]?.hip',query)==hip,query
        page.fill('#star-search','心宿二')
        assert 'below' in page.inner_text('#star-results')
        page.press('#star-search','Enter')
        assert page.inner_text('#object')=='Antares'
        assert page.evaluate('minute===0 && horizontal(points[starId])[1]<-70')
        assert 'daylight' in page.inner_text('#star-peak')
        check_menu()
        page.click('#chinese')
        assert page.inner_text('#object')=='心宿二'
        page.select_option('#language','zh')
        assert '白天' in page.inner_text('#star-peak')
        page.click('#star-peak')
        az,alt=page.evaluate('horizontal(points[starId])')
        assert abs(az-180)<.2 and 21<alt<22,(az,alt)
        print(width,'Providence Antares transit',page.inner_text('#stamp'),az,alt)
        assert page.locator('#star-peak').is_hidden()
        assert page.evaluate('hitStars.some(([p,s])=>s.i===starId)')
        assert page.evaluate('''()=>{
          const text=ctx.fillText, labels=[];
          ctx.fillText=function(s,...args){labels.push(s);text.call(this,s,...args);};
          draw();ctx.fillText=text;return labels.includes('心宿二');
        }''')
        check_menu()
        page.fill('#star-search','antare')
        assert '心宿二' in page.inner_text('#star-results')
        page.click('#star-results button')
        assert page.inner_text('#object')=='心宿二'
        page.fill('#star-search','Canopus')
        page.press('#star-search','Enter')
        assert page.locator('#star-peak').is_hidden()
        assert '不升起' in page.inner_text('#lesson')
        page.fill('#star-search','no_such_star')
        assert '没有匹配' in page.inner_text('#match-count')
        page.press('#star-search','Escape')
        assert page.locator('#search-panel').is_hidden()
        page.select_option('#language','en')
        page.click('#western')
        page.fill('#star-search','心宿')
        page.press('#star-search','ArrowDown')
        page.press('#star-results button:first-child','Enter')
        check_menu()
        page.select_option('#city','Sydney')
        page.fill('#start','2026-07-01T21:00')
        page.click('#set-start')
        page.fill('#star-search','大火')
        page.click('#star-results button:first-child')
        assert page.evaluate('byPoint.get(starId).hip===80763 && points[starId][2]>0 && minute===0')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors
        page.close()
