// The trip page editor: what gets saved, and what the page shows.
// Run: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { contrast, daysToGo, esc, firstTee, pageHtml, pageVars, readable, richText, tripDates } from '../manage/page.js';
import { fitInside } from '../manage/picture.js';
import { fingerprint, formToTripPage, THEMES, tripPageToForm } from '../manage/tripPage.js';

const roundTrip = (saved, days = [1, 2]) => formToTripPage(tripPageToForm(saved, days), saved);

test('opening and saving without a change keeps everything, the parts the form does not show included', () => {
  const saved = {
    tagline: 'T', logoUrl: 'https://a.com/l.png', later: { x: 1 }, look: { main: '#112233', glow: true },
    formats: { 1: { title: 'Skins', text: 'x', pts: 3 }, 9: { title: 'old day' } }, rules: [{ title: 'R', icon: 'i' }], hidden: ['field', 'weather'],
  };
  const { tripPage, errors } = roundTrip(saved);
  assert.deepEqual(errors, {});
  assert.equal(fingerprint(tripPage), fingerprint(saved));
});
test('nothing saved and nothing typed saves nothing', () => assert.deepEqual(roundTrip(undefined), { tripPage: null, errors: {} }));
test('clearing fields removes them, and a removed rule takes only its own details', () => {
  const saved = { tagline: 'T', rules: [{ title: 'A', n: 1 }, { title: 'B', n: 2 }], look: { theme: 'winter' }, hidden: ['rules'] };
  const form = tripPageToForm(saved, []);
  form.tagline = ' '; form.rules.shift(); Object.assign(form.look, { theme: THEMES[0].id, main: THEMES[0].main, accent: THEMES[0].accent }); form.show.rules = true;
  assert.deepEqual(formToTripPage(form, saved).tripPage, { rules: [{ title: 'B', n: 2 }] });
  assert.equal(saved.rules.length, 2, 'the saved copy is not changed');
});
test('problems are reported by field', () => {
  const form = tripPageToForm(null, []);
  form.logoUrl = 'javascript:alert(1)'; form.photoUrl = 'x y'; form.rules.push({ title: '', text: 'x' }, { title: '', text: '' });
  assert.deepEqual(Object.keys(formToTripPage(form, null).errors), ['logoUrl', 'photoUrl', 'rules.0.title']);
});
test('fingerprint ignores field order, not list order', () => {
  assert.equal(fingerprint({ a: 1, b: { c: 2, d: 3 } }), fingerprint({ b: { d: 3, c: 2 }, a: 1 }));
  assert.notEqual(fingerprint([1, 2]), fingerprint([2, 1]));
  assert.equal(fingerprint(undefined), fingerprint(null));
});

