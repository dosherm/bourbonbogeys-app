// The trip page editor: the page itself fills the screen. Clicking a part of it opens
// that part's fields in a drawer beside it.
import * as store from './store.js?v=1';
import { fontLink, esc, pageHtml, pageVars, tripDates } from './page.js?v=1';
import { KINDS, PictureProblem, preparePicture } from './picture.js?v=1';
import { emptyHouse, emptyPlace, formToTripInfo, tripInfoToForm, tripSchedule } from './tripInfo.js?v=1';
import { fingerprint, formToTripPage, lookOf, SECTIONS, themeOf, THEMES, tripPageToForm } from './tripPage.js?v=1';

const $ = id => document.getElementById(id);
const screens = ['loading', 'signIn', 'noAccess', 'editor'];
const showScreen = id => screens.forEach(s => { $(s).hidden = s !== id; });

let data = null;      // { trip, rounds, games, players } as loaded
let days = [];        // the trip's days, for the form
let form = null;      // { info, page }: every field as text
let opened = '';      // the form as loaded or last saved, to know if anything changed
let errors = {};      // by field path, such as "info.websiteUrl"
let busy = false;
let uploading = {};   // pictures on their way up, by field: { logoUrl: true }
let uploaded = [];    // addresses uploaded since the last save
let panel = null;     // the open drawer: 'top', 'design' or a section's id

const changed = () => !!form && (fingerprint(form) !== opened || Object.keys(uploading).length > 0);
const setStatus = (text, bad = false) => { $('status').textContent = text; $('status').classList.toggle('bad', bad); };
const at = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
function put(obj, path, value) {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((o, k) => o[k], obj)[last] = value;
}

// ---------- The form ----------

function field(path, label, { type = 'text', placeholder = '' } = {}) {
  const v = at(form, path), id = `f-${path}`, bad = errors[path];
  const attrs = `id="${id}" data-path="${path}" ${bad ? `aria-invalid="true" aria-describedby="${id}-e"` : ''}`;
  const input = type === 'long' ? `<textarea ${attrs} placeholder="${esc(placeholder)}">${esc(v)}</textarea>`
    : type === 'color' ? `<input ${attrs} type="color" value="${esc(v)}">`
      : `<input ${attrs} type="text" ${type === 'web' ? 'inputmode="url" autocapitalize="none" spellcheck="false"' : ''} value="${esc(v)}" placeholder="${esc(placeholder)}">`;
  return `<div><label for="${id}">${esc(label)}</label>${input}<p class="error" id="${id}-e">${esc(bad || '')}</p></div>`;
}
/** A picture: drop or choose a file, see it, replace it or remove it */
function picture(key, label, hint) {
  const path = `page.${key}`, url = at(form, path), bad = errors[path], going = uploading[key];
  return `<div class="picture" data-drop="${key}" ${going ? 'aria-busy="true"' : ''}><h3>${label}</h3><p class="hint">${hint}</p>
    ${url && !going ? `<img src="${esc(url)}" alt="">` : ''}
    <div class="pictureButtons"><label class="upload ${going ? 'off' : ''}"><input type="file" accept="image/*" data-file="${key}" ${going ? 'disabled' : ''} ${bad ? `aria-invalid="true" aria-describedby="f-${path}-e"` : ''}>${going ? 'Uploading…' : url ? 'Replace' : `Upload ${KINDS[key].name}`}</label>
    ${url && !going ? `<button type="button" class="remove" data-clear="${key}">Remove</button>` : ''}</div>
    <p class="error" id="f-${path}-e" role="alert">${esc(bad || '')}</p></div>`;
}
const check = (path, label) => `<label class="check"><input type="checkbox" data-path="${path}" ${at(form, path) ? 'checked' : ''}>${esc(label)}</label>`;
const item = (title, body, remove) => `<div class="item"><div class="itemHead"><h3>${esc(title)}</h3>${remove ? `<button type="button" class="remove" data-remove="${remove}" aria-label="Remove ${esc(title)}">Remove</button>` : ''}</div>${body}</div>`;

