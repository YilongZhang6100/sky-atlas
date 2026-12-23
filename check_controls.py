"""Reproduce the workshop sandbox and check the controls in a non-local time zone."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
policy = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads'


def serve(route):
    name = route.request.url.split('/')[-1].split('?')[0]
    if name == 'favicon.ico':
        return route.fulfill(status=204)
    route.fulfill(path=root / name, headers={'Content-Security-Policy': policy})


def test(browser, width):
    page = browser.new_page(viewport=dict(width=width,height=850), timezone_id='Asia/Shanghai')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('https://atlas.invalid/**',serve)
    page.goto('https://atlas.invalid/index.html')
    page.wait_for_function('milkyWay.ready()')
    page.click('#live')
    page.fill('#start','2026-12-11T12:00')
    page.click('#set-start')
    assert page.evaluate("!live && minute===0 && startMs===Date.UTC(2026,11,11,17)")
    assert 'Start set' in page.inner_text('#notice')
    assert page.evaluate('horizontal(points[beltStar])[1] < -49')
    page.click('#ground')
    # Read the actual drawn horizon, including when the heading changes.
    horizon = """()=>{
      const saved=ctx.lineTo,ys=[];
      ctx.lineTo=function(x,y){
        if(ctx.strokeStyle==='#c79f66'&&x>=0&&x<canvas.clientWidth)ys.push(y/canvas.clientHeight);
        saved.call(this,x,y);
      };
      draw();ctx.lineTo=saved;
      return [Math.min(...ys),Math.max(...ys)];
    }"""
    low,high = page.evaluate(horizon)
    assert .82 < low <= high < .84,(low,high)
    page.press('#map','ArrowLeft')
    assert page.evaluate('az===170 && alt===0')
    page.select_option('#language','zh')
    noon = page.locator('#map').screenshot()
    page.click('#play')
    page.fill('#start','2026-12-11T20:00')
    page.click('#set-start')
    assert page.evaluate('!animation && minute===0 && startMs===Date.UTC(2026,11,12,1)')
    assert page.evaluate('horizontal(points[beltStar])[1] > 20')
    assert '起始时间已设为' in page.inner_text('#notice')
    assert page.evaluate('az===170 && alt===0')
    assert page.locator('#map').screenshot()!=noon
    page.click('#reset')
    low,high = page.evaluate(horizon)
    assert abs(high+low-1)<.002 and high-low>.7
    page.fill('#start','2026-03-08T02:30')
    page.click('#set-start')
    assert '跳过' in page.inner_text('#notice')
    assert page.evaluate('startMs===Date.UTC(2026,11,12,1)')
    page.fill('#start','2026-03-08T03:30')
    page.press('#start','Enter')
    assert page.evaluate('startMs===Date.UTC(2026,2,8,7,30)')
    page.select_option('#city','custom')
    page.fill('#latitude','91')
    page.fill('#longitude','120.5')
    page.click('#apply-location')
    assert page.evaluate('observer.latitude!==91')
    page.fill('#latitude','30.5')
    page.click('#apply-location')
    assert page.evaluate('observer.latitude===30.5 && observer.longitude===120.5')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    page.close()
    print(browser.browser_type.name,browser.version,width,'passed')


with sync_playwright() as runner:
    for name in os.getenv('BROWSERS','chromium').split(','):
        browser = getattr(runner,name).launch(executable_path=os.getenv(name.upper()+'_BIN'))
        for width in [1280,390]:
            test(browser,width)
        browser.close()
