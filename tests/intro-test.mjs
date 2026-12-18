// Ievada (intro) tests: jautājums sākas pēc ievada, atbildes pirms tam netiek pieņemtas, h_skip_intro.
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

const set = { title: 'Tests: ievads', kind: 'quiz', settings: { reveal: 'each' }, questions: [
  { type: 'choice', text: 'Q1', time: 10, speed: true, intro: 'TAGAD BŪS JAUTĀJUMI PAR KRISTAPU', intro_ru: 'СЕЙЧАС', intro_s: 4, options: [{ text: 'A', correct: true }, { text: 'B' }] },
  { type: 'choice', text: 'Q2', time: 10, speed: true, intro: 'Otrā tēma', options: [{ text: 'A', correct: true }, { text: 'B' }] },
  { type: 'choice', text: 'Q3', time: 10, speed: true, options: [{ text: 'A', correct: true }, { text: 'B' }] } ] };
const [s] = await rest('POST', 'quiz_sets', set, HOST);
const room = await rpc('h_create_room', {}, HOST);
const pl = await rpc('p_join', { p_pin: room.pin, p_nick: 'Tests' });
const g = await rpc('h_start_game', { p_room: room.id, p_set: s.id }, HOST);
let st = await rpc('p_state', { p_token: pl.token });
check(st.game.intro?.text === set.questions[0].intro && st.game.intro.start_ms > 2500, 'p_state: ievads ar atskaiti ' + st.game.intro?.start_ms);
let hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.intro?.start_ms > 2500 && hs.game.intro.text_ru === 'СЕЙЧАС', 'h_state: ievads');
const early = await rpc('p_answer', { p_token: pl.token, p_q: 0, p_choices: [0], p_text: null });
check(early.error === 'not_started', 'atbilde ievada laikā noraidīta');
await sleep(st.game.intro.start_ms + 300);
st = await rpc('p_state', { p_token: pl.token });
check(st.game.intro.start_ms === 0 && st.game.phase === 'question', 'jautājums sācies');
const ok = await rpc('p_answer', { p_token: pl.token, p_q: 0, p_choices: [0], p_text: null });
check(ok.ok === true, 'atbilde pieņemta');
await rpc('h_close_question', { p_game: g.id }, HOST);
st = await rpc('p_state', { p_token: pl.token });
check(st.game.answer.points > 900, 'punkti skaitās no jautājuma sākuma: ' + st.game.answer.points);
await rpc('h_next', { p_game: g.id }, HOST);
hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.q_index === 1 && hs.game.intro.start_ms > 8000, '2. jautājumam noklusētais ievads 10 s');
await rpc('h_skip_intro', { p_game: g.id }, HOST);
hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.intro.start_ms === 0 && hs.game.remaining_ms > 8000, 'ievads izlaists, taimeris 10 s');
await rpc('h_close_question', { p_game: g.id }, HOST); await rpc('h_next', { p_game: g.id }, HOST);
hs = await rpc('h_state', { p_room: room.id }, HOST);
check(hs.game.q_index === 2 && !hs.game.intro.text && hs.game.intro.start_ms === 0, '3. jautājums bez ievada');
let denied = false; try { await rpc('_p_state_base', { p_token: pl.token }); } catch { denied = true; }
check(denied, '_p_state_base nav pieejams anonīmi');
await rpc('h_close_room', { p_room: room.id }, HOST);
await rest('DELETE', 'quiz_sets?id=eq.' + s.id, null, HOST);
console.log(`\n${pass} OK, ${fail} FAIL`); process.exit(fail ? 1 : 0);