test('typed text: paragraphs, lists, bold, and never HTML', () => {
  assert.equal(richText('One\ntwo\n\nThree **big**'), '<p>One<br>two</p><p>Three <b>big</b></p>');
  assert.equal(richText('Points\n- Par 1\n- Birdie 3\nDone'), '<p>Points</p><ul><li>Par 1</li><li>Birdie 3</li></ul><p>Done</p>');
  assert.equal(richText('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  assert.equal(richText(null), '');
});
test('trip dates and countdown', () => {
  assert.equal(tripDates({ startDate: '2027-01-06', endDate: '2027-01-09' }), 'January 6–9, 2027');
  assert.equal(tripDates({ startDate: '2027-01-30', endDate: '2027-02-02' }), 'January 30 – February 2, 2027');
  assert.equal(tripDates({ startDate: '2026-12-30', endDate: '2027-01-02' }), 'December 30, 2026 – January 2, 2027');
  assert.equal(tripDates({ date: '2027-01-06', endDate: '2027-01-06' }), 'January 6, 2027');
  assert.equal(tripDates({}), '');
  assert.equal(daysToGo({ startDate: '2027-01-06' }, new Date('2027-01-04T23:30:00')), 2);
  assert.equal(daysToGo({ startDate: '2027-01-06' }, new Date('2027-01-06T06:00:00')), null);
  assert.equal(firstTee({ groups: [{ teeTime: '1:10 PM' }, { teeTime: '10:30 AM' }, { teeTime: '' }, {}] }), '10:30 AM');
});
test('every color pick stays readable', () => {
  for (const { id: theme } of THEMES) for (const main of ['#000000', '#ffffff', '#004729', '#ffff00', '#808080', '#c3dbe6', '#e0a526']) {
    for (const accent of ['#b8943f', '#000000', '#ffffff', '#ff0000', '#808080', '#c8b897']) {
      const v = pageVars({ look: { theme, main, accent } }), ink = '#1d1d1f';
      const pairs = [['--on-dark', '--dark'], ['--on-light', '--light'], ['--on-light', '--light2'], ['#ffffff', '--dark'], ['#ffffff', '--dark2'],
        [theme === 'winter' ? ink : '--dark', '--light'], [theme === 'winter' ? ink : '--dark', '--light2'], ...(theme === 'winter' ? [[ink, '--sky'], [ink, '--sky-top'], ['--on-dark', '--dark2']] : [])];
      for (const [fg, bg] of pairs) assert.ok(contrast(v[fg] || fg, v[bg]) >= 4.5, `${theme}: ${fg} on ${bg} (main ${main}, accent ${accent})`);
    }
  }
  assert.equal(readable('#ffffff', '#004729'), '#ffffff', 'left alone when it already reads');
});

const trip = {
  trip: { name: 'A & B <Cup>', startDate: '2027-01-06', endDate: '2027-01-07' },
  rounds: [
    { id: 'r1', roundNumber: 1, date: '2027-01-06', clubName: 'Colony', groups: [{ teeTime: '9:00 AM' }] },
    { id: 'r2', roundNumber: 2, date: '2027-01-07', clubName: 'Colony' },
  ],
  games: [{ gameType: 'teamstroke', roundId: 'r1' }, { gameType: 'skins', roundIds: ['r1', 'r2'] }, { gameType: 'mystery', roundId: 'r2' }],
  players: [{ firstName: 'Lo', lastName: 'W', handicapIndex: 12.34 }, { firstName: 'Plus', lastName: 'P', handicapIndex: -1.2 }, { firstName: 'No', lastName: 'H', handicapIndex: null }],
};
test('the page: sections with something in them, in order, and only those', () => {
  const ids = html => [...html.matchAll(/<section id="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(ids(pageHtml(trip)), ['schedule', 'courses', 'field']);
  const full = { ...trip, tripInfo: { housing: [{ name: 'H' }], places: [{ name: 'Grill', address: '1 Main St' }, { address: 'no name' }], days: { 1: { about: 'Nice' } } }, tripPage: { formats: { 2: { title: 'F' } }, rules: [{ title: 'R' }], hidden: ['field'] } };
  const html = pageHtml(full);
  assert.deepEqual(ids(html), ['schedule', 'courses', 'formats', 'rules', 'housing', 'places']);
  assert.ok(html.includes('destination=1%20Main%20St'), 'a place has directions');
  assert.ok(!html.includes('href="#field"'), 'no link to a hidden section');
  assert.equal(html.match(/<h3>Colony<\/h3>/g).length, 1, 'one card for a course played twice');
  assert.ok(html.includes('Days 1 &amp; 2'));
  assert.ok(html.includes('A &amp; B &lt;Cup&gt;'));
  assert.ok(html.indexOf('Plus P') < 0 && pageHtml(trip).indexOf('Plus P') < pageHtml(trip).indexOf('Lo W'), 'plus handicaps come first');
  assert.ok(pageHtml(trip).includes('+1.2'));
});
test('while editing: every section can be opened, and none of that is in the real page', () => {
  const page = { ...trip, tripPage: { hidden: ['field'] } };
  const ids = [...new Set([...pageHtml(page, { editing: true }).matchAll(/data-edit="(\w+)"/g)].map(m => m[1]))].sort();
  assert.deepEqual(ids, ['courses', 'field', 'formats', 'housing', 'places', 'rules', 'schedule', 'top']);
  assert.ok(!/data-edit|<button/.test(pageHtml(page)));
});
test('nothing typed can add HTML or a script link to the page', () => {
  for (const { id } of THEMES) {
  const bad = '"><script>x</script>';
  const html = pageHtml({
    trip: { name: bad }, rounds: [{ id: 'r', roundNumber: 1, clubName: bad, groups: [] }], games: [], players: [{ firstName: bad }],
    tripInfo: { intro: bad, days: { 1: { about: bad, location: bad, scorecardUrl: 'javascript:alert(1)' } }, housing: [{ name: bad, host: bad, address: bad, notes: bad, mapUrl: 'javascript:alert(1)' }], places: [{ name: bad, address: bad, notes: bad }] },
    tripPage: { look: { theme: id }, tagline: bad, place: bad, logoUrl: 'javascript:alert(1)', formats: { 1: { title: bad, text: bad } }, rules: [{ title: bad, text: bad }] },
  });
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('javascript:'));
  }
  assert.equal(esc(null), '');
});

// tripInfo.js is a copy of tournament-app's utils/tripInfo.js, so both editors save the same thing
const APP = process.env.APP_REPO || new URL('../../TournamentApp-3040bar', import.meta.url).pathname;
test('tripInfo.js matches the app\'s copy', { skip: !existsSync(`${APP}/utils/tripInfo.js`) && 'tournament-app not next to this folder' }, () => {
  assert.equal(readFileSync(new URL('../manage/tripInfo.js', import.meta.url), 'utf8'), readFileSync(`${APP}/utils/tripInfo.js`, 'utf8'), 'copy utils/tripInfo.js over manage/tripInfo.js');
});
test('pictures shrink to fit, keep their shape and never grow', () => {
  assert.deepEqual(fitInside(4032, 3024, 2400, 1600), { width: 2133, height: 1600 });
  assert.deepEqual(fitInside(300, 200, 1000, 1000), { width: 300, height: 200 });
  assert.deepEqual(fitInside(5000, 1, 1000, 1000), { width: 1000, height: 1 });
});
