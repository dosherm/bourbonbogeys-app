/**
 * Trip Info: the "what, where and when" of a trip, the same things the trip's
 * website shows (schedule, courses, housing), for the Trip Info screen.
 *
 * The schedule comes from the trip's days (rounds); everything else is saved on
 * the trip as tournament.tripInfo (edited in Admin › Setup › Trip Info, or set with
 * scripts/setTripInfo.mjs):
 *
 *   tripInfo: {
 *     intro?: string,                       // a line or two at the top
 *     websiteUrl?: string,                  // the trip's website: events.bourbonbogeys.com/<trip>
 *                                           // from 2027 on (Naples 2027 is still naples.bourbonbogeys.com)
 *     days?: { [dayNumber]: {               // keyed by round.roundNumber ("1", "2", …)
 *       location?: string,                  // "Fort Myers, FL"
 *       about?: string,                     // a short description of the course
 *       scorecardUrl?: string,              // the club's scorecard (PDF or page)
 *     } },
 *     housing?: [{ name, location?, host?, address?, mapUrl?, notes? }],
 *     places?: [{ name, address?, notes? }], // restaurants and anywhere else worth directions
 *   }
 *
 * Every part is optional: a trip with no tripInfo still gets its schedule.
 */

/** "2027-01-06" or a Date-like string → "Wednesday, Jan 6" (noon, so no time-zone slip) */
export function dayLabel(date) {
  if (!date) return '';
  const d = new Date(`${String(date).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

const httpUrl = url => (typeof url === 'string' && /^https?:\/\//i.test(url.trim()) ? url.trim() : null);

/**
 * The schedule, one entry per day in order, with the player's own group if they have one.
 * @param {any[]} rounds - the trip's rounds
 * @param {any} tripInfo - tournament.tripInfo (or nothing)
 * @param {string} [playerId] - the signed-in player
 */
export function tripSchedule(rounds, tripInfo, playerId) {
  return [...(rounds || [])]
    .sort((a, b) => (a.roundNumber ?? 0) - (b.roundNumber ?? 0))
    .map(r => {
      const extra = tripInfo?.days?.[String(r.roundNumber)] || {};
      const group = playerId ? (r.groups || []).find(g => (g.players || []).includes(playerId)) : null;
      return {
        roundId: r.id,
        dayNumber: r.roundNumber ?? null,
        when: dayLabel(r.date),
        course: r.clubName || r.courseName || r.name || '',
        courseDetail: r.clubName && r.courseName && r.courseName !== r.clubName ? r.courseName : '',
        location: extra.location || '',
        about: extra.about || '',
        scorecardUrl: httpUrl(extra.scorecardUrl),
        group: group
          ? { name: group.name || '', teeTime: group.teeTime || '', mates: (group.players || []).filter(id => id !== playerId) }
          : null,
      };
    });
}

/** The trip's website, if it has a valid one */
export function tripWebsite(tripInfo) {
  return httpUrl(tripInfo?.websiteUrl);
}

/** The houses, leaving out empty entries */
export function tripHousing(tripInfo) {
  return (tripInfo?.housing || [])
    .filter(h => h && h.name)
    .map(h => ({
      name: h.name,
      location: h.location || '',
      host: h.host || '',
      address: h.address || '',
      notes: h.notes || '',
      mapUrl: httpUrl(h.mapUrl) || (h.address ? `https://maps.apple.com/?q=${encodeURIComponent(h.address)}` : null),
    }));
}

