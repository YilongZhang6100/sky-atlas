// Equirectangular map. Canvas coordinates are CSS pixels, centered on the view.
const picker = el('locations');
const earth = el('earth');
const mapContext = earth.getContext('2d');
const land = new Path2D(geography.land);
const states = new Path2D(geography.states);
let centerLat, centerLon, magnification, candidate, gesture;
let markers = [], cityLabels = [], hoverCity;

function pixelsPerDegree(){
  return Math.min(earth.clientWidth/360,earth.clientHeight/180)*magnification;
}
function mapXY(lat,lon){
  const scale=pixelsPerDegree();
  return [earth.clientWidth/2+(lon-centerLon)*scale,earth.clientHeight/2+(centerLat-lat)*scale];
}
function coordinatesAt(x,y){
  const scale=pixelsPerDegree();
  return [centerLat-(y-earth.clientHeight/2)/scale,centerLon+(x-earth.clientWidth/2)/scale];
}
function drawWorld(){
  if(!picker.open)return;
  const w=earth.clientWidth,h=earth.clientHeight,d=devicePixelRatio;
  earth.width=Math.round(w*d);
  earth.height=Math.round(h*d);
  const g=mapContext,scale=pixelsPerDegree();
  g.scale(d,d);
  g.save();
  g.translate(...mapXY(0,0));
  g.scale(scale,scale);
  g.fillStyle='#102b41';
  g.fillRect(-180,-90,360,180);
  g.lineWidth=.6/scale;
  g.strokeStyle='#234156';
  g.beginPath();
  const step=magnification<4?30:5;
  for(let i=-180;i<=180;i+=step){g.moveTo(i,-90);g.lineTo(i,90);}
  for(let i=-90;i<=90;i+=step){g.moveTo(-180,i);g.lineTo(180,i);}
  g.stroke();
  g.fillStyle='#385962';g.fill(land,'evenodd');
  g.strokeStyle='#74949a';g.stroke(land);
  if(magnification>=3){g.strokeStyle='#67858c';g.stroke(states);}
  g.restore();

  markers=cities.map(city=>({city,xy:mapXY(city[1],city[2])}))
    .filter(({xy:[x,y]})=>x>=0&&x<=w&&y>=0&&y<=h);
  if(candidate[0]==='Custom location')markers.push({city:candidate,xy:mapXY(candidate[1],candidate[2])});
  const priority=city=>city===hoverCity?3:city===candidate?2:
    ['Atlanta','Seattle','Los Angeles','Chicago','New York','Dallas','Miami','Beijing','Shanghai','Guangzhou','Chengdu','Urumqi','Tokyo','Delhi','London','Sydney'].includes(city[0])?1:0;
  markers.sort((a,b)=>priority(b.city)-priority(a.city));
  for(const {city,xy} of [...markers].reverse()){
    const highlight=city===candidate||city===hoverCity;
    g.beginPath();g.arc(...xy,highlight?5:3,0,2*Math.PI);
    g.fillStyle=highlight?'#ffce7f':'#b1e7d6';
    g.fill();g.strokeStyle='#092135';g.lineWidth=1.2;g.stroke();
    if(city===candidate){
      g.beginPath();g.arc(...xy,8,0,2*Math.PI);g.strokeStyle='#ffce7f';g.stroke();
    }
  }
  cityLabels=[];
  for(const {city,xy:[x,y]} of markers){
    const important=priority(city)>=2;
    const name=cityName(city[0]);
    g.font=important?'bold 14px system-ui':'12px system-ui';
    const length=g.measureText(name).width;
    const left=x+length+12>w?x-length-10:x+9;
    const baseline=Math.min(h-5,Math.max(y+4,15));
    if(cityLabels.some(label=>left<label.right+6&&left+length>label.left-6&&
        Math.abs(label.baseline-baseline)<17))continue;
    if(!important&&markers.some(({xy:[a,b]})=>a>left-4&&a<left+length+4&&Math.abs(b-baseline+5)<10))continue;
    g.lineWidth=3;g.strokeStyle='#102434';g.strokeText(name,left,baseline);
    g.fillStyle=important?'#ffda9c':'#e2eeef';g.fillText(name,left,baseline);
    cityLabels.push({city,left,right:left+length,baseline});
  }
  el('earth-out').disabled=magnification===1;
  el('earth-in').disabled=magnification===64;
}

