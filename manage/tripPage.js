/**
 * The website-only part of a trip, saved as tournament.tripPage. What the app shows
 * too (welcome line, course notes, housing) is tournament.tripInfo (tripInfo.js).
 *
 *   tripPage: {
 *     tagline?: string, place?: string,         // under the title: "Southwest Florida"
 *     logoUrl?: string, photoUrl?: string,      // photoUrl replaces the theme's opening scene
 *     look?: { theme?: 'house' | 'sunset' | 'winter', main?: '#rrggbb', accent?: '#rrggbb' },
 *     formats?: { [dayNumber]: { title?, text? } },
 *     rules?: [{ title, text? }],
 *     hidden?: string[],                        // sections turned off (SECTIONS ids)
 *   }
 *
 * Everything is optional: a trip with no tripPage still gets a page, from its days and players.
 */
import { cleanWebAddress } from './tripInfo.js?v=1';

export const SECTIONS = [
  { id: 'schedule', name: 'Schedule' },
  { id: 'courses', name: 'Courses' },
  { id: 'field', name: 'The Field' },
  { id: 'formats', name: 'Formats' },
  { id: 'rules', name: 'Rules' },
  { id: 'housing', name: 'Housing' },
  { id: 'places', name: 'Places' },
];
/** Complete designs, each with the colors it starts from. The first is the default. */
export const THEMES = [
  { id: 'house', name: 'Bourbon & Bogeys', note: 'The logo\'s label lettering, charcoal and tan', main: '#242424', accent: '#c8b897' },
  { id: 'sunset', name: 'Sunset', note: 'Palms at dusk, classic lettering', main: '#0d1b2b', accent: '#b8943f' },
  { id: 'winter', name: 'Winter', note: 'Snowfall, script lettering', main: '#c3dbe6', accent: '#4f7f97' },
];
export const themeOf = id => THEMES.find(t => t.id === id) || THEMES[0];

const text = v => (v == null ? '' : String(v));
const isColor = v => /^#[0-9a-f]{6}$/i.test(text(v));

/** The look to draw with, whatever is saved */
export function lookOf(tripPage) {
  const look = tripPage?.look || {}, theme = themeOf(look.theme);
  return {
    theme: theme.id,
    main: isColor(look.main) ? look.main : theme.main,
    accent: isColor(look.accent) ? look.accent : theme.accent,
  };
}

/** What the form shows: every field filled in, with an entry for each of the trip's days */
export function tripPageToForm(tripPage, dayNumbers) {
  return {
    tagline: text(tripPage?.tagline),
    place: text(tripPage?.place),
    logoUrl: text(tripPage?.logoUrl),
    photoUrl: text(tripPage?.photoUrl),
    look: lookOf(tripPage),
    formats: Object.fromEntries(dayNumbers.map(n => {
      const f = tripPage?.formats?.[String(n)];
      return [String(n), { title: text(f?.title), text: text(f?.text) }];
    })),
    rules: (tripPage?.rules || []).filter(Boolean).map(r => ({ title: text(r.title), text: text(r.text), was: r })),
    show: Object.fromEntries(SECTIONS.map(s => [s.id, !(tripPage?.hidden || []).includes(s.id)])),
  };
}

/** Copy `old`, with each field set to its trimmed text, or removed when it's empty */
function withFields(old, values) {
  const out = { ...(old || {}) };
  for (const [k, v] of Object.entries(values)) {
    const t = text(v).trim();
    if (t) out[k] = t;
    else delete out[k];
  }
  return out;
}
const setOrDrop = (obj, key, value, keep) => { if (keep) obj[key] = value; else delete obj[key]; };

/**
 * What to save from the form, and what's wrong with it. Empty parts and default choices are
 * left out; anything saved that the form doesn't show is kept. tripPage is null when nothing is left.
 */
export function formToTripPage(form, saved) {
  const errors = {};
  const logo = cleanWebAddress(form.logoUrl);
  if (logo === null) errors.logoUrl = 'This isn\'t a web address. It should look like example.com/logo.png';
  const photo = cleanWebAddress(form.photoUrl);
  if (photo === null) errors.photoUrl = 'This isn\'t a web address. It should look like example.com/photo.jpg';
  const page = withFields(saved, { tagline: form.tagline, place: form.place, logoUrl: logo || '', photoUrl: photo || '' });

  const look = { ...(saved?.look || {}) };
  const theme = themeOf(form.look.theme);
  setOrDrop(look, 'theme', theme.id, theme !== THEMES[0]);
  for (const k of ['main', 'accent']) setOrDrop(look, k, form.look[k], form.look[k] !== theme[k]);
  for (const k of ['main', 'accent']) if (!isColor(form.look[k])) errors[`look.${k}`] = 'Pick a color';
  setOrDrop(page, 'look', look, Object.keys(look).length);

  const formats = { ...(saved?.formats || {}) };
  for (const [n, f] of Object.entries(form.formats)) {
    const day = withFields(formats[n], { title: f.title, text: f.text });
    setOrDrop(formats, n, day, Object.keys(day).length);
  }
  setOrDrop(page, 'formats', formats, Object.keys(formats).length);

  const rules = [];
  form.rules.forEach((r, i) => {
    if (!text(r.title).trim() && !text(r.text).trim()) return;
    if (!text(r.title).trim()) errors[`rules.${i}.title`] = 'Give this rule a heading, or remove it';
    rules.push(withFields(r.was, { title: r.title, text: r.text }));
  });
  setOrDrop(page, 'rules', rules, rules.length);

  const known = SECTIONS.map(s => s.id);
  const before = saved?.hidden || [];
  const off = id => form.show[id] === false;
  const hidden = [...before.filter(id => !known.includes(id) || off(id)), ...known.filter(id => off(id) && !before.includes(id))];
  setOrDrop(page, 'hidden', hidden, hidden.length);

  return { tripPage: Object.keys(page).length ? page : null, errors };
}

/** Same text for the same data, whatever order its fields come back in; for spotting changes */
export function fingerprint(value) {
  if (Array.isArray(value)) return `[${value.map(fingerprint).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${fingerprint(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