/** Restaurants and other places, leaving out entries without a name */
export function tripPlaces(tripInfo) {
  return (tripInfo?.places || []).filter(p => p && p.name).map(p => ({
    name: p.name,
    address: p.address || '',
    notes: p.notes || '',
    mapUrl: p.address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(p.address)}` : null,
  }));
}

/** Check a tripInfo object before saving it; returns a list of problems (empty = fine) */
export function tripInfoProblems(tripInfo, roundNumbers = []) {
  const problems = [];
  if (!tripInfo || typeof tripInfo !== 'object') return ['tripInfo must be an object'];
  if (tripInfo.websiteUrl && !httpUrl(tripInfo.websiteUrl)) problems.push('websiteUrl is not a web address');
  for (const [day, d] of Object.entries(tripInfo.days || {})) {
    if (roundNumbers.length && !roundNumbers.includes(Number(day))) problems.push(`days.${day}: the trip has no day ${day}`);
    if (d?.scorecardUrl && !httpUrl(d.scorecardUrl)) problems.push(`days.${day}.scorecardUrl is not a web address`);
  }
  (tripInfo.housing || []).forEach((h, i) => {
    if (!h?.name) problems.push(`housing[${i}] has no name`);
    if (h?.mapUrl && !httpUrl(h.mapUrl)) problems.push(`housing[${i}].mapUrl is not a web address`);
  });
  (tripInfo.places || []).forEach((p, i) => { if (!p?.name) problems.push(`places[${i}] has no name`); });
  return problems;
}

// ---- The editor (app/admin/editTripInfo.tsx): saved info ↔ the text in the form ----

const DAY_FIELDS = ['location', 'about', 'scorecardUrl'];
const HOUSE_FIELDS = ['name', 'location', 'host', 'address', 'mapUrl', 'notes'];
const PLACE_FIELDS = ['name', 'address', 'notes'];
const text = v => (v == null ? '' : String(v));

/** Copy `old`, with each field set to its trimmed text, or removed when it's empty */
function withFields(old, fields, values) {
  const out = { ...(old || {}) };
  for (const f of fields) {
    const v = text(values?.[f]).trim();
    if (v) out[f] = v;
    else delete out[f];
  }
  return out;
}

/** "example.com/card.pdf" → "https://example.com/card.pdf"; '' when empty, null when it isn't a web address */
export function cleanWebAddress(value) {
  const v = text(value).trim();
  if (!v) return '';
  const url = /^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[^/:]+\.[^/:]+:\d/.test(v) ? v : `https://${v}`;
  return /^https?:\/\/[^\s/?#.]+(\.[^\s/?#.]+)+([/?#]\S*)?$/i.test(url) ? url : null;
}

/** An empty house for the form */
export const emptyHouse = () => ({ name: '', location: '', host: '', address: '', mapUrl: '', notes: '' });

/** An empty restaurant or other place for the form */
export const emptyPlace = () => ({ name: '', address: '', notes: '' });

/**
 * What the form shows: every field as text, with an entry for each of the trip's days.
 * @param {any} tripInfo - tournament.tripInfo (or nothing)
 * @param {number[]} dayNumbers
 */
export function tripInfoToForm(tripInfo, dayNumbers) {
  const pick = (from, fields) => Object.fromEntries(fields.map(f => [f, text(from?.[f])]));
  return {
    intro: text(tripInfo?.intro),
    websiteUrl: text(tripInfo?.websiteUrl),
    days: Object.fromEntries(dayNumbers.map(n => [String(n), pick(tripInfo?.days?.[String(n)], DAY_FIELDS)])),
    // `was` is the saved house this came from, so anything else saved on it is kept
    housing: (tripInfo?.housing || []).filter(Boolean).map(h => ({ ...pick(h, HOUSE_FIELDS), was: h })),
    places: (tripInfo?.places || []).filter(Boolean).map(p => ({ ...pick(p, PLACE_FIELDS), was: p })),
  };
}

const isBlank = (entry, fields) => fields.every(f => !text(entry[f]).trim());

/**
 * What to save from the form, and what's wrong with it. Empty fields, days, houses and places are
 * left out; anything saved that the form doesn't show (such as a day no longer in the trip) is kept.
 * @param {any} form - from tripInfoToForm, edited
 * @param {any} saved - the tripInfo it started from
 * @returns {{ tripInfo: any, errors: Record<string, string> }} tripInfo is null when nothing is
 *   left; errors are by field: "websiteUrl", "days.2.scorecardUrl", "housing.0.name"
 */
export function formToTripInfo(form, saved) {
  /** @type {Record<string, string>} */
  const errors = {};
  const address = (value, key) => {
    const url = cleanWebAddress(value);
    if (url === null) errors[key] = 'This isn\'t a web address. It should look like example.com/page';
    return url || '';
  };

  const info = withFields(saved, ['intro', 'websiteUrl'], { intro: form.intro, websiteUrl: address(form.websiteUrl, 'websiteUrl') });

  const days = { ...(saved?.days || {}) };
  for (const [n, d] of Object.entries(form.days)) {
    const day = withFields(days[n], DAY_FIELDS, { ...d, scorecardUrl: address(d.scorecardUrl, `days.${n}.scorecardUrl`) });
    if (Object.keys(day).length) days[n] = day;
    else delete days[n];
  }
  if (Object.keys(days).length) info.days = days;
  else delete info.days;

  const housing = [];
  form.housing.forEach((h, i) => {
    if (isBlank(h, HOUSE_FIELDS)) return;
    if (!text(h.name).trim()) errors[`housing.${i}.name`] = 'Give the house a name, or remove it';
    housing.push(withFields(h.was, HOUSE_FIELDS, { ...h, mapUrl: address(h.mapUrl, `housing.${i}.mapUrl`) }));
  });
  if (housing.length) info.housing = housing;
  else delete info.housing;

  const places = [];
  form.places.forEach((p, i) => {
    if (isBlank(p, PLACE_FIELDS)) return;
    if (!text(p.name).trim()) errors[`places.${i}.name`] = 'Give the place a name, or remove it';
    places.push(withFields(p.was, PLACE_FIELDS, p));
  });
  if (places.length) info.places = places;
  else delete info.places;

  return { tripInfo: Object.keys(info).length ? info : null, errors };
}

/** For the Setup page: "3 of 4 courses described · 2 houses · website" */
export function tripInfoSummary(tripInfo, dayNumbers) {
  const described = dayNumbers.filter(n => text(tripInfo?.days?.[String(n)]?.about).trim()).length;
  const houses = tripHousing(tripInfo).length;
  const places = tripPlaces(tripInfo).length;
  return [
    described && `${described} of ${dayNumbers.length} courses described`,
    houses && `${houses} house${houses === 1 ? '' : 's'}`,
    places && `${places} place${places === 1 ? '' : 's'}`,
    tripWebsite(tripInfo) && 'website',
  ].filter(Boolean).join(' · ') || 'Add course notes, housing and the trip website';
}
