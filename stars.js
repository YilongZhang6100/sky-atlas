// Names in either tradition refer to the same chart point.
function starNames(star){
  const [west,east]=star.names;
  const names=layer?[east,star.cnAlt,west]:[west,east,star.cnAlt];
  return [...new Set(names.filter(Boolean))].join(' · ');
}

const greekLetters='alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(' ');
function searchKey(text){
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/[α-ω]/g,c=>greekLetters['αβγδεζηθικλμνξοπρστυφχψω'.indexOf(c)]||c)
    .replace(/[^\p{L}\p{N}]/gu,'');
}
let starIndex, matches=[];
function findStars(query){
  const key=searchKey(query);
  if(!key)return [];
  if(!starIndex){
    starIndex=sortedMembers.map(s=>{
      const fields=[...s.names,s.cnAlt,s.designation,'HIP '+s.hip,String(s.hip),
                    ...s.aliases,s.cnGloss,...s.search];
      if(!s.names[1].startsWith('HIP')&&!s.names[1].endsWith('星'))fields.push(s.names[1]+'星');
      return {s,keys:[...new Set(fields.filter(Boolean).map(searchKey))]};
    });
  }
  // Prefer an exact name, then a prefix, then a substring. Keep magnitude order within each.
  const groups=[[],[],[]];
  for(const {s,keys} of starIndex){
    if(keys.includes(key))groups[0].push(s);
    else if(keys.some(k=>k.startsWith(key)))groups[1].push(s);
    else if(keys.some(k=>k.includes(key)))groups[2].push(s);
  }
  return groups.flat();
}
function updateResults(){
  const query=el('star-search').value.trim();
  const list=el('star-results');
  list.replaceChildren();
  el('search-panel').hidden=!query;
  matches=query?findStars(query):[];
  const n=matches.length;
  el('match-count').textContent=!query?'':!n?tr('No matches. Try a name or HIP number.','没有匹配项，请尝试星名或 HIP 编号。'):
    n>8?tr('First 8 of '+n+' · type more to narrow','共 '+n+' 项，显示前 8 项，请继续输入'):
    tr(n+(n===1?' match':' matches'),'找到 '+n+' 项');
  for(const s of matches.slice(0,8)){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=starNames(s);
    button.append(document.createElement('small'));
    button.onclick=()=>pickStar(s);
    list.append(button);
  }
  updateResultPositions();
}
function updateResultPositions(){
  if(!matches.length)return;
  [...el('star-results').children].forEach((button,k)=>{
    const s=matches[k];
    button.lastChild.textContent=(s.designation||'HIP '+s.hip)+' · '+altitudeText(points[s.i]);
  });
}
function clearSearch(){
  el('star-search').value='';
  updateResults();
}
function pickStar(s){
  clearSearch();
  el('star-search').blur();
  showStar(s.i,true);
  // The chart sits above the search controls on narrow screens.
  if(matchMedia('(max-width:800px)').matches){
    (points[s.i][2]>0?canvas:el('object')).scrollIntoView({block:'center'});
  }
}
function initStarSearch(){
  const input=el('star-search');
  input.oninput=updateResults;
  input.onfocus=()=>{if(animation)pauseTime();};
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'&&matches.length){e.preventDefault();pickStar(matches[0]);}
    if(e.key==='Escape')clearSearch();
    if(e.key==='ArrowDown'&&matches.length){
      e.preventDefault();el('star-results').firstChild.focus();
    }
  };
  el('star-results').onkeydown=e=>{
    if(e.key==='Escape'){clearSearch();input.focus();}
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault();
      if(e.key==='ArrowUp')(e.target.previousElementSibling||input).focus();
      else e.target.nextElementSibling?.focus();
    }
  };
  el('star-peak').onclick=()=>{
    if(starId<0)return;
    pauseTime();
    updateTime(Number(el('star-peak').dataset.minute));
    updatePlayLabel();
    showStar(starId,true);
    if(matchMedia('(max-width:800px)').matches)canvas.scrollIntoView({block:'center'});
  };
}

// Build the long select once per tradition / language. Updating thousands of DOM
// nodes on every time step would make Play sluggish. Only change stars that cross.
let menuKey, menuFigure, figureGroup, menuRows=[];
function starMenu(){
  const key=layer+'-'+chineseUI;
  if(key!==menuKey){
    menuKey=key;
    menuFigure=null;
    menuRows=[];
    const bright=document.createElement('optgroup'), rest=document.createElement('optgroup');
    figureGroup=document.createElement('optgroup');
    figureGroup.label=tr('In the selected figure','当前星群');
    bright.label=tr('Bright stars','亮星');
    rest.label=tr('All other stars','其余恒星');
    const compare=new Intl.Collator(layer?'zh-CN':'en',{numeric:true}).compare;
    const ordered=[...sortedMembers].sort((a,b)=>compare(a.names[layer],b.names[layer]));
    for(const s of ordered){
      const title=layer?starNames(s):s.names[0];
      const option=new Option(title,s.i);
      const group=(s.mag??9)<=2?bright:rest;
      group.append(option);
      menuRows.push({s,title,option,group});
    }
    el('star').replaceChildren(new Option(tr('Browse stars…','选择恒星…'),-1),figureGroup,bright,rest);
  }
  if(menuFigure!==selected){
    menuFigure=selected;
    figureGroup.replaceChildren();
    for(const row of menuRows){
      row.inFigure=memberships[layer].get(row.s.i)?.includes(selected);
      if(row.inFigure)figureGroup.append(row.option);
    }
    figureGroup.hidden=!figureGroup.childElementCount;
    // Restore rows from the previous figure to their sorted groups.
    const next=new Map();
    for(let k=menuRows.length-1;k>=0;k--){
      const {group,option,inFigure}=menuRows[k];
      if(inFigure)continue;
      if(!option.parentElement)group.insertBefore(option,next.get(group)??null);
      next.set(group,option);
    }
  }
  updateMenuAltitude();
  el('star').value=starId;
}
function updateMenuAltitude(){
  for(const row of menuRows){
    const below=points[row.s.i][2]<=0;
    if(row.below!==below){
      row.below=below;
      row.option.textContent=below?'↓ '+row.title+tr(' · below horizon',' · 地平线以下'):row.title;
    }
  }
}

// Current horizontal vector gives the angle remaining to upper transit.
// A sidereal day fits in the 24-hour slider. Jump only on explicit request.
function starTransit(s){
  const [east,north,up]=points[s.i], lat=observer.latitude*rad;
  const along=north*Math.cos(lat)+up*Math.sin(lat);
  const across=up*Math.cos(lat)-north*Math.sin(lat);
  const peak=along*Math.sin(lat)+Math.hypot(across,east)*Math.cos(lat);
  if(peak<=0)return null;
  const siderealDay=1436.068;
  const delta=Math.atan2(east,across)/(2*Math.PI)*siderealDay;
  return Math.round((minute+delta+siderealDay)%siderealDay);
}
function showTransit(s){
  const button=el('star-peak');
  const hidden=points[s.i][2]<=0;
  const t=hidden?starTransit(s):null;
  button.hidden=t===null;
  if(!hidden)return;
  if(t===null){
    el('lesson').textContent+=tr(' · Does not rise here',' · 此地不升起');
  }else{
    button.dataset.minute=t;
    const when=new Date(startMs+t*minuteMs);
    const daylight=bodyPosition('Sun',when).altitude>=0;
    button.textContent=tr('Show at highest point · ','跳到上中天 · ')+clockFormat.format(when)+
      (daylight?tr(' (daylight)','（白天）'):'');
  }
}
