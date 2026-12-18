// Automatizēts servera tests: 35 vienlaicīgi dalībnieki, divas spēles vienā istabā.
// Lokāli:   REST=http://localhost:3001 HOST_JWT=... node tests/backend-test.mjs
// Supabase: SUPABASE_URL=https://xxx.supabase.co SUPABASE_ANON_KEY=... HOST_EMAIL=... HOST_PASSWORD=... node tests/backend-test.mjs
const N = Number(process.env.PLAYERS || 35);
let REST = process.env.REST, KEY = process.env.SUPABASE_ANON_KEY || '', HOST = process.env.HOST_JWT;
if (process.env.SUPABASE_URL) {
  REST = process.env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1';
  const r = await fetch(process.env.SUPABASE_URL.replace(/\/$/, '') + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ email: process.env.HOST_EMAIL, password: process.env.HOST_PASSWORD }) });
  const j = await r.json(); if (!j.access_token) throw new Error('login: ' + JSON.stringify(j));
  HOST = j.access_token;
}
const hdr = jwt => ({ 'content-type': 'application/json', ...(KEY ? { apikey: KEY } : {}),
  ...(jwt || KEY ? { authorization: 'Bearer ' + (jwt || KEY) } : {}) });
async function rpc(fn, args, jwt) {
  const r = await fetch(`${REST}/rpc/${fn}`, { method: 'POST', headers: hdr(jwt), body: JSON.stringify(args || {}) });
  const t = await r.text(); const j = t ? JSON.parse(t) : null;
  if (!r.ok) { const e = new Error(fn + ': ' + t); e.body = j; throw e; }
  return j;
}
async function rest(method, path, body, jwt) {
  const r = await fetch(`${REST}/${path}`, { method, headers: { ...hdr(jwt), prefer: 'return=representation' }, body: body && JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(path + ': ' + t); return t ? JSON.parse(t) : null;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (ok, msg) => { ok ? pass++ : fail++; console.log((ok ? '  OK  ' : '  FAIL') + ' ' + msg); };

const quiz = { title: 'Tests: viktorīna', kind: 'quiz', settings: { reveal: 'each' }, questions: [
  { type: 'choice', text: 'Galvaspilsēta Latvijā?', time: 8, speed: true, options: [{ text: 'Rīga', correct: true }, { text: 'Cēsis' }, { text: 'Liepāja' }] },
  { type: 'choice', text: 'Izvēlies pāra skaitļus', time: 8, speed: true, multi: true, options: [{ text: '2', correct: true }, { text: '3' }, { text: '4', correct: true }, { text: '5' }] },
  { type: 'choice', text: 'Bez taimera', timer: false, options: [{ text: 'Jā', correct: true }, { text: 'Nē' }] } ] };
const survey = { title: 'Tests: aptauja', kind: 'survey', settings: {}, questions: [
  { type: 'choice', text: 'Kafija vai tēja?', time: 10, options: [{ text: 'Kafija' }, { text: 'Tēja' }] },
  { type: 'open', text: 'Viens vārds par šo gadu', time: 10 } ] };

console.log(`Serveris: ${REST}, dalībnieki: ${N}`);
const [s1] = await rest('POST', 'quiz_sets', quiz, HOST);
const [s2] = await rest('POST', 'quiz_sets', survey, HOST);
const room = await rpc('h_create_room', {}, HOST);
check(/^\d{6}$/.test(room.pin), 'istabai ir 6 ciparu PIN ' + room.pin);

// drošība: anonīms nevar lasīt tabulas un vadītāja funkcijas
let denied = false; try { await rpc('h_state', { p_room: room.id }); } catch { denied = true; }
check(denied, 'anonīms nevar izsaukt vadītāja funkciju');
let rows = []; try { rows = await rest('GET', 'answers?select=*'); } catch { rows = []; }
check(rows.length === 0, 'anonīms neredz atbilžu tabulu');

// 35 vienlaicīgi pievienojas
const t0 = Date.now();
const joins = await Promise.all(Array.from({ length: N }, (_, i) => rpc('p_join', { p_pin: room.pin, p_nick: 'Spēlētājs ' + (i + 1) })));
const players = joins.map(j => j.token);
check(players.every(Boolean), `${N} dalībnieki pievienojās vienlaicīgi (${Date.now() - t0} ms)`);
const dup = await rpc('p_join', { p_pin: room.pin, p_nick: 'spēlētājs 1' });
check(dup.error === 'nick_taken' && dup.suggest, 'aizņemts segvārds -> piedāvā ' + dup.suggest);
check((await rpc('p_join', { p_pin: '000000x', p_nick: 'X' })).error === 'bad_pin', 'nepareizs PIN tiek noraidīts');

// izslēgšana un slēgšana
const extra = await rpc('p_join', { p_pin: room.pin, p_nick: 'Lieks' });
let hs = await rpc('h_state', { p_room: room.id }, HOST);
await rpc('h_kick', { p_player: hs.players.find(p => p.nick === 'Lieks').id }, HOST);
check((await rpc('p_state', { p_token: extra.token })).kicked === true, 'izslēgtais dalībnieks redz, ka ir izslēgts');
await rpc('h_lock', { p_room: room.id, p_locked: true }, HOST);
check((await rpc('p_join', { p_pin: room.pin, p_nick: 'Vēlais' })).error === 'locked', 'slēgta pievienošanās tiek noraidīta');
await rpc('h_lock', { p_room: room.id, p_locked: false }, HOST);

// ---- 1. spēle ----
const g1 = await rpc('h_start_game', { p_room: room.id, p_set: s1.id }, HOST);
let ps = await rpc('p_state', { p_token: players[0] });
check(ps.game.phase === 'question' && ps.game.question.options.length === 3, 'dalībnieks redz 1. jautājumu');
check(ps.game.correct == null && !JSON.stringify(ps).includes('"correct":true'), 'pareizā atbilde netiek sūtīta, kamēr jautājums atvērts');

// visi atbild vienlaicīgi; puse pareizi; katrs sūta divreiz (atkārtots pieprasījums)
await Promise.all(players.map((tk, i) => Promise.all([
  rpc('p_answer', { p_token: tk, p_q: 0, p_choices: [i % 2 ? 1 : 0], p_text: null }),
  rpc('p_answer', { p_token: tk, p_q: 0, p_choices: [0], p_text: null })])));
hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.answered === N, `"Atbildējuši ${hs.game.answered} no ${hs.active}"`);
const a1 = await rest('GET', `answers?game=eq.${g1.id}&q_index=eq.0&select=player`, null, HOST);
check(a1.length === N, 'katram dalībniekam ieskaitīta tikai viena atbilde (atkārtots pieprasījums neskaitās)');
check((await rpc('p_answer', { p_token: extra.token, p_q: 0, p_choices: [0], p_text: null })).error === 'kicked', 'izslēgtais nevar atbildēt');
await rpc('h_close_question', { p_game: g1.id }, HOST);
check((await rpc('p_answer', { p_token: players[0], p_q: 0, p_choices: [0], p_text: null })).error, 'pēc slēgšanas atbildes netiek pieņemtas');
ps = await rpc('p_state', { p_token: players[0] });
check(JSON.stringify(ps.game.correct) === '[0]' && ps.game.answer.points > 900, 'pēc slēgšanas dalībnieks redz pareizo atbildi un punktus ' + ps.game.answer.points);
await rpc('h_leaderboard', { p_game: g1.id }, HOST);
ps = await rpc('p_state', { p_token: players[0] });
check(ps.game.phase === 'leaderboard' && ps.game.me.rank >= 1, 'pēc slēgšanas uzreiz līderi, mana vieta ' + ps.game.me.rank);
hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.leaderboard.every(r => r.ms != null && typeof r.ok === 'boolean'), 'līderu tabulā ir atbildes ātrums un pareizība');

// 2. jautājums: vairākas pareizās, termiņš
await rpc('h_next', { p_game: g1.id }, HOST);
await rpc('p_answer', { p_token: players[0], p_q: 1, p_choices: [0, 2], p_text: null });
await rpc('p_answer', { p_token: players[1], p_q: 1, p_choices: [0], p_text: null });
await rpc('p_answer', { p_token: players[2], p_q: 1, p_choices: [0, 2, 3], p_text: null });
console.log('  ...gaidu, kamēr beigsies 8 s taimeris');
await sleep(10000);
check((await rpc('p_answer', { p_token: players[3], p_q: 1, p_choices: [0, 2], p_text: null })).error === 'too_late', 'pēc laika beigām atbilde tiek noraidīta');
hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.phase === 'leaderboard', 'serveris pats slēdz jautājumu pēc taimera un rāda līderus');
const a2 = await rest('GET', `answers?game=eq.${g1.id}&q_index=eq.1&select=correct,points,player&order=id`, null, HOST);
check(a2[0].correct === true && a2[1].correct === false && a2[2].correct === false, 'vairāku pareizo: ieskaita tikai precīzu kombināciju');
await rpc('h_next', { p_game: g1.id }, HOST);
await rpc('p_answer', { p_token: players[0], p_q: 2, p_choices: [0], p_text: null });
await rpc('h_close_question', { p_game: g1.id }, HOST);
const a3 = await rest('GET', `answers?game=eq.${g1.id}&q_index=eq.2&select=points`, null, HOST);
check(a3[0].points === 1000, 'bez taimera pareiza atbilde = 1000');
await rpc('h_next', { p_game: g1.id }, HOST);
ps = await rpc('p_state', { p_token: players[0] });
check(ps.game.phase === 'end' && ps.game.summary.length === 3 && ps.game.summary[1].correct, 'beigās dalībnieks redz savas atbildes un pareizos variantus');