const dayTitle = d => [`Day ${d.dayNumber}`, d.when].filter(Boolean).join(' · ');
const perDay = draw => days.map(draw).join('') || '<p class="hint">Add the trip\'s days in the app first (Admin › Setup › Days).</p>';
const fromApp = text => `<p class="hint">${text}</p>`;

// Each drawer: its title and its fields
const PANELS = {
  top: ['Top of the page', () => `
    ${fromApp('The trip\'s name and dates come from the app.')}
    ${field('page.tagline', 'Tagline', { placeholder: 'Sixteen players, four courses, one champion' })}
    ${field('page.place', 'Where', { placeholder: 'Southwest Florida' })}
    ${field('info.intro', 'Welcome message (also in the app)', { type: 'long', placeholder: 'Four days of golf in the sun' })}
    ${field('info.websiteUrl', 'Website link in the app', { type: 'web', placeholder: 'example.com' })}`],
  design: ['Design', () => `
    <fieldset class="themes"><legend class="hint">Changes the whole page</legend>${THEMES.map(t => `<label><input type="radio" name="theme" value="${t.id}" ${form.page.look.theme === t.id ? 'checked' : ''}>
      <span class="swatch ${t.id}" aria-hidden="true">Golf</span><span>${esc(t.name)}<small>${esc(t.note)}</small></span></label>`).join('')}</fieldset>
    <div class="two">${field('page.look.main', 'Main color', { type: 'color' })}${field('page.look.accent', 'Accent color', { type: 'color' })}</div>
    <button type="button" class="plain" data-colors>Use the design's own colors</button>
    ${picture('logoUrl', 'Trip logo', 'A see-through background looks best.')}
    ${picture('photoUrl', 'Cover photo', 'Goes behind the trip\'s name. A wide one works best.')}`],
  schedule: ['Schedule', () => fromApp('Days, courses, tee times and games come from the app, and update here when you change them there.')],
  courses: ['Courses', () => fromApp('Players see this in the app too.') + perDay(d => item(`${dayTitle(d)}: ${d.course || 'no course yet'}`, `
    ${field(`info.days.${d.dayNumber}.location`, 'Town', { placeholder: 'Naples, FL' })}
    ${field(`info.days.${d.dayNumber}.about`, 'About the course', { type: 'long' })}
    ${field(`info.days.${d.dayNumber}.scorecardUrl`, 'Scorecard link', { type: 'web', placeholder: 'The club\'s scorecard page or PDF' })}`))],
  field: ['The Field', () => fromApp('Players and handicaps come from the app.')],
  formats: ['Formats', () => perDay(d => item(dayTitle(d), `
    ${field(`page.formats.${d.dayNumber}.title`, 'Name of the format', { placeholder: 'Team Stableford' })}
    ${field(`page.formats.${d.dayNumber}.text`, 'How it works', { type: 'long', placeholder: 'Start a line with - for a list. **Bold** works too.' })}`))],
  rules: ['Rules', () => `${form.page.rules.map((r, i) => item(r.title.trim() || `Rule ${i + 1}`, `
    ${field(`page.rules.${i}.title`, 'Heading', { placeholder: 'Handicaps and tees' })}
    ${field(`page.rules.${i}.text`, 'Details', { type: 'long', placeholder: 'Start a line with - for a list. **Bold** works too.' })}`, `page.rules.${i}`)).join('')}
    <button type="button" class="add" data-add="rule">+ Add a rule</button>`],
  housing: ['Housing', () => `${fromApp('Players see this in the app too.')}${form.info.housing.map((h, i) => item(h.name.trim() || `House ${i + 1}`, `
    ${field(`info.housing.${i}.name`, 'Name', { placeholder: 'Lake house' })}
    ${field(`info.housing.${i}.host`, 'Host')}
    ${field(`info.housing.${i}.location`, 'Town')}
    ${field(`info.housing.${i}.address`, 'Address', { placeholder: 'Gives players a Directions link' })}
    ${field(`info.housing.${i}.mapUrl`, 'Map link', { type: 'web', placeholder: 'Only if the address isn\'t enough' })}
    ${field(`info.housing.${i}.notes`, 'Notes', { type: 'long' })}`, `info.housing.${i}`)).join('')}
    <button type="button" class="add" data-add="house">+ Add a house</button>`],
  places: ['Places', () => `${fromApp('Restaurants, or anywhere else players need to get to. They show in the app under More › Addresses.')}${form.info.places.map((p, i) => item(p.name.trim() || `Place ${i + 1}`, `
    ${field(`info.places.${i}.name`, 'Name', { placeholder: 'The restaurant\'s name' })}
    ${field(`info.places.${i}.address`, 'Address', { placeholder: 'Street and town, for directions' })}
    ${field(`info.places.${i}.notes`, 'Notes', { type: 'long', placeholder: 'Thursday dinner, 7:00' })}`, `info.places.${i}`)).join('')}
    <button type="button" class="add" data-add="place">+ Add a place</button>`],
};
/** The drawer a field is in */
const panelOf = path => (/^page\.(look|logoUrl|photoUrl)/.test(path) ? 'design' : /^info\.days/.test(path) ? 'courses'
  : /^page\.formats/.test(path) ? 'formats' : /^page\.rules/.test(path) ? 'rules' : /^info\.housing/.test(path) ? 'housing' : /^info\.places/.test(path) ? 'places' : 'top');

