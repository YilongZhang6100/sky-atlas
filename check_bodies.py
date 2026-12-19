"""Cross-check the interactive atlas against airless JPL Horizons observer ephemerides."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

with sync_playwright() as runner:
    browser = runner.chromium.launch()
    page = browser.new_page()
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.locator('#start').fill('2026-12-11T12:00')
    page.locator('#time-window button').first.click()
    bodies = page.evaluate('sky.bodies')
    browser.close()
ids = dict(Moon=301, Mercury=199, Venus=299, Mars=499, Jupiter=599,
           Saturn=699, Uranus=799, Neptune=899)
for body in bodies:
    name = body['names'][0]
    params = dict(format='text', COMMAND=ids[name], CENTER="'coord@399'",
                  COORD_TYPE="'GEODETIC'", SITE_COORD="'-71.4128,41.824,0'",
                  TLIST="'2461386.208333333'", QUANTITIES="'4,10'",
                  ANG_FORMAT="'DEG'", CSV_FORMAT="'YES'", APPARENT="'AIRLESS'")
    output = urlopen('https://ssd.jpl.nasa.gov/api/horizons.api?'+urlencode(params),
                     timeout=30).read().decode()
    row = output.split('$$SOE')[1].split('$$EOE')[0].strip().split(',')
    az, alt = map(float, row[3:5])
    calc_az, calc_alt = body['position']
    errors = abs((calc_az-az+180)%360-180), abs(calc_alt-alt)
    print(name, 'Horizons az/alt (deg)', az, alt, 'max error (deg)', round(max(errors), 4))
    assert max(errors) < .05 and (alt > 0) == (calc_alt > 0)
    if name == 'Moon':
        assert abs(body['illuminated']*100-float(row[5])) < .01
