// City centers are approximate. An arbitrary coordinate pair uses UTC.
const usCities = [
  ['Providence', 41.824, -71.4128, 'America/New_York'],
  ['Atlanta', 33.749, -84.388, 'America/New_York'],
  ['Anchorage', 61.2181, -149.9003, 'America/Anchorage'],
  ['Austin', 30.2672, -97.7431, 'America/Chicago'],
  ['Baltimore', 39.2904, -76.6122, 'America/New_York'],
  ['Boston', 42.3601, -71.0589, 'America/New_York'],
  ['Buffalo', 42.8864, -78.8784, 'America/New_York'],
  ['Charlotte', 35.2271, -80.8431, 'America/New_York'],
  ['Cincinnati', 39.1031, -84.512, 'America/New_York'],
  ['Cleveland', 41.4993, -81.6944, 'America/New_York'],
  ['Columbus', 39.9612, -82.9988, 'America/New_York'],
  ['Denver', 39.7392, -104.9903, 'America/Denver'],
  ['Detroit', 42.3314, -83.0458, 'America/Detroit'],
  ['Houston', 29.7604, -95.3698, 'America/Chicago'],
  ['Indianapolis', 39.7684, -86.1581, 'America/Indiana/Indianapolis'],
  ['Kansas City', 39.0997, -94.5786, 'America/Chicago'],
  ['Las Vegas', 36.1699, -115.1398, 'America/Los_Angeles'],
  ['Madison', 43.0731, -89.4012, 'America/Chicago'],
  ['Memphis', 35.1495, -90.049, 'America/Chicago'],
  ['Miami', 25.7617, -80.1918, 'America/New_York'],
  ['Milwaukee', 43.0389, -87.9065, 'America/Chicago'],
  ['Minneapolis', 44.9778, -93.265, 'America/Chicago'],
  ['Nashville', 36.1627, -86.7816, 'America/Chicago'],
  ['New Haven', 41.3083, -72.9279, 'America/New_York'],
  ['New Orleans', 29.9511, -90.0715, 'America/Chicago'],
  ['Orlando', 28.5383, -81.3792, 'America/New_York'],
  ['Philadelphia', 39.9526, -75.1652, 'America/New_York'],
  ['Phoenix', 33.4484, -112.074, 'America/Phoenix'],
  ['Pittsburgh', 40.4406, -79.9959, 'America/New_York'],
  ['Portland, OR', 45.5152, -122.6784, 'America/Los_Angeles'],
  ['Princeton', 40.3573, -74.6672, 'America/New_York'],
  ['Raleigh', 35.7796, -78.6382, 'America/New_York'],
  ['Salt Lake City', 40.7608, -111.891, 'America/Denver'],
  ['San Antonio', 29.4241, -98.4936, 'America/Chicago'],
  ['San Diego', 32.7157, -117.1611, 'America/Los_Angeles'],
  ['San Francisco', 37.7749, -122.4194, 'America/Los_Angeles'],
  ['Seattle', 47.6062, -122.3321, 'America/Los_Angeles'],
  ['St. Louis', 38.627, -90.1994, 'America/Chicago'],
  ['Tucson', 32.2226, -110.9747, 'America/Phoenix'],
  ['Washington, DC', 38.9072, -77.0369, 'America/New_York'],
  ['Chicago', 41.8781, -87.6298, 'America/Chicago'],
  ['Dallas', 32.7767, -96.797, 'America/Chicago'],
  ['Honolulu', 21.3099, -157.8581, 'Pacific/Honolulu'],
  ['Los Angeles', 34.0522, -118.2437, 'America/Los_Angeles'],
  ['New York', 40.7128, -74.006, 'America/New_York'],
];
const internationalCities = [
  ['Beijing', 39.9042, 116.4074, 'Asia/Shanghai'],
  ['Buenos Aires', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
  ['Cairo', 30.0444, 31.2357, 'Africa/Cairo'],
  ['Cape Town', -33.9249, 18.4241, 'Africa/Johannesburg'],
  ['Delhi', 28.6139, 77.209, 'Asia/Kolkata'],
  ['Hong Kong', 22.3193, 114.1694, 'Asia/Hong_Kong'],
  ['London', 51.5074, -0.1278, 'Europe/London'],
  ['Mexico City', 19.4326, -99.1332, 'America/Mexico_City'],
  ['Nairobi', -1.2921, 36.8219, 'Africa/Nairobi'],
  ['Paris', 48.8566, 2.3522, 'Europe/Paris'],
  ['São Paulo', -23.5505, -46.6333, 'America/Sao_Paulo'],
  ['Shanghai', 31.2304, 121.4737, 'Asia/Shanghai'],
  ['Singapore', 1.3521, 103.8198, 'Asia/Singapore'],
  ['Sydney', -33.8688, 151.2093, 'Australia/Sydney'],
  ['Tokyo', 35.6762, 139.6503, 'Asia/Tokyo'],
  ['Toronto', 43.6532, -79.3832, 'America/Toronto']
];
const byName = (a,b) => a[0].localeCompare(b[0],'en');
const cities = [...usCities.sort(byName), ...internationalCities.sort(byName)];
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
  clockFormat = new Intl.DateTimeFormat('en-US',{
    timeZone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'
  });
  secondFormat = new Intl.DateTimeFormat('en-US',{
    timeZone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',
    second:'2-digit',timeZoneName:'short'
  });
  localFormat = new Intl.DateTimeFormat('en-CA',{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  el('place').textContent = name;
  el('zone').textContent = timeZone.replaceAll('_',' ');
  el('coordinates').textContent = Math.abs(latitude).toFixed(3)+'° '+(latitude<0?'S':'N')+
    '  /  '+Math.abs(longitude).toFixed(3)+'° '+(longitude<0?'W':'E');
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
  el('peak').textContent = name[layer] + (layer ? ' · 跳到食甚' : ' · Jump to peak');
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

function initObserver() {
  for (const [label,entries] of [['United States',usCities],['World',internationalCities]]) {
    const group=document.createElement('optgroup');
    group.label=label;
    for (const [name] of entries) group.append(new Option(name,name));
    el('city').append(group);
  }
  el('city').add(new Option('Custom coordinates','custom'));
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
  el('custom').onsubmit = e => {
    e.preventDefault();
    changeLocation(['Custom location',el('latitude').valueAsNumber,el('longitude').valueAsNumber,'UTC']);
  };
  el('start').oninput = () => el('start').setCustomValidity('');
  el('time-window').onsubmit = e => {
    e.preventDefault();
    const choices = parseStart(el('start').value);
    if (!choices.length) {
      el('start').setCustomValidity('This local time is skipped by a clock change. Choose another time.');
      el('start').reportValidity();
      return;
    }
    const match = choices.includes(startMs) ? startMs : choices[0];
    setWindow(match);
    if (choices.length>1) el('notice').textContent='Repeated local hour. Using '+clockFormat.format(match)+'.';
  };
  el('now').onclick = () => setWindow(nowMinute());
  el('peak').onclick = () => {
    pauseTime();
    el('planets').checked=true;
    updateTime(Number(el('peak').dataset.minute));
  };
}