function drawForm() {
  $('drawer').hidden = !panel;
  if (!panel) return;
  const [title, body] = PANELS[panel];
  $('drawerTitle').textContent = title;
  $('form').innerHTML = (SECTIONS.some(s => s.id === panel) ? check(`page.show.${panel}`, 'Show this section') : '') + body();
}

function openPanel(id) {
  if (!form || busy) return;
  const same = panel === id;
  panel = id;
  if (!same) { drawForm(); $('form').scrollTop = 0; }
  outline();
  // The page narrows for the drawer, so bring the part being edited back into view
  if (!same && id && id !== 'design') setTimeout(() => $('frame').contentDocument.getElementById(id)?.scrollIntoView({ block: 'start' }), 60);
}
const outline = () => $('frame').contentDocument.querySelectorAll('[data-edit]').forEach(e => e.classList.toggle('on', e.dataset.edit === panel));
function closePanel() {
  const was = panel;
  openPanel(null);
  $('frame').contentDocument.querySelector(`button[data-edit="${was}"]`)?.focus({ preventScroll: true });
}
$('design').addEventListener('click', () => (panel === 'design' ? closePanel() : openPanel('design')));
$('done').addEventListener('click', closePanel);
$('drawer').addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); });

/** Switch design. Colors that were the old design's own become the new one's; picked colors stay. */
function pickTheme(id) {
  const old = themeOf(form.page.look.theme), next = themeOf(id), { look } = form.page;
  for (const k of ['main', 'accent']) if (look[k] === old[k]) look[k] = next[k];
  look.theme = id;
}