// ---- 2. spēle tajā pašā istabā, bez atkārtotas pievienošanās ----
const g2 = await rpc('h_start_game', { p_room: room.id, p_set: s2.id }, HOST);
ps = await rpc('p_state', { p_token: players[5] });
check(ps.game.id === g2.id && ps.game.kind === 'survey', 'otrā spēle sākas tiem pašiem dalībniekiem');
await Promise.all(players.map((tk, i) => rpc('p_answer', { p_token: tk, p_q: 0, p_choices: [i % 3 ? 0 : 1], p_text: null })));
await rpc('h_close_question', { p_game: g2.id }, HOST);
await rpc('h_next', { p_game: g2.id }, HOST);
await Promise.all(players.slice(0, 20).map((tk, i) => rpc('p_answer', { p_token: tk, p_q: 1, p_choices: [], p_text: 'Vārds ' + i })));
hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.answered === 20 && hs.game.leaderboard === null, 'aptaujā: atvērtais jautājums, bez punktiem un vietām');
await rpc('h_close_question', { p_game: g2.id }, HOST);
await rpc('h_next', { p_game: g2.id }, HOST);

// pārskati glabājas atsevišķi
const games = await rest('GET', `games?room=eq.${room.id}&select=id,title,phase,player_count&order=created_at`, null, HOST);
const c1 = await rest('GET', `answers?game=eq.${g1.id}&select=id`, null, HOST);
const c2 = await rest('GET', `answers?game=eq.${g2.id}&select=id`, null, HOST);
check(games.length === 2 && games.every(g => g.phase === 'end'), 'abas spēles saglabātas: ' + games.map(g => `${g.title} (${g.player_count})`).join(', '));
check(c1.length === N + 4 && c2.length === N + 20, `atbildes glabājas atsevišķi: ${c1.length} un ${c2.length}`);
// labojums komplektā nemaina vecās spēles kopiju
await rest('PATCH', `quiz_sets?id=eq.${s1.id}`, { questions: [] }, HOST);
const snap = await rest('GET', `games?id=eq.${g1.id}&select=snapshot`, null, HOST);
check(snap[0].snapshot.questions.length === 3, 'vēlāki labojumi nemaina iepriekšējās spēles pārskatu');

await rpc('h_close_room', { p_room: room.id }, HOST);
await rest('DELETE', `quiz_sets?id=in.(${s1.id},${s2.id})`, null, HOST);
await rest('DELETE', `games?room=eq.${room.id}`, null, HOST);
console.log(`\nRezultāts: ${pass} izdevās, ${fail} neizdevās`);
process.exit(fail ? 1 : 0);
