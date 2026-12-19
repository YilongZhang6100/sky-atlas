const minuteMs = 60000;
const dayMs = 1440 * minuteMs;
const nowMinute = () => Math.floor(Date.now() / minuteMs) * minuteMs;
let startMs = nowMinute(), observer, clockFormat, secondFormat, localFormat;
let solarEvent, lunarEvent;

function localInput(ms) {
  const parts = Object.fromEntries(localFormat.formatToParts(ms).map(p => [p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
}

// Resolve a wall time using both possible UTC offsets at a clock change.
function parseStart(value) {
  const wall = Date.parse(value+'Z');
  const offsets = new Set();
  for (const sample of [wall-dayMs, wall, wall+dayMs]) {
    offsets.add(Date.parse(localInput(sample)+'Z')-sample);
  }
  return [...offsets].map(offset => wall-offset)
    .filter(ms => localInput(ms)===value).sort((a,b)=>a-b);
}

function configureObserver(name,latitude,longitude,timeZone) {
  observer = new Astronomy.Observer(latitude,longitude,0);
  clockFormat = new Intl.DateTimeFormat(tr('en-US','zh-CN'),{
    timeZone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'
  });
  secondFormat = new Intl.DateTimeFormat(tr('en-US','zh-CN'),{
    timeZone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',
    second:'2-digit',timeZoneName:'short'
  });
  localFormat = new Intl.DateTimeFormat('en-CA',{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  el('place').textContent = cityName(name);
  el('zone').textContent = timeZone.replaceAll('_',' ');
  el('coordinates').textContent = Math.abs(latitude).toFixed(3)+'° '+(latitude<0?tr('S','南纬'):tr('N','北纬'))+
    '  /  '+Math.abs(longitude).toFixed(3)+'° '+(longitude<0?tr('W','西经'):tr('E','东经'));
  el('latitude').value = latitude;
  el('longitude').value = longitude;
}

function findEclipses() {
  // Only run event searches near syzygy. Include events already in progress.
  const midPhase = Astronomy.MoonPhase(new Date(startMs+dayMs/2));
  const searchFrom = new Date(startMs-dayMs);
  solarEvent = Math.min(midPhase,360-midPhase)<16 ?
    Astronomy.SearchLocalSolarEclipse(searchFrom,observer) : null;
  lunarEvent = Math.abs(midPhase-180)<16 ? Astronomy.SearchLunarEclipse(searchFrom) : null;
  const peak = solarEvent?.peak ?? lunarEvent?.peak;
  const eventButton = el('peak');
  eventButton.hidden = true;
  if (!peak) return;
  const instant = (peak.time ?? peak).date;
  if (instant < startMs || instant > startMs+dayMs) return;
  const body = solarEvent ? 'Sun' : 'Moon';
  if (bodyPosition(body,instant).altitude <= 0) return;
  eventButton.hidden = false;
  eventButton.dataset.minute = Math.round((instant-startMs)/minuteMs);
  updatePeakLabel();
}

function updatePeakLabel() {
  const name = solarEvent ? ['Solar eclipse','日食'] : ['Lunar eclipse','月食'];
  el('peak').textContent = name[layer||chineseUI?1:0] + (layer||chineseUI ? ' · 跳到食甚' : ' · Jump to peak');
}

function eclipseAt(ms) {
  if (solarEvent && sky.sun[1]>0 && ms>=solarEvent.partial_begin.time.date &&
      ms<=solarEvent.partial_end.time.date) {
    const central = solarEvent.total_begin && ms>=solarEvent.total_begin.time.date &&
      ms<=solarEvent.total_end.time.date;
    if (!central) return ['Partial solar eclipse','日偏食'];
    return solarEvent.kind==='total' ? ['Total solar eclipse','日全食'] : ['Annular solar eclipse','日环食'];
  }
  if (lunarEvent && sky.bodies[0].position[1]>0) {
    const dt = Math.abs(ms-lunarEvent.peak.date)/minuteMs;
    if (dt<lunarEvent.sd_total) return ['Total lunar eclipse','月全食'];
    if (dt<lunarEvent.sd_partial) return ['Partial lunar eclipse','月偏食'];
    if (dt<lunarEvent.sd_penum) return ['Penumbral lunar eclipse','半影月食'];
  }
  return null;
}

function prepareWindow(ms) {
  startMs = ms;
  el('start').value = localInput(ms);
  el('start').setCustomValidity('');
  el('notice').textContent = '';
  findEclipses();
}

function setWindow(ms,offset=0) {
  pauseTime();
  prepareWindow(ms);
  updateTime(offset);
  updatePlayLabel();
}

function changeLocation(city) {
  const custom = city[0]==='Custom location';
  el('city').value = custom ? 'custom' : city[0];
  el('custom').hidden = !custom;
  configureObserver(...city);
  if (live) {
    prepareWindow(startMs);
    syncLive();
  } else {
    setWindow(startMs,minute);
  }
}

function cityMenu() {
  el('city').replaceChildren();
  for (const [label,entries] of [[tr('United States','美国'),usCities],[tr('China','中国'),chinaCities],[tr('Other cities','其他城市'),internationalCities]]) {
    const group=document.createElement('optgroup');
    group.label=label;
    for (const [name] of entries) group.append(new Option(cityName(name),name));
    el('city').append(group);
  }
  el('city').add(new Option(tr('Custom coordinates','自选坐标'),'custom'));
}
// These actions stay in the page, including when the host disallows form submission.
function bindFields(button, ids, apply) {
  const fields = ids.map(el);
  const notice = el('notice');
  for (const field of fields) {
    field.oninput = () => {
      field.setCustomValidity('');
      notice.textContent = '';
    };
    field.onkeydown = e => {
      if (e.key==='Enter' && !e.isComposing) {
        e.preventDefault();
        el(button).click();
      }
    };
  }
  el(button).onclick = () => {
    const invalid = fields.find(field => !field.validity.valid);
    notice.classList.toggle('error',Boolean(invalid));
    if (invalid) {
      notice.textContent = invalid.validationMessage;
      invalid.reportValidity();
      return;
    }
    apply(...fields);
  };
}

function initObserver() {
  cityMenu();
  el('city').value='Providence';
  configureObserver(...cities.find(city=>city[0]==='Providence'));
  el('city').onchange = () => {
    if (el('city').value==='custom') {
      changeLocation(['Custom location',observer.latitude,observer.longitude,'UTC']);
      el('latitude').focus();
    } else {
      changeLocation(cities.find(city=>city[0]===el('city').value));
    }
  };
  bindFields('apply-location',['latitude','longitude'],(lat,lon) => {
    changeLocation(['Custom location',lat.valueAsNumber,lon.valueAsNumber,'UTC']);
  });
  bindFields('set-start',['start'],input => {
    const choices = parseStart(input.value);
    const notice = el('notice');
    if (!choices.length) {
      notice.classList.add('error');
      notice.textContent = tr('This local time is skipped by a clock change. Choose another time.','当地时钟调整时跳过了这个时间，请另选时间。');
      input.setCustomValidity(notice.textContent);
      input.reportValidity();
      return;
    }
    const match = choices.includes(startMs) ? startMs : choices[0];
    setWindow(match);
    const message = choices.length>1 ? tr('Repeated local hour. Using ','当地时间重复，已选用 ') :
      tr('Start set to ','起始时间已设为 ');
    notice.textContent = message+clockFormat.format(match);
  });
  el('now').onclick = () => setWindow(nowMinute());
  el('peak').onclick = () => {
    pauseTime();
    el('planets').checked=true;
    updateTime(Number(el('peak').dataset.minute));
  };
}
