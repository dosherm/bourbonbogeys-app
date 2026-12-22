/**
 * The standard trip page: turns a trip's data into the page's HTML. Pure, so the
 * editor's preview and (later) the public pages draw exactly the same thing.
 * Everything typed by a person goes through esc().
 */
import { tripHousing, tripPlaces, tripSchedule } from './tripInfo.js?v=1';
import { lookOf, SECTIONS } from './tripPage.js?v=1';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const httpUrl = u => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

/** Typed text → paragraphs; lines starting with "-" become a list; **bold** works */
export function richText(value) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const out = [];
  let list = [], para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
    if (list.length) out.push(`<ul>${list.map(li => `<li>${li}</li>`).join('')}</ul>`);
    para = []; list = [];
  };
  for (const raw of String(value ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    const item = line.match(/^[-•]\s+(.*)/);
    if (!line) flush();
    else if (item) { if (para.length) flush(); list.push(inline(item[1])); }
    else { if (list.length) flush(); para.push(inline(line)); }
  }
  flush();
  return out.join('');
}

// ---- Colors: any pick has to stay readable ----
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luminance = hex => rgb(hex).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a, b, share) => `#${rgb(a).map((v, i) => Math.round(v * (1 - share) + rgb(b)[i] * share).toString(16).padStart(2, '0')).join('')}`;
/** `color`, moved toward black or white only as far as it takes to read on `bg` */
export function readable(color, bg, min = 4.5) {
  const to = contrast('#ffffff', bg) > contrast('#000000', bg) ? '#ffffff' : '#000000';
  for (let share = 0; share <= 1; share += 0.1) {
    const c = mix(color, to, share);
    if (contrast(c, bg) >= min) return c;
  }
  return to;
}

const FONTS = {
  house: 'Smythe&family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400;1,600',
  winter: 'Yellowtail&family=Montserrat:wght@400;600;700;800',
};
export const fontLink = tripPage => {
  const fonts = FONTS[lookOf(tripPage).theme];
  return fonts ? `https://fonts.googleapis.com/css2?family=${fonts}&display=swap` : '';
};

/** The look as CSS variables. Both themes set the same names; page.css does the rest. */
export function pageVars(tripPage) {
  const { theme, main, accent } = lookOf(tripPage);
  if (theme === 'winter') {
    const ink = '#1d1d1f', ice = readable(main, ink, 9); // dark lettering and outlines sit on it
    const dark = readable(mix(ink, accent, 0.32), '#ffffff', 9);
    return {
      '--sky': ice, '--sky-top': readable(mix(ice, accent, 0.2), ink, 7), '--dark': ink, '--dark2': dark,
      '--light': '#ffffff', '--light2': mix(ice, '#ffffff', 0.8), '--line': mix(ice, '#ffffff', 0.4),
      '--accent': accent, '--on-dark': readable(mix(accent, '#ffffff', 0.4), dark), '--on-light': readable(accent, mix(ice, '#ffffff', 0.8)),
    };
  }
  if (theme === 'house') {
    // The logo's palette: charcoal letters, tan inline, brown edge, on label paper
    const dark = readable(main, '#ffffff', 12), brown = mix(accent, '#281008', 0.5);
    const paper = readable(mix(accent, '#ffffff', 0.8), dark, 10), paper2 = readable(mix(accent, '#ffffff', 0.6), dark, 7);
    return {
      '--sky': accent, '--sky-top': brown, '--dark': dark, '--dark2': mix(dark, '#000000', 0.25),
      '--light': paper, '--light2': paper2, '--line': mix(accent, '#ffffff', 0.15),
      '--accent': accent, '--on-dark': readable(accent, dark), '--on-light': readable(brown, paper2),
    };
  }
  const dark = readable(main, '#ffffff', 13), dark2 = mix(dark, '#ffffff', 0.07);
  return {
    '--sky': dark, '--sky-top': mix(dark, '#000000', 0.45), '--dark': dark, '--dark2': dark2,
    '--light': '#f4ede0', '--light2': '#ede3d0', '--line': '#d9ccb2',
    '--accent': accent, '--on-dark': readable(mix(accent, '#ffffff', 0.2), dark2), '--on-light': readable(accent, '#ede3d0'),
  };
}

// ---- Words from the trip's own data ----
const at = iso => new Date(`${String(iso).slice(0, 10)}T12:00:00`);
const okDate = iso => !!iso && !Number.isNaN(at(iso).getTime());

