const el=id=>document.getElementById(id), canvas=el('map'), ctx=canvas.getContext('2d');
const rad=Math.PI/180;
function vector([az,alt]){
  const a=az*rad,h=alt*rad;
  return [Math.sin(a)*Math.cos(h),Math.cos(a)*Math.cos(h),Math.sin(h)];
}
function equatorial(ra,dec){
  const radius=Math.cos(dec*rad);
  return [radius*Math.cos(ra*rad),radius*Math.sin(ra*rad),Math.sin(dec*rad)];
}
const basePoints=sky.points.map(([ra,dec])=>equatorial(ra,dec));
const baseMeridians=sky.mansions.map(m=>Array.from({length:181},(_,i)=>equatorial(m.ra,i-90)));
const zodiac=Array.from({length:361},(_,i)=>equatorial(i,0));
sky.bodies=[['Moon','月亮'],['Mercury','水星'],['Venus','金星'],['Mars','火星'],
  ['Jupiter','木星'],['Saturn','土星'],['Uranus','天王星'],['Neptune','海王星']].map(names=>({names}));
let points=[],minute=0,rotation,baseEcliptic,eclipse;
function transform(matrix,[x,y,z]){
  return [0,1,2].map(i=>matrix[0][i]*x+matrix[1][i]*y+matrix[2][i]*z);
}
function rotate([x,y,z]){
  // Astronomy Engine's horizontal axes are north, west, up. Canvas uses east, north, up.
  const [a,b,c]=rotation;
  return [-(a[1]*x+b[1]*y+c[1]*z),a[0]*x+b[0]*y+c[0]*z,a[2]*x+b[2]*y+c[2]*z];
}
function bodyPosition(name,date){
  const eq=Astronomy.Equator(name,date,observer,true,true);
  const hor=Astronomy.Horizon(date,observer,eq.ra,eq.dec);
  return {altitude:hor.altitude,position:[hor.azimuth,hor.altitude],distance:eq.dist};
}
function calculateSky(date){
  const t=Astronomy.MakeTime(date);
  rotation=Astronomy.Rotation_EQJ_HOR(t,observer).rot;
  const earth=Astronomy.BaryState('Earth',t);
  const velocity=[earth.vx,earth.vy,earth.vz].map(v=>v/Astronomy.C_AUDAY);
  points=basePoints.map(([x,y,z])=>{
    // First-order annual aberration, applied before the change of frame.
    x+=velocity[0];y+=velocity[1];z+=velocity[2];
    const length=Math.sqrt(x*x+y*y+z*z);
    return rotate([x/length,y/length,z/length]);
  });
  const eclipticRotation=Astronomy.Rotation_ECT_EQJ(t).rot;
  baseEcliptic=zodiac.map(v=>transform(eclipticRotation,v));
  const sun=bodyPosition('Sun',t);
  sky.sun=sun.position;
  for(const body of sky.bodies){
    const local=bodyPosition(body.names[0],t);
    body.position=local.position;
    if(body.names[0]==='Moon'){
      const cosElongation=dot(vector(sky.sun),vector(body.position));
      const ratio=local.distance/sun.distance;
      const cosPhase=(ratio-cosElongation)/Math.sqrt(1+ratio*ratio-2*ratio*cosElongation);
      body.illuminated=(1+cosPhase)/2;
      body.radiusRatio=(1737.4/695700)*sun.distance/local.distance;
      body.sunRadius=Math.asin(695700/(sun.distance*Astronomy.KM_PER_AU));
    }
  }
  eclipse=eclipseAt(date.getTime());
  el('event').textContent=eclipse?.[layer||chineseUI?1:0]??'';
  drawEclipse();
}
function drawEclipse(){
  const inset=el('discs');
  inset.hidden=!(eclipse&&solarEvent);
  if(inset.hidden)return;
  const moon=sky.bodies[0],v=vector(moon.position);
  const [a,h]=sky.sun;
  const scale=46/moon.sunRadius;
  const x=dot(v,vector([a+90,0]))*scale;
  const y=-dot(v,vector([a,h+90]))*scale;
  const g=inset.getContext('2d');
  g.clearRect(0,0,inset.width,inset.height);
  g.beginPath();g.arc(90,60,46,0,2*Math.PI);
  g.fillStyle='#ffca69';g.fill();
  g.save();g.clip();
  g.beginPath();g.arc(90+x,60+y,46*moon.radiusRatio,0,2*Math.PI);
  g.fillStyle='#071421';g.fill();g.restore();
  g.beginPath();g.arc(90,60,46,0,2*Math.PI);
  g.strokeStyle='#ffdfa6';g.lineWidth=1.4;g.stroke();
}
function horizontal(v){
  return [(Math.atan2(v[0],v[1])/rad+360)%360,Math.asin(Math.max(-1,Math.min(1,v[2])))/rad];
}
function horizonAz(equator,pole){
  // Select the intersection on the half-meridian containing the defining star.
  const sign=pole[2]>=0?1:-1;
  return Math.atan2(sign*(equator[0]*pole[2]-pole[0]*equator[2]),
                    sign*(equator[1]*pole[2]-pole[1]*equator[2]))/rad;
}
function horizonIntersection(a,b){
  const t=a[2]/(a[2]-b[2]),x=a[0]+t*(b[0]-a[0]),y=a[1]+t*(b[1]-a[1]);
  const r=Math.hypot(x,y);
  return [x/r,y/r,0];
}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
let az=180,alt=90,zoom=1,layer=0,selected=-1,drag=null;
const memberships=sky.layers.map(figures=>{
  const map=new Map();
  figures.forEach(([, , paths],f)=>{
    for(const i of new Set(paths.flat())){
      if(!map.has(i))map.set(i,[]);
      map.get(i).push(f);
    }
  });
  return map;
});
const byPoint=new Map(sky.members.map(star=>[star.i,star]));
const sortedMembers=[...sky.members]
  .sort((a,b)=>(a.mag??10)-(b.mag??10));