$('form').addEventListener('submit', e => { e.preventDefault(); save(); });
$('form').addEventListener('input', e => {
  if (busy) return;
  if (e.target.name === 'theme') {
    pickTheme(e.target.value);
    for (const k of ['main', 'accent']) $(`f-page.look.${k}`).value = form.page.look[k];
    return refresh();
  }
  const { path } = e.target.dataset;
  if (!path) return;
  put(form, path, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
  if (errors[path]) {
    delete errors[path];
    e.target.removeAttribute('aria-invalid');
    $(`f-${path}-e`).textContent = '';
  }
  // Keep a rule's, house's or place's heading in step with its name
  const named = /^(page\.rules|info\.housing|info\.places)\.(\d+)\.(title|name)$/.exec(path);
  if (named) e.target.closest('.item').querySelector('h3').textContent = e.target.value.trim() || `${{ 'page.rules': 'Rule', 'info.housing': 'House', 'info.places': 'Place' }[named[1]]} ${Number(named[2]) + 1}`;
  refresh();
});
async function upload(key, file) {
  if (!file || busy || uploading[key]) return;
  const mine = form, tripId = data.trip.id, path = `page.${key}`;
  const redraw = () => { if (form === mine && panel === 'design') drawForm(); };
  delete errors[path];
  uploading[key] = true;
  redraw();
  refresh();
  try {
    const url = await store.uploadPicture(tripId, KINDS[key].name, await preparePicture(file, key));
    if (form === mine) {
      uploaded.push(url);
      put(form, path, url);
    } else store.deletePicture(tripId, url).catch(() => {}); // the trip was closed meanwhile
  } catch (e) {
    if (!(e instanceof PictureProblem)) console.error(e);
    if (form === mine) {
      errors[path] = e instanceof PictureProblem ? e.message
        : e.code === 'storage/unauthorized' ? 'This account can\'t add pictures.' : 'Didn\'t upload. Check your connection and try again.';
    }
  }
  if (form !== mine) return;
  delete uploading[key];
  redraw();
  refresh();
}
$('form').addEventListener('change', e => { if (e.target.dataset.file) upload(e.target.dataset.file, e.target.files[0]); });
const dropSpot = e => e.target.closest?.('[data-drop]');
$('drawer').addEventListener('dragover', e => { e.preventDefault(); $('form').querySelectorAll('[data-drop]').forEach(d => d.classList.toggle('over', d === dropSpot(e))); });
$('drawer').addEventListener('dragleave', e => dropSpot(e)?.classList.remove('over'));
$('drawer').addEventListener('drop', e => {
  e.preventDefault(); // or the browser opens the file and leaves the page
  dropSpot(e)?.classList.remove('over');
  if (dropSpot(e)) upload(dropSpot(e).dataset.drop, e.dataTransfer.files[0]);
});

$('form').addEventListener('click', e => {
  const { clear } = e.target.dataset;
  if (clear && !busy) {
    put(form, `page.${clear}`, '');
    delete errors[`page.${clear}`];
    drawForm();
    return refresh();
  }
  if ('colors' in e.target.dataset && !busy) {
    const { main, accent } = themeOf(form.page.look.theme);
    Object.assign(form.page.look, { main, accent });
    drawForm();
    return refresh();
  }
  const { add, remove } = e.target.dataset;
  if (busy || (!add && !remove)) return;
  let focus;
  if (add === 'rule') focus = `f-page.rules.${form.page.rules.push({ title: '', text: '' }) - 1}.title`;
  if (add === 'house') focus = `f-info.housing.${form.info.housing.push(emptyHouse()) - 1}.name`;
  if (add === 'place') focus = `f-info.places.${form.info.places.push(emptyPlace()) - 1}.name`;
  if (remove) {
    const [where, i] = [remove.replace(/\.\d+$/, ''), Number(remove.split('.').pop())];
    const { was, ...typed } = at(form, remove);
    if (Object.values(typed).some(v => String(v).trim()) && !confirm(`Remove ${(typed.name || typed.title || '').trim() || 'this'}?`)) return;
    at(form, where).splice(i, 1);
    errors = {}; // they're by position; saving checks again
  }
  drawForm();
  if (focus) $(focus).focus();
  refresh();
});

// ---------- The page ----------

let timer = null;
function refresh() {
  const waiting = Object.keys(uploading).length > 0;
  $('save').disabled = busy || waiting || !changed();
  if (!busy) setStatus(waiting ? 'Uploading…' : changed() ? 'Unsaved changes' : '');
  clearTimeout(timer);
  timer = setTimeout(drawPreview, 120);
}

function drawPreview() {
  const page = $('frame').contentDocument;
  if (!form || !page?.body) return;
  // Draw what's typed, even while a field still has a problem
  const tripInfo = formToTripInfo(form.info, data.trip.tripInfo).tripInfo;
  const tripPage = formToTripPage(form.page, data.trip.tripPage).tripPage;
  const root = page.documentElement;
  for (const [k, v] of Object.entries(pageVars(tripPage))) root.style.setProperty(k, v);
  const fonts = page.getElementById('fonts'), href = fontLink(tripPage);
  if (fonts.getAttribute('href') !== href) fonts.setAttribute('href', href);
  page.body.dataset.theme = lookOf(tripPage).theme;
  // Replace only the parts that changed, so the rest doesn't flicker
  const next = page.createElement('body');
  next.innerHTML = pageHtml({ ...data, tripInfo, tripPage }, { editing: true });
  const now = [...page.body.children];
  const parts = [...next.children];
  if (now.length !== parts.length) page.body.replaceChildren(...parts);
  else parts.forEach((part, i) => { now[i].classList.remove('on'); if (!now[i].isEqualNode(part)) now[i].replaceWith(part); });
  outline();
}

let size = 'computer';
function fitPreview() {
  const box = $('stage').getBoundingClientRect();
  if (!box.width) return;
  const width = size === 'phone' ? 390 : Math.max(innerWidth > 860 ? 1000 : 390, box.width);
  const scale = Math.min(1, box.width / width), frame = $('frame');
  frame.style.width = `${width}px`;
  frame.style.height = `${box.height / scale}px`;
  frame.style.transform = `scale(${scale}) translateX(-50%)`;
}
new ResizeObserver(fitPreview).observe($('stage'));
const press = (buttons, on) => buttons.forEach(b => b.setAttribute('aria-pressed', String(b === on)));
document.querySelectorAll('[data-size]').forEach(b => b.addEventListener('click', () => {
  size = b.dataset.size;
  press(document.querySelectorAll('[data-size]'), b);
  fitPreview();
}));
const frameReady = new Promise(done => {
  $('frame').addEventListener('load', () => {
    const page = $('frame').contentDocument;
    page.addEventListener('click', e => {
      const a = e.target.closest?.('a');
      if (a) {
        // The menu works; links off the page don't go anywhere while editing
        e.preventDefault();
        const to = a.getAttribute('href');
        if (to.startsWith('#')) return page.getElementById(to.slice(1))?.scrollIntoView();
      }
      const id = e.target.closest?.('[data-edit]')?.dataset.edit;
      if (id) openPanel(id);
    });
    page.addEventListener('keydown', e => { if (e.key === 'Escape' && panel) closePanel(); });
    done();
  }, { once: true });
  $('frame').srcdoc = '<!doctype html><html lang="en"><head><link id="fonts" rel="stylesheet"><link rel="stylesheet" href="page.css?v=1"><link rel="stylesheet" href="edit.css?v=1"></head><body></body></html>';
});

// ---------- Opening and saving ----------

function startForm() {
  days = tripSchedule(data.rounds, data.trip.tripInfo).filter(d => d.dayNumber != null);
  const numbers = days.map(d => d.dayNumber);
  form = { info: tripInfoToForm(data.trip.tripInfo, numbers), page: tripPageToForm(data.trip.tripPage, numbers) };
  opened = fingerprint(form);
  errors = {};
  uploading = {};
  uploaded = [];
  drawForm();
  refresh();
}

const say = text => { $('message').textContent = text; $('message').hidden = !text; $('design').disabled = !!text; };

async function openTrip(id) {
  form = null;
  panel = null;
  drawForm();
  say('Loading the trip…');
  $('save').disabled = true;
  setStatus('');
  try {
    const loaded = await store.loadTrip(id);
    if ($('trip').value !== id) return; // another trip was picked meanwhile
    data = loaded;
    await frameReady;
    startForm();
    say('');
    $('frame').contentDocument.documentElement.scrollTop = 0;
    history.replaceState(null, '', `?t=${encodeURIComponent(id)}`);
    document.title = `${data.trip.name || 'Trip'} · Trip page editor`;
  } catch (e) {
    console.error(e);
    say('Couldn\'t load this trip. Check your connection and pick it again.');
    setStatus('Not loaded', true);
  }
}

async function save() {
  if (busy || Object.keys(uploading).length || !changed()) return;
  const info = formToTripInfo(form.info, data.trip.tripInfo), page = formToTripPage(form.page, data.trip.tripPage);
  errors = {
    ...Object.fromEntries(Object.entries(info.errors).map(([k, v]) => [`info.${k}`, v])),
    ...Object.fromEntries(Object.entries(page.errors).map(([k, v]) => [`page.${k}`, v])),
  };
  if (Object.keys(errors).length) {
    const wrong = Object.keys(errors);
    openPanel(wrong.map(panelOf).includes(panel) ? panel : panelOf(wrong[0]));
    drawForm();
    $('form').querySelector('[aria-invalid]')?.focus();
    setStatus('Not saved: fix the fields in red', true);
    return;
  }
  busy = true;
  $('save').disabled = true;
  $('form').inert = true;
  $('trip').disabled = true;
  setStatus('Saving…');
  let message = 'Saved', bad = false;
  try {
    await store.saveTrip(data.trip.id, { tripInfo: info.tripInfo, tripPage: page.tripPage }, data.trip);
    // Pictures this save dropped, or that were tried and swapped out, aren't used any more
    const was = data.trip.tripPage, kept = page.tripPage;
    for (const url of new Set([was?.logoUrl, was?.photoUrl, ...uploaded])) {
      if (url && url !== kept?.logoUrl && url !== kept?.photoUrl) store.deletePicture(data.trip.id, url).catch(e => console.error(e));
    }
    data.trip = { ...data.trip, tripInfo: info.tripInfo ?? undefined, tripPage: page.tripPage ?? undefined };
    startForm();
  } catch (e) {
    console.error(e);
    bad = true;
    message = e.code === 'changed' ? 'Not saved: this trip was changed somewhere else. Copy what you need, then reload the page.'
      : e.code === 'permission-denied' ? 'Not saved: this account can\'t change the trip.'
        : 'Not saved. Check your connection and try again.';
  }
  busy = false;
  $('form').inert = false;
  $('trip').disabled = false;
  refresh();
  setStatus(message, bad);
}

$('save').addEventListener('click', save);
const okToLeave = () => !changed() || confirm('Leave without saving your changes?');
window.addEventListener('beforeunload', e => { if (changed()) e.preventDefault(); });
$('trip').addEventListener('change', () => {
  if (!$('trip').value) $('trip').value = data?.trip.id || '';
  else if (okToLeave()) openTrip($('trip').value);
  else $('trip').value = data.trip.id;
});

// ---------- Signing in ----------

$('signInForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('signInError').textContent = '';
  $('signInButton').disabled = true;
  try {
    await store.signIn($('email').value.trim(), $('password').value);
  } catch (err) {
    $('signInError').textContent = err.code === 'auth/network-request-failed' ? 'No connection. Try again.' : 'Sign-in failed. Check the email and password.';
  }
  $('password').value = '';
  $('signInButton').disabled = false;
});
$('signOut').addEventListener('click', () => { if (okToLeave()) { form = null; store.leave(); } });
$('otherAccount').addEventListener('click', () => store.leave());