function viewMap(lat,lon,zoom){
  magnification=Math.max(1,Math.min(64,zoom));
  const scale=pixelsPerDegree();
  const limitLon=Math.max(0,180-earth.clientWidth/2/scale);
  const limitLat=Math.max(0,90-earth.clientHeight/2/scale);
  centerLat=Math.max(-limitLat,Math.min(limitLat,lat));
  centerLon=Math.max(-limitLon,Math.min(limitLon,lon));
  hoverCity=null;
  drawWorld();
}
function zoomMap(factor,x=earth.clientWidth/2,y=earth.clientHeight/2){
  const [lat,lon]=coordinatesAt(x,y);
  const next=Math.max(1,Math.min(64,magnification*factor));
  const ratio=magnification/next;
  viewMap(lat+(centerLat-lat)*ratio,lon+(centerLon-lon)*ratio,next);
}
function preview(city){
  candidate=city;
  const [name,lat,lon,zone]=city;
  el('choice').textContent=cityName(name);
  el('choice-info').textContent=lat.toFixed(3)+'°, '+lon.toFixed(3)+'° · '+zone.replaceAll('_',' ');
  drawWorld();
}
function citiesNear(x,y){
  const near=markers.filter(m=>m.city[0]!=='Custom location')
    .map(m=>({city:m.city,distance:Math.hypot(x-m.xy[0],y-m.xy[1])}))
    .filter(m=>m.distance<=15).sort((a,b)=>a.distance-b.distance);
  const label=cityLabels.find(l=>x>=l.left&&x<=l.right&&y>=l.baseline-12&&y<=l.baseline+3);
  if(label&&label.city[0]!=='Custom location'&&(!near.length||near[0].distance>6)){
    return [{city:label.city},...near.filter(m=>m.city!==label.city)];
  }
  return near;
}
function pointAt(x,y){
  const [lat,lon]=coordinatesAt(x,y);
  if(Math.abs(lat)>90||Math.abs(lon)>180)return;
  const nearby=citiesNear(x,y);
  const exact=['Custom location',+lat.toFixed(5),+lon.toFixed(5),'UTC'];
  const options=el('nearby');
  options.replaceChildren();
  if(nearby.length){
    for(const city of [...nearby.slice(0,6).map(m=>m.city),exact]){
      const button=document.createElement('button');
      button.textContent=city===exact?tr('Exact point','精确坐标'):cityName(city[0]);
      button.onclick=()=>preview(city);
      options.append(button);
    }
  }
  hoverCity=null;
  preview(nearby[0]?.city??exact);
}

el('open-map').onclick=()=>{
  if(animation)pauseTime();
  picker.showModal();
  el('nearby').replaceChildren();
  candidate=cities.find(city=>city[0]===el('city').value)??
    ['Custom location',observer.latitude,observer.longitude,'UTC'];
  viewMap(0,0,1);
  preview(candidate);
};
el('close-map').onclick=()=>picker.close();
el('use-location').onclick=()=>{
  changeLocation(candidate);
  picker.close();
};
el('world-view').onclick=()=>viewMap(0,0,1);
el('china-view').onclick=()=>viewMap(35,105,4.3);
el('us-view').onclick=()=>viewMap(38,-96,5.3);
el('earth-in').onclick=()=>zoomMap(2);
el('earth-out').onclick=()=>zoomMap(.5);
earth.onwheel=e=>{
  e.preventDefault();
  zoomMap(e.deltaY<0?1.4:1/1.4,e.offsetX,e.offsetY);
};
earth.onpointerdown=e=>{
  earth.setPointerCapture(e.pointerId);
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lat:centerLat,lon:centerLon};
};
earth.onpointermove=e=>{
  if(!gesture){
    const next=citiesNear(e.offsetX,e.offsetY)[0]?.city;
    if(hoverCity!==next){hoverCity=next;drawWorld();}
    return;
  }
  if(gesture.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  if(!gesture.dragging&&Math.hypot(dx,dy)<5)return;
  gesture.dragging=true;
  earth.classList.add('dragging');
  viewMap(gesture.lat+dy/pixelsPerDegree(),gesture.lon-dx/pixelsPerDegree(),magnification);
};
earth.onpointerup=e=>{
  if(gesture?.id===e.pointerId&&!gesture.dragging)pointAt(e.offsetX,e.offsetY);
};
earth.onlostpointercapture=e=>{
  if(gesture?.id===e.pointerId){gesture=null;earth.classList.remove('dragging');}
};
earth.onpointerleave=()=>{hoverCity=null;drawWorld();};
new ResizeObserver(()=>{if(picker.open)viewMap(centerLat,centerLon,magnification);}).observe(earth);