const plotted=new Set(sky.stars.map(([i])=>i));
let visibleMembers=[];
const extraStars=sortedMembers.filter(s=>!plotted.has(s.i));
const cultureSource='https://github.com/Stellarium/stellarium/blob/082db163f5a5339d1c69dbf30aa9cd28a20d65a6/skycultures/';
let starId=-1, hitStars=[];
let selectedBody=-1,hitBodies=[];
function setBody(i,focus=false){
  selectedBody=i;
  el('body').value=i;
  const body=sky.bodies[i];
  if(body){
    const [a,h]=body.position;
    el('body-info').textContent=body.names[layer||chineseUI?1:0]+' · '+Math.abs(h).toFixed(1)+'° '+
      (h<0?tr('below the horizon','地平线以下'):tr('above the horizon','地平线以上'))+tr(' · azimuth ',' · 方位角 ')+a.toFixed(1)+'°'+
      (body.illuminated===undefined?'':' · '+Math.round(body.illuminated*100)+tr('% illuminated','% 亮面'));
    if(focus&&h>=0){az=a;alt=h;zoom=2.3;el('planets').checked=true;}
  }else{
    el('body-info').textContent='';
  }
}
function bodyMenu(){
  el('body').replaceChildren(new Option(tr('Find the Moon or a planet…','查找月球或行星…'),-1));
  sky.bodies.forEach((b,i)=>el('body').add(new Option(b.names[layer||chineseUI?1:0]+
    (b.position[1]<0?tr(' · below horizon',' · 地平线以下'):''),i)));
  setBody(selectedBody);
}
function historyCard(title,history){
  el('object').textContent=title;
  el('history').textContent=history;
  el('source').hidden=!history;
  el('source').href=cultureSource+(layer?'chinese':'modern')+'/description.md';
}
function altitudeText(v){
  const h=horizontal(v)[1];
  if(chineseUI)return (h<0?'地平线下方':'地平线上方')+Math.abs(h).toFixed(1)+'°';
  return Math.abs(h).toFixed(1)+'° '+(h<0?'below':'above')+' the horizon';
}
function starPosition(s){
  const identifier=s.designation||'HIP '+s.hip;
  const info=layer?[s.cnAlt,s.names[0],identifier]:[s.names[1],s.cnAlt,identifier];
  el('lesson').textContent=[...new Set(info.filter(x=>x&&x!==s.names[layer])),
    altitudeText(points[s.i])].join(' · ');
  showTransit(s);
}
function showStar(id,focus){
  if(id<0){choose(selected,false);return;}
  setBody(-1);
  const s=byPoint.get(id), owners=memberships[layer].get(id)||[];
  starId=id;
  selected=owners.includes(selected)?selected:(owners[0]??-1);
  figureMenu();starMenu();
  if(focus&&points[id][2]>0){[az,alt]=horizontal(points[id]);zoom=3.2;}
  starPosition(s);
  let intro='';
  if(s.hip===80763){
    intro=tr('Antares is the red star at the heart of Scorpius. In the Chinese sky it is the middle of the three stars of 心宿, also called 大火 (Great Fire).',
             '心宿二又名大火，是心宿三星中间的红色恒星。在西方星图中，它位于天蝎座的心脏。');
  }else if(chineseUI){
    intro=starIntroZh(s);
  }else if(s.hip===11767){
    intro=layer?'勾陈一 identifies this as the first star of 勾陈, the Curved Array in the Purple Forbidden Enclosure. 北极星 describes its position near the north celestial pole.':
      'Polaris marks the end of the Little Dipper’s handle. Northern navigators used it to find north, and its height above the horizon approximates the observer’s latitude.';
  }else if(layer&&[91262,97649].includes(s.hip)){
    intro='In the Qixi story, Vega is the Weaver Girl and Altair the Cowherd. The Milky Way separates them until their annual reunion.';
  }else if(layer&&s.cnGloss){
    intro='The Chinese catalogue records '+s.names[1]+' as “'+s.cnGloss+'”.';
  }else if(!layer&&s.designation){
    intro=s.names[0]+' is catalogued as '+s.designation+'. The abbreviated constellation name places the star in the Western atlas.';
  }
  if(!chineseUI&&!layer&&s.aliases.length)intro+=' Other recorded names include '+s.aliases.join(' and ')+'.';
  const mansion=sky.mansions[s.mansion].name+'宿';
  const history=owners.length?historyFor(layer,selected):layer?
    tr('Its right ascension places it in '+mansion+', one of the 28 sectors used to measure positions in the Chinese sky.',
       '根据赤经，这颗星位于二十八宿中的'+mansion+'。'):historyFor(0,s.westRegion);
  historyCard(s.names[layer],[intro,history].filter(Boolean).join(' '));
  draw();
}
function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio;
  canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.scale(d,d);
  const scale=Math.min(w,h)*.445*zoom,forward=vector([az,alt]),right=vector([az+90,0]),up=vector([az,alt+90]);
  // Move the horizon down without tilting the local coordinate frame. The
  // offset fades to zero as the view approaches the overhead projection.
  const originY=h/2+Math.min(.33*h,.36*w)*(1-Math.tan(alt*rad/2));
  function project(v){
    const depth=1+dot(v,forward);
    if(depth<.05||v[2]<-1e-8)return null;
    return [w/2+scale*dot(v,right)/depth,originY-scale*dot(v,up)/depth];
  }
  const loc=points.map(project);
  function stroke(a,b,color,width){
    if(!a||!b)return;
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
  }
  function ring(elevation,color){
    let last;
    for(let a=0;a<=360;a+=2){const p=project(vector([a,elevation]));stroke(last,p,color,1);last=p;}
  }
  if(el('galaxy').checked)milkyWay.render(w,h,originY,scale,forward,right,up);
  ring(0,'#c79f66');ring(30,'#243c4d');ring(60,'#243c4d');
  function curve(path,color,width){
    ctx.beginPath();
    let previous=null;
    for(let i=1;i<path.length;i++){
      let a=rotate(path[i-1]),b=rotate(path[i]);
      if(a[2]<0&&b[2]<0)continue;
      if(a[2]<0)a=horizonIntersection(a,b);
      else if(b[2]<0)b=horizonIntersection(a,b);
      const p=project(a),q=project(b);
      if(!p||!q)continue;
      if(!previous||previous[0]!==p[0]||previous[1]!==p[1])ctx.moveTo(...p);
      ctx.lineTo(...q);
      previous=q;
    }
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  }
  if(el('ecliptic').checked){
    ctx.setLineDash([7,4]);curve(baseEcliptic,'#f4ac69',1.8);ctx.setLineDash([]);
  }
  const mansions=layer===1&&el('mansions').checked;
  if(mansions){
    for(const [i,m] of sky.mansions.entries()){
      curve(baseMeridians[i],'#416967',.8);
      stroke(project(vector([m.edge,0])),project(vector([m.edge,2])),'#9bdcc9',2);
    }
  }
  const figures=sky.layers[layer];
  figures.forEach(([name,center,paths],i)=>{
    if(!el('lines').checked)return;
    paths.forEach(path=>path.slice(1).forEach((k,j)=>{
      const t=path[j]; let a=loc[t],b=loc[k];
      if(Boolean(a)!==Boolean(b)){
        const v=points[t],u=points[k],s=v[2]/(v[2]-u[2]);
        if(s>=0&&s<=1){
          const x=v[0]+s*(u[0]-v[0]),y=v[1]+s*(u[1]-v[1]),r=Math.hypot(x,y),edge=project([x/r,y/r,0]);
          if(!a)a=edge;else b=edge;
        }
      }
      stroke(a,b,i===selected?'#ffcf80':'#527f93',i===selected?2.4:1);
    }));
  });
  for(const [i,m] of sky.stars){
    const p=loc[i];if(!p)continue;
    ctx.fillStyle=m<2?'#fff3d7':m<4?'#dbe9ef':'#859bad';
    ctx.beginPath();ctx.arc(...p,Math.max(.55,(6.8-m)*.37),0,2*Math.PI);ctx.fill();
  }
  hitStars=[];
  for(const s of extraStars){
    if(!memberships[layer].has(s.i)&&s.i!==starId)continue;
    const p=loc[s.i];if(!p)continue;
    ctx.fillStyle='#9faebb';ctx.beginPath();ctx.arc(...p,1,0,2*Math.PI);ctx.fill();
  }
  for(const s of visibleMembers){
    const p=loc[s.i];
    if(p&&(plotted.has(s.i)||memberships[layer].has(s.i)||s.i===starId))hitStars.push([p,s]);
  }
  const occupied=[];
  const selectedPoint=starId>=0?loc[starId]:null;
  if(selectedPoint){
    const [x,y]=selectedPoint;
    const halo=ctx.createRadialGradient(x,y,3,x,y,22);
    halo.addColorStop(0,'rgba(255,209,124,.58)');
    halo.addColorStop(1,'rgba(255,197,98,0)');
    ctx.fillStyle=halo;ctx.fillRect(x-22,y-22,44,44);
    ctx.beginPath();ctx.arc(x,y,5,0,2*Math.PI);ctx.fillStyle='#fff4cf';ctx.fill();
    ctx.strokeStyle='#ffd78c';ctx.lineWidth=1.6;
    ctx.beginPath();ctx.arc(x,y,11,0,2*Math.PI);ctx.stroke();
    occupied.push([x,y,27,17]);
  }
  function label(p,name,color,force=false,compact=false,highlight=false){
    if(!p)return;
    ctx.font=highlight?'600 17px system-ui':compact?'12px system-ui':'14px system-ui';
    ctx.textAlign='center';
    const width=ctx.measureText(name).width, [x,y]=p;
    if(x-width/2<2||x+width/2>w-2||y<(highlight?18:12)||y>h-6)return;
    if(!force&&occupied.some(([a,b,l,pad])=>Math.abs(x-a)<(width+l)/2+pad&&Math.abs(y-b)<14+pad/2))return;
    occupied.push([x,y,width,highlight?18:compact?5:9]);
    ctx.strokeStyle='#081726';ctx.lineWidth=highlight?5:3;ctx.strokeText(name,x,y);
    ctx.fillStyle=color;ctx.fillText(name,x,y);
    return true;
  }
  // Leave anonymous points searchable. Only a selected Western star can
  // display its Hipparcos identifier on the sky.
  if(selectedPoint&&el('star-labels').checked){
    const name=byPoint.get(starId).names[layer];
    const [x,y]=selectedPoint;
    if((!layer||!name.startsWith('HIP '))&&x>=0&&x<w&&y>=0&&y<h){
      ctx.font='600 17px system-ui';
      const half=ctx.measureText(name).width/2;
      const side=x+2*half+20<=w?1:-1;
      const tx=Math.max(half+4,Math.min(w-half-4,x+side*(half+17)));
      label([tx,Math.max(19,Math.min(h-7,y+5))],name,'#ffda8f',true,false,true);
    }
  }
  (layer||chineseUI?['北','东','南','西']:['N','E','S','W']).forEach((c,i)=>label(project(vector([90*i,2])),c,'#edc079',true));
  const sun=project(vector(sky.sun));if(sun){ctx.fillStyle='#ffcc72';ctx.beginPath();ctx.arc(...sun,5,0,2*Math.PI);ctx.fill();label([sun[0],sun[1]-9],layer||chineseUI?'太阳':'Sun','#ffcf88',true);}
  if(mansions){
    for(const m of sky.mansions){
      for(const altitude of [4,10,16,22,28,34]){
        const p=project(vector([m.rim,altitude]));
        if(label(p,m.name,'#a2e5cd',false,true)){
          const rim=project(vector([m.rim,0]));
          if(rim){
            const dx=rim[0]-p[0],dy=rim[1]-p[1],len=Math.hypot(dx,dy);
            if(len>10)stroke(rim,[p[0]+9*dx/len,p[1]+9*dy/len],'#709e92',.7);
          }
          break;
        }
      }
    }
  }
  hitBodies=[];
  if(el('planets').checked){
    sky.bodies.forEach((body,i)=>{
      const v=vector(body.position),p=project(v);if(!p)return;
      hitBodies.push([p,i]);
      const moon=body.illuminated!==undefined,r=moon?7:4;
      ctx.save();ctx.translate(...p);
      ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);
      ctx.fillStyle=moon?'#405168':'#ebb893';ctx.fill();
      if(moon){
        const sol=vector(sky.sun),near=v.map((x,k)=>x+.001*sol[k]);
        const q=project(near.map(x=>x/Math.hypot(...near)));
        if(q)ctx.rotate(Math.atan2(q[1]-p[1],q[0]-p[0]));
        ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);
        for(let j=0;j<=32;j++){
          const t=Math.PI/2-j*Math.PI/32;
          ctx.lineTo((1-2*body.illuminated)*r*Math.cos(t),r*Math.sin(t));
        }
        ctx.closePath();ctx.fillStyle='#f3f1df';ctx.fill();
      }
      ctx.restore();
      if(i===selectedBody){
        ctx.strokeStyle='#ffd78c';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.arc(...p,r+3,0,2*Math.PI);ctx.stroke();
      }
      const text=body.names[layer||chineseUI?1:0],color=moon?'#f3f1df':'#f4c4a2';
      if(!label([p[0],p[1]-r-4],text,color,false,true))
        label([p[0],p[1]+r+14],text,color,i===selectedBody,true);
    });
  }
  if(el('star-labels').checked){
    // hitStars is brightness ordered. Reserve room between labels and keep
    // the same surface density on phone and desktop even at maximum zoom.
    const limit=zoom<1.5?1.5:zoom<2.5?2.8:zoom<4?3.6:4.3;
    let remaining=Math.max(10,Math.floor(w*h/9500));
    for(const [[x,y],s] of hitStars){
      if(s.i===starId||x<0||y<0||x>=w||y>=h)continue;
      if(s.hip!==11767&&(s.mag??9)>limit)continue;
      const name=s.names[layer];
      if(name.startsWith('HIP '))continue;
      ctx.font='12px system-ui';
      const half=ctx.measureText(name).width/2;
      for(const side of [1,-1]){
        const tx=x+side*(half+6);
        if(occupied.some(([a,b,l])=>Math.abs(tx-a)<(2*half+l)/2+14&&Math.abs(y-5-b)<25))continue;
        if(label([tx,y-5],name,'#f0d9a7',false,true)){
          remaining--;
          break;
        }
      }
      if(!remaining)break;
    }
  }
  if(el('labels').checked){
    const order=figures.map((_,i)=>i).sort((a,b)=>(b===selected)-(a===selected)||figures[b][2].flat().length-figures[a][2].flat().length);
    for(const i of order){const [name,center]=figures[i];label(loc[center],figureTitle(i).split(' · ')[0],i===selected?'#ffd78c':'#b7d4dc');}
  }
}
function figurePosition(i){
  if(i<0){
    el('lesson').textContent=tr('Choose a name to bring its pattern into view.','选择名称，将星图转向该星群。');
    return;
  }
  const height=Math.round(horizontal(points[sky.layers[layer][i][1]])[1]);
  el('lesson').textContent=figureTitle(i)+' · '+tr(height+'° altitude at the label.','标注处地平高度为'+height+'°。');
  if(layer===1){
    const sector=sky.mansions[sky.figureSectors[i]].name+'宿';
    el('lesson').textContent+=tr(' The label lies in '+sector+'.','标注位于'+sector+'。');
  }
}
function choose(i,focus){
  setBody(-1);
  el('star-peak').hidden=true;
  starId=-1;selected=i;el('fig').value=i;starMenu();
  historyCard(i<0?'':figureTitle(i),i<0?'':historyFor(layer,i));
  if(i>=0&&focus){
    const [,center,paths]=sky.layers[layer][i];
    const anchor=points[center][2]>0?center:paths.flat().find(k=>points[k][2]>0);
    if(anchor!==undefined){[az,alt]=horizontal(points[anchor]);zoom=2.3;}
  }
  figurePosition(i);
  draw();
}
function figureMenu(keepSelected=true){
  const n=layer;
  el('fig').replaceChildren(new Option(tr('Browse figures…','选择星群…'),-1));
  sky.layers[n].map(([name,c],i)=>({name:figureTitle(i),c,i})).filter(x=>(keepSelected&&x.i===selected)||points[x.c][2]>0||sky.layers[n][x.i][2].some(path=>path.some(i=>points[i][2]>0))).sort((a,b)=>a.name.localeCompare(b.name)).forEach(x=>el('fig').add(new Option(x.name,x.i)));
  el('fig').value=selected;
}
function switchLayer(n){
  const previousStar=starId,previousBody=selectedBody;
  const comparing=selected>=0 && ["Ursa Major","北斗 · Northern Dipper"].includes(sky.layers[layer][selected][0]);
  layer=n;updateResults();el('western').setAttribute('aria-pressed',n===0);el('chinese').setAttribute('aria-pressed',n===1);
  bodyMenu();
  el('ecliptic-name').textContent=tr(n?'黄道 · Ecliptic':'Ecliptic','黄道');
  el('event').textContent=eclipse?.[n||chineseUI?1:0]??'';
  updatePeakLabel();
  el('western-guide').hidden=n!==0;el('chinese-guide').hidden=n!==1;
  figureMenu(false);
  const counterpart=comparing?sky.layers[n].findIndex(([name])=>name===(n?'北斗 · Northern Dipper':'Ursa Major')):-1;
  if(previousStar>=0){showStar(previousStar,false);return;}
  choose(counterpart,false);
  if(previousBody>=0){setBody(previousBody);draw();}
  if(comparing)el('lesson').textContent+=chineseUI?' 北斗七星由四颗斗魁星和三颗斗柄星组成，西方星图把它们画在大熊座内。':n?' 北斗 (Běidǒu), the Northern Dipper. Follow the same seven stars around the bowl and along the handle.':'Ursa Major, the Great Bear. The seven Dipper stars form just part of this larger Western figure.';
}
el('western').onclick=()=>switchLayer(0);el('chinese').onclick=()=>switchLayer(1);
function selectBody(i,focus){
  choose(-1,false);setBody(i,focus);draw();
}
el('body').onchange=e=>selectBody(+e.target.value,true);
el('planets').onchange=()=>{if(!el('planets').checked)setBody(-1);draw();};
el('galaxy').onchange=draw;
el('star').onchange=e=>{clearSearch();showStar(+e.target.value,true);};
el('fig').onchange=e=>choose(+e.target.value,true);
el('dipper').onclick=()=>{
  const i=sky.layers[layer].findIndex(([name])=>layer?name.endsWith(' · Northern Dipper'):name==='Ursa Major');
  choose(i,false);
  const center=sky.layers[1].find(([name])=>name.endsWith(' · Northern Dipper'))[1];
  [az,alt]=horizontal(points[center]);zoom=3.2;
  el('lesson').textContent+=chineseUI?' 观察四颗斗魁星和三颗斗柄星。切换星图体系，可以比较北斗与大熊座。':' Trace the four-star bowl and three-star handle. In the Western figure these seven stars belong to Ursa Major, the Great Bear. Switch traditions here to find 北斗, the Northern Dipper.';
  draw();
};
function pan(x,y){az+=x;alt=Math.max(0,Math.min(90,alt+y));draw();}
let pointerStart=null;
canvas.onpointerdown=e=>{pointerStart=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];};
canvas.onpointermove=e=>{if(drag){if(pointerStart&&Math.hypot(e.clientX-pointerStart[0],e.clientY-pointerStart[1])<4)return;pointerStart=null;pan((drag[0]-e.clientX)*.4/zoom,(e.clientY-drag[1])*.4/zoom);drag=[e.clientX,e.clientY];}};
canvas.onpointerup=e=>{
  if(pointerStart){
    const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
    let nearest,dist=12;
    for(const [[a,b],s] of hitStars){
      const r=Math.hypot(a-x,b-y);if(r<dist){dist=r;nearest=s;}
    }
    let body=-1;
    for(const [[a,b],i] of hitBodies){
      const r=Math.hypot(a-x,b-y);if(r<=dist){dist=r;body=i;}
    }
    if(body>=0)selectBody(body,false);else if(nearest)showStar(nearest.i,false);
  }
  pointerStart=null;drag=null;
};
canvas.onlostpointercapture=()=>{drag=null;pointerStart=null;draw();};
canvas.onkeydown=e=>{const step={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,10],ArrowDown:[0,-10]}[e.key];if(step){e.preventDefault();pan(...step);}};
el('plus').onclick=()=>{zoom=Math.min(5,zoom*1.3);draw();};
el('minus').onclick=()=>{zoom=Math.max(1,zoom/1.3);draw();};
el('ground').onclick=()=>{alt=0;zoom=1;draw();};
el('reset').onclick=()=>{az=180;alt=90;zoom=1;choose(-1,false);};
el('star-labels').onchange=el('ecliptic').onchange=el('mansions').onchange=el('lines').onchange=el('labels').onchange=draw;