store.watchUser(async user => {
  if (!user) return showScreen('signIn');
  if (user.error || !user.trips.length) {
    if (user.error) console.error(user.error);
    $('noAccessTitle').textContent = user.error ? "Couldn't load your trips" : 'No trips yet';
    $('noAccessWho').textContent = user.error
      ? `Signed in as ${user.email}, but your trips couldn't be loaded. Check your connection and reload the page.`
      : `Signed in as ${user.email}. This account doesn't run any trips yet. Ask the organizer to add you to yours.`;
    return showScreen('noAccess');
  }
  if (form) return; // already editing
  showScreen('editor');
  try {
    const trips = await store.listTrips(user.trips);
    const asked = new URLSearchParams(location.search).get('t');
    const has = trips.some(t => t.id === asked);
    $('trip').innerHTML = `${has ? '' : '<option value="">Pick a trip…</option>'}${trips.map(t =>
      `<option value="${esc(t.id)}">${esc(t.name)}${t.start ? ` (${esc(tripDates({ startDate: t.start }))})` : ''}</option>`).join('')}`;
    if (has) { $('trip').value = asked; openTrip(asked); } else say('Pick a trip above to edit its page.');
  } catch (e) {
    console.error(e);
    say('Couldn\'t load your trips. Check your connection and reload the page.');
  }
});
