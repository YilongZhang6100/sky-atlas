"""Exercise map selection and second-by-second sky motion with Chromium's test clock."""
from datetime import datetime, timezone
from pathlib import Path

import astropy.units as u
from astropy.coordinates import AltAz, EarthLocation, SkyCoord
from astropy.time import Time
from astropy.utils import iers
from playwright.sync_api import sync_playwright

iers.conf.auto_download = False
epoch = datetime(2026, 12, 11, 17, 0, 24, tzinfo=timezone.utc)


def check_sky(page):
    instant = page.evaluate('Date.now()')
    shown = page.evaluate('startMs+minute*minuteMs')
    assert 0 <= instant-shown < 1000
    frame = AltAz(obstime=Time(instant/1000,format='unix'),
                  location=EarthLocation.from_geodetic(-84.388*u.deg,33.749*u.deg))
    expected = SkyCoord(84.0534*u.deg,-1.2019*u.deg).transform_to(frame)
    az,alt = page.evaluate('horizontal(points[beltStar])')
    actual = SkyCoord(az=az*u.deg,alt=alt*u.deg,frame=frame)
    assert actual.separation(expected).deg < .003
    # Compare directions on the fixed local sky without transforming between epochs.
    return SkyCoord(az*u.deg,alt*u.deg,frame="altaz")


with sync_playwright() as runner:
    browser = runner.chromium.launch()
    for width in [1280,390]:
        page = browser.new_page(viewport=dict(width=width,height=900),has_touch=width<500)
        errors = []
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.clock.install(time=epoch)
        page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
        if width==1280:
            names = page.evaluate('cities.map(c=>c[0])')
            assert len(names)==len(set(names))==61
            for name in names:
                page.select_option('#city',name)
                assert page.inner_text('#place')==name
                assert page.evaluate('points.every(v=>v.every(Number.isFinite))')
        page.clock.pause_at(datetime(2026,12,11,17,0,50,tzinfo=timezone.utc))
        page.click('#live')
        page.click('#open-map')
        page.click('#us-view')
        earth = page.locator('#earth')
        x,y = page.evaluate("mapXY(33.749,-84.388)")
        if width<500:
            earth.tap(position=dict(x=x,y=y))
        else:
            earth.click(position=dict(x=x,y=y))
        assert page.inner_text('#choice')=='Atlanta'
        page.click('#use-location')
        assert page.input_value('#city')=='Atlanta'
        assert page.locator('#live').get_attribute('aria-pressed')=='true'
        initial = check_sky(page)
        page.clock.run_for(1000)
        second = check_sky(page)
        assert .003 < initial.separation(second).deg < .005
        page.clock.fast_forward(3599000)
        hour = check_sky(page)
        print(width, 'Alnilam motion over 1 hour:',initial.separation(hour).deg,'degrees')
        assert 15.02 < initial.separation(hour).deg < 15.06
        page.clock.fast_forward(86400000)
        check_sky(page)
        page.click('#live')
        paused = page.inner_text('#stamp')
        page.clock.fast_forward(10000)
        assert page.inner_text('#stamp')==paused
        page.click('#open-map')
        page.click('#world-view')
        x,y = page.evaluate('mapXY(0,-30)')
        earth.click(position=dict(x=x,y=y))
        page.click('#use-location')
        assert page.input_value('#city')=='custom'
        assert page.inner_text('#zone')=='UTC'
        assert abs(float(page.input_value('#longitude'))+30)<1.1
        page.click('#open-map')
        page.click('#earth-in')
        assert page.evaluate('magnification===2')
        page.keyboard.press('Escape')
        assert page.input_value('#city')=='custom'
        page.click('#live')
        page.click('#play')
        assert page.evaluate('!live && animation!==0')
        page.click('#live')
        assert page.evaluate('live && animation===0')
        page.locator('#time').fill('660')
        assert page.evaluate('!live && minute===660')
        assert not errors,errors
        page.close()
