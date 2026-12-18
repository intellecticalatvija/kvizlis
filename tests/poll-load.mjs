// 35 dalībnieki aptaujā serveri ik 0,8 s 30 sekundes: mēra atbildes laiku.
const U = process.env.SUPABASE_URL + '/rest/v1', K = process.env.SUPABASE_ANON_KEY;
const login = await (await fetch(process.env.SUPABASE_URL + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: K, 'content-type': 'application/json' }, body: JSON.stringify({ email: process.env.HOST_EMAIL, password: process.env.HOST_PASSWORD }) })).json();
const H = j => ({ apikey: K, authorization: 'Bearer ' + (j || K), 'content-type': 'application/json' });
const rpc = async (f, a, j) => (await fetch(`${U}/rpc/${f}`, { method: 'POST', headers: H(j), body: JSON.stringify(a) })).json();
const room = await rpc('h_create_room', {}, login.access_token);
const toks = await Promise.all(Array.from({ length: 35 }, (_, i) => rpc('p_join', { p_pin: room.pin, p_nick: 'P' + i })));
const lat = []; let errs = 0; const end = Date.now() + 30000;
await Promise.all(toks.map(async t => { while (Date.now() < end) { const s = Date.now(); try { const r = await rpc('p_state', { p_token: t.token }); if (r.error) errs++; } catch { errs++; } lat.push(Date.now() - s); await new Promise(r => setTimeout(r, 800)); } }));
lat.sort((a, b) => a - b);
console.log(`pieprasījumi: ${lat.length}, kļūdas: ${errs}, mediāna ${lat[lat.length >> 1]} ms, 95% ${lat[Math.floor(lat.length * .95)]} ms, max ${lat.at(-1)} ms`);
await rpc('h_close_room', { p_room: room.id }, login.access_token);
