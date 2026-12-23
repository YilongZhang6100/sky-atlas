"""Check actual sky labels, pointer selection and background projection in Chromium."""
from pathlib import Path
import numpy as np
import astropy.units as u
from astropy.coordinates import SkyCoord, EarthLocation, AltAz
from astropy.time import Time
from astropy.utils import iers

iers.conf.auto_download = False
from playwright.sync_api import sync_playwright

# Capture canvas operations, leaving the rendered chart intact.
inspect_chart = """()=>{
  const text=ctx.fillText,arc=ctx.arc,blit=ctx.drawImage;
  const labels=[],radii=[];
  let background=null;
  ctx.fillText=function(s,x,y){
    if(this.fillStyle==='#f0d9a7'||this.fillStyle==='#ffda8f')labels.push([s,this.font]);
    text.call(this,s,x,y);
  };
  ctx.arc=function(x,y,r,...args){
    if(r>=5)radii.push(r);
    arc.call(this,x,y,r,...args);
  };
  ctx.drawImage=function(surface,...args){
    const {width:w,height:h}=surface, g=surface.getContext('2d');
    const pixels=g.getImageData(0,0,w,h).data;
    let below=0,above=0,light=0;
    for(let i=3;i<pixels.length;i+=4){
      if(pixels[i]>0){
        if(i>4*w*h*.835)below++;
        else above++;
        light+=pixels[i];
      }
    }
    // Sample the background alone, independently of the overlaid stars.
    const grid=[];
    for(let y=6;y<h;y+=11)for(let x=6;x<w;x+=11){
      grid.push([x+.5,y+.5,pixels[4*(y*w+x)+3]]);
    }
    background={below,above,light,w,h,grid};
    blit.call(this,surface,...args);
  };
  draw();
  ctx.fillText=text;ctx.arc=arc;ctx.drawImage=blit;
  return {labels,radii,background};
}"""

def check_plane(background, utc):
    # For a ground view facing south, measure contrast along Astropy's
    # galactic equator against two strips 30-40 degrees to either side.
    w,h=background['w'],background['h']
    x,y,alpha=np.asarray(background['grid']).T
    x=(x-w/2)/(.445*min(w,h))
    y=(.83*h-y)/(.445*min(w,h))
    z=(1-x*x-y*y)/2
    keep=y>0
    az=np.arctan2(-x,-z)
    alt=np.arcsin(y/(1-z))
    local=AltAz(location=EarthLocation.from_geodetic(-71.4128*u.deg,41.824*u.deg),obstime=Time(utc))
    sky=SkyCoord(az=az[keep]*u.rad,alt=alt[keep]*u.rad,frame=local)
    latitude=abs(sky.galactic.b.deg)
    intensity=alpha[keep]
    plane=intensity[latitude<5].mean()
    outer=intensity[(latitude>30)&(latitude<40)].mean()
    print('Mean alpha in and outside the plane',round(plane,1),round(outer,1))
    assert plane>3*outer


with sync_playwright() as runner:
    browser = runner.chromium.launch()
    for width in (1370,390):
        page = browser.new_page(viewport=dict(width=width,height=900),has_touch=width<500)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
        page.wait_for_function('milkyWay.ready()')
        page.fill('#start','2026-12-23T02:26')
        page.click('#set-start')
        chart=page.locator('#map')

        def click_star(anonymous):
            x,y,hip,name=page.evaluate("""anonymous=>{
              const [[x,y],s]=hitStars.find(([[x,y],s])=>
                x>50&&y>40&&x<canvas.clientWidth-50&&y<canvas.clientHeight-30&&
                (anonymous?s.names.every(n=>n.startsWith('HIP ')):!s.names[layer].startsWith('HIP '))&&
                hitStars.every(([[a,b],t])=>s===t||Math.hypot(x-a,y-b)>5)&&
                hitBodies.every(([[a,b]])=>Math.hypot(x-a,y-b)>10));
              return [x,y,s.hip,s.names[layer]];
            }""",anonymous)
            (chart.tap if width<500 else chart.click)(position=dict(x=x,y=y))
            assert page.evaluate('byPoint.get(starId)?.hip')==hip
            result=page.evaluate(inspect_chart)
            assert 5 in result['radii'] and 11 in result['radii']
            picked=[s for s,font in result['labels'] if '17px' in font]
            assert picked==([] if anonymous and tradition=='chinese' else [name]),picked
            return result

        for tradition in ['chinese','western']:
            page.click('#reset')
            page.click('#'+tradition)
            page.click('#ground')
            page.evaluate('zoom=5;draw()')
            result=page.evaluate(inspect_chart)
            names=[name for name,_ in result['labels']]
            print(width,tradition,len(names),'star labels at 5x')
            assert names and not any(name.startswith('HIP ') for name in names)
            assert result['background']['below']==0 and result['background']['above']>100
            if tradition=='chinese':
                assert all(any('\u4e00'<=c<='\u9fff' for c in name) for name in names)
            click_star(False)
            click_star(True)
            page.uncheck('#star-labels')
            assert not page.evaluate(inspect_chart)['labels']
            page.check('#star-labels')

        page.click('#reset')
        page.click('#ground')
        page.fill('#start','2026-07-16T23:30')
        page.click('#set-start')
        centre=page.evaluate(inspect_chart)['background']
        page.fill('#time','360')
        later=page.evaluate(inspect_chart)['background']
        check_plane(centre,'2026-07-17T03:30:00')
        check_plane(later,'2026-07-17T09:30:00')
        assert centre['light']!=later['light'] and centre['below']==later['below']==0
        page.uncheck('#galaxy')
        assert page.evaluate(inspect_chart)['background'] is None
        assert not errors,errors
        page.close()