/** "January 6–9, 2027" */
export function tripDates(trip) {
  const start = trip?.startDate || trip?.date;
  if (!okDate(start)) return '';
  const end = okDate(trip.endDate) && trip.endDate.slice(0, 10) > String(start).slice(0, 10) ? trip.endDate : null;
  const md = d => at(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const year = d => at(d).getFullYear();
  if (!end) return `${md(start)}, ${year(start)}`;
  if (year(start) !== year(end)) return `${md(start)}, ${year(start)} – ${md(end)}, ${year(end)}`;
  return at(start).getMonth() === at(end).getMonth() ? `${md(start)}–${at(end).getDate()}, ${year(end)}` : `${md(start)} – ${md(end)}, ${year(end)}`;
}

/** Whole days until the first day, or null once it's here */
export function daysToGo(trip, today = new Date()) {
  const start = trip?.startDate || trip?.date;
  if (!okDate(start)) return null;
  const noon = new Date(today); noon.setHours(12, 0, 0, 0);
  const n = Math.round((at(start) - noon) / 86400000);
  return n > 0 ? n : null;
}

const minutes = t => {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([ap])?/i.exec(t || '');
  if (!m) return null;
  const h = Number(m[1]);
  return (m[3] ? (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0) : h) * 60 + Number(m[2]);
};
/** The day's earliest tee time, as it was typed */
export const firstTee = round => (round?.groups || []).map(g => g.teeTime).filter(t => minutes(t) != null)
  .sort((a, b) => minutes(a) - minutes(b))[0] || '';

// The app's games (tournament-app utils/games): name, and whether it's a side game
const GAMES = {
  lownet: ['Low Net', 1], lowgross: ['Low Gross'], skins: ['Net Skins', 1], grossskins: ['Gross Skins', 1], ctp: ['Closest to the Pin', 1],
  bestball: ['Best Ball'], nassau: ['Nassau'], thirtyfourty: ['30/40 Ball'], teamstroke: ['Team Stroke Play'],
  teamstableford: ['Team Stableford'], rydercup: ['Ryder Cup'],
};
function dayGames(games, roundId) {
  const mine = (games || []).filter(g => (g.roundIds || [g.roundId]).includes(roundId)).map(g => GAMES[g.gameType]).filter(Boolean);
  const names = side => [...new Set(mine.filter(g => !!g[1] === side).map(g => g[0]))].join(' · ');
  return { main: names(false), side: names(true) };
}

const handicap = h => (h == null || Number.isNaN(Number(h)) ? '' : Number(h) < 0 ? `+${Math.abs(h).toFixed(1)}` : Number(h).toFixed(1));

// ---- Opening scenes (plain SVG and CSS, so the page needs no scripts) ----
function palm(x, base, height, lean) {
  const tx = x + lean * height, ty = base - height, w = height * 0.022, f = n => n.toFixed(1);
  const trunk = `M${f(x - w)} ${base}Q${f(x + lean * height * 0.2)} ${f(base - height * 0.55)} ${f(tx - w * 0.5)} ${f(ty)}L${f(tx + w * 0.5)} ${f(ty)}Q${f(x + lean * height * 0.2 + w * 1.6)} ${f(base - height * 0.55)} ${f(x + w)} ${base}Z`;
  // Each frond is a drooping blade: out along one curve, back along a thicker one
  const fronds = [-172, -150, -122, -96, -66, -38, -12, 14, 166].map((deg, i) => {
    const a = deg * Math.PI / 180, len = height * (0.34 + (i % 3) * 0.035), droop = len * 0.42;
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len + droop;
    const mx = tx + Math.cos(a) * len * 0.55, my = ty + Math.sin(a) * len * 0.75 - len * 0.05;
    return `M${f(tx)} ${f(ty)}Q${f(mx)} ${f(my)} ${f(ex)} ${f(ey)}Q${f(mx)} ${f(my + len * 0.2)} ${f(tx)} ${f(ty + w * 2)}Z`;
  });
  return trunk + fronds.join('');
}
const palms = side => `<svg class="palms ${side}" viewBox="0 0 400 500" preserveAspectRatio="x${side === 'left' ? 'Min' : 'Max'}YMax meet">${
  (side === 'left' ? [[52, 500, 420, 0.05], [150, 500, 285, -0.06], [235, 500, 190, 0.1]] : [[350, 500, 440, -0.06], [262, 500, 300, 0.07], [172, 500, 205, -0.1]])
    .map(p => `<path d="${palm(...p)}"/>`).join('')}</svg>`;
// The logo's two thin arcs: thick in the middle, a point at each end
const swoop = up => `<svg class="swoop" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><path d="${up ? 'M0 58Q500 -50 1000 58Q500 -36 0 58Z' : 'M0 2Q500 110 1000 2Q500 96 0 2Z'}"/></svg>`;
/**
 * The trip's name set like the logo: up to three lines, the first bowed up and the last bowed down.
 * Each letter is shifted and slanted to follow the curve.
 */
function labelTitle(name) {
  const words = name.trim().split(/\s+/);
  let lines = [name.trim()], best = Infinity;
  // Lines as even as they can be; short names stay on one
  const tries = [words.length < 2 || name.length < 9 ? [words] : null];
  for (let i = 1; i < words.length; i++) {
    tries.push([words.slice(0, i), words.slice(i)]);
    if (name.length > 26) for (let j = i + 1; j < words.length; j++) tries.push([words.slice(0, i), words.slice(i, j), words.slice(j)]);
  }
  for (const t of tries.filter(Boolean)) {
    const l = t.map(w => w.join(' ')), widest = Math.max(...l.map(x => x.length)) + l.length * 0.1;
    if (widest < best) { best = widest; lines = l; }
  }
  const bend = (line, dir) => {
    const mid = (line.length - 1) / 2 || 1, rise = Math.min(0.24, line.length * 0.02) * dir;
    return [...line].map((c, i) => {
      const t = (i - mid) / mid, slope = Math.atan((2 * rise * t) / (line.length * 0.26)) * 180 / Math.PI;
      return c === ' ' ? '<i>&nbsp;</i>' : `<i style="transform:translateY(${(rise * t * t).toFixed(3)}em) skewY(${slope.toFixed(1)}deg)">${esc(c)}</i>`;
    }).join('');
  };
  const n = Math.max(6, ...lines.map(l => l.length));
  return `<h1 aria-label="${esc(name)}" style="--n:${n};--lines:${lines.length}">${lines.map((l, i) =>
    `<span aria-hidden="true">${bend(l, i === 0 ? 1 : i === lines.length - 1 ? -1 : 0)}</span>`).join('')}</h1>`;
}
const SCENES = {
  house: () => '<div class="scene"></div>',
  sunset: () => `<div class="scene"><i class="sun"></i>${palms('left')}${palms('right')}</div>`,
  winter: () => '<div class="scene"><i class="hill far"></i><i class="hill near"></i></div>',
};
const snow = () => `<div class="snow" aria-hidden="true">${Array.from({ length: 46 }, (_, i) => {
  const n = k => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }; // scattered, but the same every time
  return `<i style="left:${(n(1) * 100).toFixed(1)}%;font-size:${(10 + n(2) * 15).toFixed(0)}px;animation-duration:${(9 + n(3) * 12).toFixed(1)}s;animation-delay:-${(n(4) * 21).toFixed(1)}s;--drift:${(n(5) * 120 - 60).toFixed(0)}px">${i % 5 < 2 ? '❄\uFE0E' : '•'}</i>`;
}).join('')}</div>`;

// ---- The page ----
const HOUSE_LOGO = 'bourbon-bogeys.svg';
const TITLES = { schedule: 'The Schedule', courses: 'The Courses', field: 'The Field', formats: 'Formats', rules: 'Rules', housing: 'Housing', places: 'Places' };
const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const count = (n, one) => (n ? `${WORDS[n] || n} ${one}${n === 1 ? '' : 's'}` : '');
const link = (url, label) => `<a class="more" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>`;
const el = (cls, value, tag = 'p') => (value ? `<${tag} class="${cls}">${esc(value)}</${tag}>` : '');
const RULE = '<i class="hr"></i>';

/** The trip's courses, once each, with every day they're played */
function coursesOf(days) {
  const courses = new Map();
  for (const d of days) {
    if (!d.course) continue;
    const c = courses.get(d.course) || { name: d.course, days: [], about: [], location: '', scorecardUrl: '' };
    c.days.push(d.dayNumber);
    if (d.about && !c.about.includes(d.about)) c.about.push(d.about);
    c.location ||= d.location;
    c.scorecardUrl ||= d.scorecardUrl;
    courses.set(d.course, c);
  }
  return [...courses.values()];
}

/** Each section with something in it: { id: { eyebrow, body } } */
function sections({ trip, rounds, games, players, tripInfo, tripPage }, days, courses) {
  const roundOf = Object.fromEntries((rounds || []).map(r => [r.id, r]));
  const out = {};
  const start = trip?.startDate || trip?.date;

  if (days.length) {
    out.schedule = {
      eyebrow: okDate(start) ? at(start).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'Day by day',
      body: `<div class="days">${days.map(d => {
        const g = dayGames(games, d.roundId), [weekday, date] = String(d.when || '').split(', ');
        const row = (k, v) => (v ? `<div class="row"><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '');
        return `<div class="day">${el('tag', date ? weekday : `Day ${d.dayNumber}`)}<h3 class="date">${esc(date || weekday || `Day ${d.dayNumber}`)}</h3>${RULE}
          ${el('name', d.course)}${el('where', d.location)}
          <dl>${row('First tee', firstTee(roundOf[d.roundId]))}${row('Game', g.main)}${row('Side games', g.side)}</dl></div>`;
      }).join('')}</div>`,
    };
  }

  if (courses.length) {
    out.courses = {
      eyebrow: tripPage?.place || 'Where we play',
      body: `<div class="courses">${courses.map(c => `<div class="course"><p class="badge">${c.days.length > 1 ? 'Days' : 'Day'} ${esc(c.days.join(' & '))}</p>
        <h3>${esc(c.name)}</h3>${el('where', c.location)}${c.about.length ? RULE : ''}${c.about.map(richText).join('')}
        ${c.scorecardUrl ? link(c.scorecardUrl, 'Scorecard') : ''}</div>`).join('')}</div>`,
    };
  }

  if (players?.length) {
    const list = [...players].sort((a, b) => (a.handicapIndex ?? 99) - (b.handicapIndex ?? 99) || String(a.lastName).localeCompare(String(b.lastName)));
    out.field = {
      eyebrow: `${count(list.length, 'player')}`,
      body: `<ul class="players">${list.map(p => `<li><b>${esc([p.firstName, p.lastName].filter(Boolean).join(' '))}</b>${
        handicap(p.handicapIndex) ? `<span><small>Index</small> ${handicap(p.handicapIndex)}</span>` : ''}</li>`).join('')}</ul>`,
    };
  }

  const formats = days.map(d => ({ d, f: tripPage?.formats?.[String(d.dayNumber)] || {} })).filter(x => x.f.title || x.f.text);
  if (formats.length) {
    out.formats = {
      eyebrow: 'Day by day',
      body: `<div class="formats">${formats.map(({ d, f }) => `<div class="format"><p class="badge">Day ${esc(d.dayNumber)}</p>
        <h3>${esc(f.title || d.when)}</h3>${el('where', d.course)}${RULE}${richText(f.text)}</div>`).join('')}</div>`,
    };
  }

  const rules = (tripPage?.rules || []).filter(r => r?.title || r?.text);
  if (rules.length) {
    out.rules = { eyebrow: 'How we play', body: `<div class="rules">${rules.map(r => `<div class="ruleRow"><h3>${esc(r.title)}</h3><div>${richText(r.text)}</div></div>`).join('')}</div>` };
  }

  const houses = tripHousing(tripInfo);
  if (houses.length) {
    out.housing = {
      eyebrow: 'Where we stay',
      body: `<div class="houses">${houses.map(h => `<div class="house"><h3>${esc(h.name)}</h3>${el('where', h.location)}${RULE}
        ${h.host ? `<p class="host"><small>Host</small> ${esc(h.host)}</p>` : ''}${h.address ? `<p>${esc(h.address)}</p>` : ''}${richText(h.notes)}
        ${h.mapUrl ? link(h.mapUrl, 'Directions') : ''}</div>`).join('')}</div>`,
    };
  }

  const places = tripPlaces(tripInfo);
  if (places.length) {
    out.places = {
      eyebrow: 'Where we eat, and more',
      body: `<div class="houses">${places.map(p => `<div class="house"><h3>${esc(p.name)}</h3>${RULE}${p.address ? `<p>${esc(p.address)}</p>` : ''}${richText(p.notes)}
        ${p.mapUrl ? link(p.mapUrl, 'Directions') : ''}</div>`).join('')}</div>`,
    };
  }
  return out;
}

/**
 * @param {{ trip: any, rounds: any[], games: any[], players: any[], tripInfo: any, tripPage: any }} data
 * @param {{ today?: Date, editing?: boolean }} [options] editing adds Edit buttons, and a strip
 *   for each section that's empty or turned off, so it can be opened
 * @returns {string} what goes inside <body>
 */
export function pageHtml(data, { today = new Date(), editing = false } = {}) {
  const { trip, tripInfo, tripPage } = data;
  const { theme } = lookOf(tripPage), winter = theme === 'winter', house = theme === 'house';
  const days = tripSchedule(data.rounds, tripInfo), courses = coursesOf(days);
  const made = sections(data, days, courses);
  const off = id => (tripPage?.hidden || []).includes(id);
  const shown = SECTIONS.filter(s => made[s.id] && !off(s.id));
  const name = trip?.name || trip?.tournamentName || 'Your trip';
  const logo = httpUrl(tripPage?.logoUrl), photo = httpUrl(tripPage?.photoUrl), togo = daysToGo(trip, today);
  const dates = tripDates(trip), year = /\d{4}$/.exec(dates)?.[0] || '';
  const edit = (id, label) => (editing ? `<button type="button" class="editHere" data-edit="${id}">Edit ${label}</button>` : '');
  const mark = id => (editing ? ` data-edit="${id}"` : '');

  const links = shown.map(s => `<a href="#${s.id}">${s.name}</a>`).join('');
  const stats = [[togo, togo === 1 ? 'Day to go' : 'Days to go'], [data.players?.length, 'Players'], [courses.length, courses.length === 1 ? 'Course' : 'Courses'], [days.length, 'Days of golf']]
    .filter(([n]) => n).map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
  const title = `<h1${name.length > 24 ? ' class="long"' : ''}>${esc(name)}</h1>`;
  const scene = photo ? `<div class="scene photo"><img src="${esc(photo)}" alt=""></div>` : SCENES[theme]();
  const logoImg = logo ? `<img class="logo" src="${esc(logo)}" alt="">` : '';

  const topDates = [name.includes(year) ? dates : dates.replace(/, \d{4}$/, ''), count(courses.length, 'course'), count(days.length, 'day')].filter(Boolean);
  const hero = house
    ? `<header id="top"${mark('top')}>${scene}<div class="hero label">${logoImg || `<img class="maker" src="${HOUSE_LOGO}" alt="Bourbon and Bogeys">`}
        <p class="eyebrow">${logo ? 'Bourbon &amp; Bogeys presents' : 'Presents'}</p>${swoop(true)}${labelTitle(name)}${swoop(false)}${el('tagline', tripPage?.tagline)}
        <div class="strip"><span>${esc(tripPage?.place)}</span><b>${esc(dates || 'Dates to come')}</b><span>${esc(count(days.length, 'day'))}</span></div></div>${edit('top', 'the top')}</header>
      ${stats ? `<div class="stats">${stats}</div>` : ''}`
    : winter
    ? `<header id="top"${mark('top')}>${scene}<div class="hero">${el('eyebrow', tripPage?.place)}${logoImg}${title}${el('tagline', tripPage?.tagline)}
        ${el('dates', dates)}${stats ? `<div class="stats">${stats}</div>` : ''}<nav class="chips" aria-label="Sections">${links}</nav></div>${edit('top', 'the top')}</header>`
    : `<header id="top"${mark('top')}>${scene}<div class="hero">${logoImg}${el('eyebrow', tripPage?.place)}${title}${name.includes(year) ? '' : el('year', year)}
        <div class="gem"><i></i></div>${el('tagline', tripPage?.tagline)}
        ${el('dates', topDates.join('  ·  '))}</div>${edit('top', 'the top')}</header>
      ${stats ? `<div class="stats">${stats}</div>` : ''}`;
  const menu = winter ? snow() : `<nav class="menu"><a class="brand" href="#top"><b>${esc(name)}</b>${el('', [tripPage?.place, year].filter(Boolean).join(' · '), 'span')}</a><div class="links">${links}</div></nav>`;

  return `${menu}${hero}${tripInfo?.intro ? `<div class="welcome"${mark('top')}>${richText(tripInfo.intro)}</div>` : ''}${
    shown.map((s, i) => `<section id="${s.id}" class="${i % 2 ? 'light' : 'dark'}"${mark(s.id)}><div class="wrap"><div class="head"><p class="eyebrow">${esc(made[s.id].eyebrow)}</p>
      <h2>${TITLES[s.id]}</h2></div>${made[s.id].body}</div>${edit(s.id, s.name.replace('The ', 'the ').toLowerCase())}</section>`).join('')}${
    editing ? SECTIONS.filter(s => !shown.includes(s)).map(s => `<button type="button" class="missing" data-edit="${s.id}"><b>${s.name}</b> ${
      off(s.id) ? 'Turned off. Players won\'t see it.' : 'Nothing here yet. Players won\'t see it.'}<span>${made[s.id] ? 'Open' : 'Add'}</span></button>`).join('') : ''
  }<footer><b>${esc(name)}</b><span>${esc(dates)}</span><i class="hr"></i>${house ? `<img src="${HOUSE_LOGO}" alt="Bourbon and Bogeys">` : '<small>Bourbon &amp; Bogeys Golf</small>'}</footer>`;
}
