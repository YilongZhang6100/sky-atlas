"""Check the rendered clock against independent Astropy evaluations and exercise playback."""
from pathlib import Path
import numpy as np
import astropy.units as u
from astropy.coordinates import AltAz, EarthLocation, SkyCoord, get_body, get_sun
from astropy.time import Time
from astropy.utils import iers
from playwright.sync_api import sync_playwright

iers.conf.auto_download = False
start = Time('2026-12-11T17:00:00')
site = EarthLocation.from_geodetic(-71.4128*u.deg, 41.824*u.deg)
with sync_playwright() as runner:
    browser = runner.chromium.launch()
    for width in [1280, 390]:
        page = browser.new_page(viewport={'width':width, 'height':900})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
        page.locator('#start').fill('2026-12-11T12:00')
        page.locator('#time-window button').first.click()
        def scrub(t):
            page.locator('#time').fill(str(t))
        orion = page.locator('#fig option', has_text='Orion')
        assert not orion.count()
        for minutes in [0, 360, 570, 720, 1080, 1440]:
            scrub(minutes)
            frame = AltAz(location=site, obstime=start + minutes*u.min)
            # Alnilam, Polaris, Antares: test altitude and angular position
            # across both halves of the sky, including circumpolar motion.
            for hip, ra, dec in [(26311,84.0534,-1.2019),(11767,37.9546,89.2641),
                                  (80763,247.3519,-26.4320)]:
                expected = SkyCoord(ra*u.deg, dec*u.deg).transform_to(frame)
                a,h = page.evaluate('hip=>horizontal(points[sky.members.find(s=>s.hip===hip).i])',hip)
                actual = SkyCoord(az=a*u.deg, alt=h*u.deg, frame=frame)
                assert actual.separation(expected).deg < .003
                if hip == 26311:
                    print(width, minutes, 'Belt altitude', round(h,2))
            for name, position in page.evaluate(
                    "[['Sun',sky.sun],...sky.bodies.map(b=>[b.names[0],b.position])]"):
                coord = (get_sun(frame.obstime) if name=='Sun' else
                         get_body(name.lower(),frame.obstime,site))
                a,h = position
                local = SkyCoord(az=a*u.deg,alt=h*u.deg,frame=frame)
                error=local.separation(coord.transform_to(frame)).deg
                assert error < .015, (name,error)
            # A rim tick must lie on the same ICRS meridian as its defining star.
            ticks = page.evaluate("sky.mansions.map(m=>m.edge)")
            ra = SkyCoord(az=ticks*u.deg, alt=np.zeros(28)*u.deg, frame=frame).icrs.ra.deg
            if minutes == 0:
                initial_ra = ra
            assert np.max(np.abs((ra-initial_ra+180)%360-180)) < .04
            if minutes == 720:
                assert orion.count()
                page.select_option('#fig', label='Orion')
                page.click('#reset')
        page.click('#play');page.wait_for_timeout(450);page.click('#play')
        paused = int(page.locator('#time').input_value())
        assert 0 < paused < 60
        page.wait_for_timeout(150)
        assert int(page.locator('#time').input_value()) == paused
        page.click('#chinese');scrub(720)
        assert page.evaluate('sky.mansions.every(m=>Number.isFinite(m.rim))')
        assert page.locator('#stamp').inner_text().startswith('Dec 12')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        def set_start(value):
            page.locator('#start').fill(value)
            page.locator('#time-window button').first.click()

        def site_check(latitude, longitude):
            instant = page.evaluate('new Date(startMs+minute*minuteMs).toISOString()')
            location = EarthLocation.from_geodetic(longitude*u.deg,latitude*u.deg)
            frame = AltAz(location=location,obstime=Time(instant[:-1]))
            a,h = page.evaluate('horizontal(points[beltStar])')
            belt = SkyCoord(84.0534*u.deg,-1.2019*u.deg).transform_to(frame)
            error = SkyCoord(az=a*u.deg,alt=h*u.deg,frame=frame).separation(belt).deg
            assert error < .003, (latitude,longitude,error)
            moon = get_body('moon',frame.obstime,location).transform_to(frame)
            a,h = page.evaluate('sky.bodies[0].position')
            assert moon.separation(SkyCoord(az=a*u.deg,alt=h*u.deg,frame=frame)).deg < .01
            return instant

        for name,latitude,longitude in [('Atlanta',33.749,-84.388),('Beijing',39.9042,116.4074),
                                        ('Sydney',-33.8688,151.2093)]:
            page.select_option('#city',name)
            assert site_check(latitude,longitude).startswith('2026-12-12T05:00')
        page.select_option('#city','custom')
        assert page.locator('#zone').inner_text()=='UTC'
        for lat,lon in [(0,0),(-90,-180),(90,180),(-26.5,28.3)]:
            page.fill('#latitude',str(lat))
            page.fill('#longitude',str(lon))
            page.click('#custom button')
            site_check(lat,lon)
        page.fill('#latitude','91')
        assert not page.locator('#latitude').evaluate('input=>input.checkValidity()')
        page.select_option('#city','Atlanta')
        set_start('2026-03-08T02:30')
        assert not page.locator('#start').evaluate('input=>input.checkValidity()')
        set_start('2026-03-08T01:30')
        scrub(1440)
        assert '2:30 AM' in page.inner_text('#stamp')
        set_start('2026-11-01T01:30')
        assert 'Repeated' in page.inner_text('#notice')
        page.select_option('#city','Dallas')
        set_start('2024-04-08T10:00')
        page.click('#peak')
        assert page.inner_text('#event')=='日全食'
        assert page.locator('#discs').is_visible()
        assert page.locator('#ecliptic').is_visible()
        assert '黄道' in page.inner_text('#ecliptic-name')
        assert page.evaluate("""()=>{
          const labels=[];
          const original=ctx.fillText;
          ctx.fillText=function(name,...args){labels.push(name);original.call(this,name,...args)};
          draw();ctx.fillText=original;
          return labels.includes('太阳')&&!labels.includes('Sun');
        }""")
        page.uncheck('#ecliptic')
        before=page.locator('#map').screenshot()
        page.check('#ecliptic')
        assert before!=page.locator('#map').screenshot()
        page.select_option('#city','Providence')
        set_start('2025-03-13T18:00')
        page.click('#peak')
        assert page.inner_text('#event')=='月全食'
        page.click('#now')
        assert page.evaluate('minute===0 && Math.abs(Date.now()-startMs)<61000')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors, errors
        page.close()
