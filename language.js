// Interface language and constellation tradition are independent preferences.
let chineseUI = false;
const tr = (en,zh) => chineseUI ? zh : en;

const westernZh = ('仙女座 唧筒座 天燕座 宝瓶座 天鹰座 天坛座 白羊座 御夫座 牧夫座 雕具座 '+
  '鹿豹座 巨蟹座 猎犬座 大犬座 小犬座 摩羯座 船底座 仙后座 半人马座 仙王座 鲸鱼座 蝘蜓座 '+
  '圆规座 天鸽座 后发座 南冕座 北冕座 乌鸦座 巨爵座 南十字座 天鹅座 海豚座 剑鱼座 天龙座 '+
  '小马座 波江座 天炉座 双子座 天鹤座 武仙座 时钟座 长蛇座 水蛇座 印第安座 蝎虎座 狮子座 '+
  '小狮座 天兔座 天秤座 豺狼座 天猫座 天琴座 山案座 显微镜座 麒麟座 苍蝇座 矩尺座 南极座 '+
  '蛇夫座 猎户座 孔雀座 飞马座 英仙座 凤凰座 绘架座 双鱼座 南鱼座 船尾座 罗盘座 网罟座 '+
  '天箭座 人马座 天蝎座 玉夫座 盾牌座 巨蛇座（头） 巨蛇座（尾） 六分仪座 金牛座 望远镜座 '+
  '三角座 南三角座 杜鹃座 大熊座 小熊座 船帆座 室女座 飞鱼座 狐狸座').split(' ');

function figureTitle(i){
  const name=sky.layers[layer][i][0];
  if(!chineseUI)return name;
  return layer ? name.split(' · ')[0] : westernZh[i]+' · '+name;
}

function historyFor(tradition,i){
  return (chineseUI ? sky.historiesZh : sky.histories)[tradition][i];
}

function starIntroZh(star){
  if(star.hip===11767){
    return layer ? '勾陈一是紫微垣中勾陈的第一颗星，因靠近北天极而称北极星。' :
      '北极星位于小熊座的尾端。北半球的航海者用它辨认北方，它的地平高度近似等于观测地的北纬度数。';
  }
  if(layer&&[91262,97649].includes(star.hip)){
    return '七夕传说中，织女一与河鼓二分别是织女和牛郎，两人隔着银河相望，每年在鹊桥相会。';
  }
  if(layer)return star.cnAlt&&star.cnAlt!==star.names[1]?'星表中亦称'+star.cnAlt+'。':'';
  return star.designation?'这颗星的西方星表编号是 '+star.designation+'。':'';
}

function initLanguage(){
  const selector=el('language');
  const texts=[...document.querySelectorAll('[data-zh]')].map(node=>[node,node.textContent]);
  const labels=[...document.querySelectorAll('[data-aria-zh]')].map(node=>[node,node.ariaLabel]);
  function changeLanguage(){
    chineseUI=selector.value==='zh';
    document.documentElement.lang=tr('en','zh-Hans');
    document.title=tr('Sky Atlas','星空图');
    for(const [node,en] of texts)node.textContent=tr(en,node.dataset.zh);
    for(const [node,en] of labels)node.ariaLabel=tr(en,node.dataset.ariaZh);
    el('zh-footer').hidden=!chineseUI;
    el('en-footer').hidden=chineseUI;
    el('live').title=tr('Follow the current time, updated every second','跟随当前时间，每秒更新');
    el('play').title=tr('Advance 30 minutes per second','每秒推进30分钟');
    const city=el('city').value;
    const inputs=['latitude','longitude','start'].map(id=>el(id).value);
    cityMenu();
    el('city').value=city;
    configureObserver(...(cityByName.get(city)??['Custom location',observer.latitude,observer.longitude,'UTC']));
    ['latitude','longitude','start'].forEach((id,j)=>{el(id).value=inputs[j];});
    el('notice').textContent='';
    el('start').setCustomValidity('');
    el('ecliptic-name').textContent=tr(layer?'黄道 · Ecliptic':'Ecliptic','黄道');
    updatePeakLabel();
    if(animation)el('play').textContent=tr('Ⅱ Pause','Ⅱ 暂停');
    else updatePlayLabel();
    const body=selectedBody;
    if(starId>=0)showStar(starId,false);
    else choose(selected,false);
    if(body>=0)setBody(body);
    updateTime(minute);
    updateResults();
  }
  selector.onchange=()=>{
    changeLanguage();
    try { localStorage.setItem('sky-atlas-language',selector.value); } catch {}
  };
  try {
    if(localStorage.getItem('sky-atlas-language')==='zh'){
      selector.value='zh';
      changeLanguage();
    }
  } catch {}
}