const beltStar=sky.members.find(s=>s.hip===26311).i;
function updateTime(value){
  minute=value;
  const date=new Date(startMs+Math.round(minute*minuteMs));
  calculateSky(date);
  const nextVisible=sortedMembers.filter(s=>points[s.i][2]>0);
  if(nextVisible.length!==visibleMembers.length||nextVisible.some((s,i)=>s!==visibleMembers[i])){
    visibleMembers=nextVisible;
    updateMenuAltitude();
  }
  const dipperCenter=sky.layers[1].find(([name])=>name.endsWith(' · Northern Dipper'))[1];
  el('dipper').hidden=points[dipperCenter][2]<0;
  if(!live||document.activeElement!==el('body'))bodyMenu();
  else setBody(selectedBody);
  if(!live||document.activeElement!==el('fig'))figureMenu();
  updateResultPositions();
  if(starId>=0)starPosition(byPoint.get(starId));
  else if(selected>=0)figurePosition(selected);
  const pole=rotate(baseMeridians[0][180]);
  const equators=baseMeridians.map(path=>rotate(path[90]));
  sky.mansions.forEach((m,i)=>{
    const a=equators[i],b=equators[(i+1)%equators.length];
    m.edge=horizonAz(a,pole);
    m.rim=horizonAz(a.map((v,j)=>v+b[j]),pole);
  });
  el('time').value=minute;
  const stamp=(live || !Number.isInteger(minute) ? secondFormat : clockFormat).format(date);
  el('stamp').textContent=stamp;el('time').setAttribute('aria-valuetext',stamp);
  el('orion-info').textContent=tr('Alnilam, the middle star of Orion’s Belt, is ','猎户腰带中间的参宿二位于')+altitudeText(points[beltStar])+tr('.','。');
  el('sun-state').textContent=sky.sun[1]>=0?tr('☉  Daylight hidden','☉  已隐去日光'):sky.sun[1]>-18?tr('Twilight','晨昏光'):tr('Night sky','夜空');
  draw();
}
let animation=0, live=false, liveTimer;
function updatePlayLabel(){
  el('play').textContent=minute===1440?tr('↻ Replay','↻ 重播'):tr('▶ Play','▶ 播放');
}
function pauseTime(){
  const playing=animation;
  cancelAnimationFrame(animation);
  animation=0;
  if(playing)draw();
  clearTimeout(liveTimer);
  live=false;
  el('live').setAttribute('aria-pressed','false');
  updatePlayLabel();
}
function syncLive(){
  clearTimeout(liveTimer);
  if(!live||document.hidden)return;
  // Use wall time for every observation. A throttled or suspended tab can
  // resynchronize immediately, without counting or replaying missed ticks.
  const now=Date.now();
  if(now<startMs||now>=startMs+dayMs)prepareWindow(nowMinute());
  updateTime((Math.floor(now/1000)*1000-startMs)/minuteMs);
  liveTimer=setTimeout(syncLive,1000-Date.now()%1000);
}
el('live').onclick=()=>{
  const wasLive=live;
  pauseTime();
  if(wasLive)return;
  prepareWindow(nowMinute());
  live=true;
  el('live').setAttribute('aria-pressed','true');
  updatePlayLabel();
  syncLive();
};
el('play').onclick=()=>{
  const wasPlaying=!!animation;
  pauseTime();
  if(wasPlaying)return;
  if(minute>=1440)updateTime(0);
  const start=performance.now(),first=minute;
  el('play').textContent=tr('Ⅱ Pause','Ⅱ 暂停');
  function tick(now){
    // One second of playback advances the local clock by 30 minutes.
    const next=Math.min(1440,Math.floor(first+Math.max(0,now-start)*.03));
    if(next>minute)updateTime(next);
    if(next===1440)pauseTime();else animation=requestAnimationFrame(tick);
  }
  animation=requestAnimationFrame(tick);
};
for(const id of ['fig','star','body']){
  const pausePlayback=()=>{if(animation)pauseTime();};
  el(id).addEventListener('pointerdown',pausePlayback);
  el(id).addEventListener('keydown',pausePlayback);
  el(id).addEventListener('blur',()=>{
    if(id==='fig')figureMenu();
    if(id==='body')bodyMenu();
  });
}
el('time').oninput=e=>{
  pauseTime();
  updateTime(+e.target.value);
  updatePlayLabel();
};
document.addEventListener('visibilitychange',()=>{
  if(live)syncLive();
  else if(document.hidden)pauseTime();
});
initObserver();
setWindow(startMs);
switchLayer(0);
new ResizeObserver(draw).observe(canvas);
