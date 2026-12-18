import { sb, $, esc, shape, rpc, joinUrl, qrSvg, avatar } from './common.js?v=10';
import { t, applyStatic } from './i18n.js?v=10';
import { nextAction, doAction, autoClose } from './control.js?v=10';

const roomId = new URLSearchParams(location.search).get('room');
const scr = $('#scr'), nextBtn = $('#nextbtn');
let s = null, key = '', deadline = null, startAt = null, imgs = {}, avs = {}, avKey = '';
const av = (id, nick, cls) => avatar(avs[id], nick, cls);
applyStatic();
addEventListener('langchange', () => { key = ''; draw(); });
addEventListener('storage', e => { if (e.key === 'kv_lang') location.reload(); });

async function poll() {
  try {
    s = await rpc('h_state', { p_room: roomId });
    const g = s.game;
    deadline = g?.remaining_ms != null ? performance.now() + g.remaining_ms : null;
    startAt = g?.intro?.start_ms > 0 ? performance.now() + g.intro.start_ms : null;
    const ak = s.players.map(p => p.id + ':' + p.av).join();
    if (ak !== avKey) { try { avs = await rpc('h_avatars', { p_room: roomId }) || {}; avKey = ak; key = ''; } catch {} }
    draw();
  } catch (e) {
    scr.innerHTML = `<p>${esc(t('mustLogin'))}</p>`;
  }
  setTimeout(poll, 700);
}

const inIntro = g => g?.phase === 'question' && startAt != null && startAt > performance.now();
const left = () => deadline == null ? null : Math.max(0, deadline - performance.now());

function draw() {
  if (!s) return;
  const g = s.game;
  const k = JSON.stringify([s.room, g?.id, g?.phase, inIntro(g), g?.q_index, g?.answered, s.active, g?.counts, g?.texts, g?.named, g?.leaderboard?.slice(0, 10), avKey,
    g ? null : s.players.filter(p => !p.kicked).map(p => p.nick), document.documentElement.lang]);
  const a = nextAction(g);
  nextBtn.classList.toggle('hidden', !a);
  if (a) nextBtn.textContent = t('nextStep') + ' ›';
  if (k === key) return;
  key = k;
  if (s.room.closed) { scr.innerHTML = `<div class="status"><div class="bigpin">✓</div></div>`; return; }
  if (!g) return lobby();
  if (g.phase === 'question') return question(g);
  if (g.phase === 'results') return results(g);
  if (g.phase === 'leaderboard') return leaders(g);
  return endView(g);
}

const head = g => `<header><div class="logo"><img src="img/energum-white.png" alt="" class="hdrmark"><span>ENERGUM <small>Kvizlis</small></span></div>
  ${g ? `<div>${esc(g.title)} · ${esc(t('question'))} ${g.q_index + 1}/${g.q_count}</div>` : ''}
  <div>${esc(t('pinLabel'))} <b>${esc(s.room.pin)}</b></div></header>`;

function lobby() {
  const url = joinUrl(s.room.pin);
  const ps = s.players.filter(p => !p.kicked);
  scr.innerHTML = `${head()}<div class="lobby">
    <div class="qrwrap">${qrSvg(url)}</div>
    <div><div>${esc(t('joinAt'))}</div><div class="joinurl">${esc(url.replace(/^https?:\/\//, ''))}</div>
      <div style="margin-top:1.2em">${esc(t('pinLabel'))}</div><div class="bigpin">${esc(s.room.pin)}</div>
      <div style="margin-top:1em;font-size:1.3em"><b>${ps.length}</b> ${esc(t('joined').toLowerCase())}${s.room.locked ? ' · 🔒' : ''}</div>
      <div class="chips" style="font-size:${ps.length > 24 ? .72 : ps.length > 14 ? .85 : 1}em;max-height:46vh">${ps.length ? ps.map(p => `<span class="chip">${av(p.id, p.nick)}${esc(p.nick)}</span>`).join('') : `<span class="muted">${esc(t('waitingPlayers'))}</span>`}</div>
    </div></div>`;
}

async function image(g) {
  const q = g.question; const k = g.id + ':' + g.q_index;
  if (q.image_url) imgs[k] = q.image_url;
  if (!q.has_image) return;
  if (!(k in imgs)) { try { imgs[k] = await rpc('h_image', { p_game: g.id, p_q: g.q_index }); } catch { imgs[k] = null; } }
  const box = $('#qimg');
  if (box && imgs[k] && /^(data:image\/|https:\/\/)/.test(imgs[k])) { const im = new Image(); im.src = imgs[k]; im.className = 'qimg'; im.alt = ''; box.replaceChildren(im); }
}

function tiles(g, mark) {
  const q = g.question;
  if (q.type === 'open') return '';
  return `<div class="tiles">${q.options.map((o, i) => `<div class="tile c${i} ${mark && !o.correct ? 'dim' : ''}">${shape(i)}<span>${esc(o.text)}</span>${mark && o.correct ? '<span class="tick">✓</span>' : ''}</div>`).join('')}</div>`;
}

function introView(g) {
  const ru = g.intro.text_ru && g.intro.text_ru !== g.intro.text ? `<div class="introru">${esc(g.intro.text_ru)}</div>` : '';
  scr.innerHTML = `${head(g)}<div class="introscr"><div class="introtxt">${esc(g.intro.text)}</div>${ru}
    <div class="introcnt" id="icnt">${Math.ceil((startAt - performance.now()) / 1000)}</div></div>`;
}

function question(g) {
  if (inIntro(g)) return introView(g);
  scr.innerHTML = `${head(g)}<div class="qtitle">${esc(g.question.text)}</div>
    <div class="qmid"><div class="clock"><span id="clk">${g.remaining_ms == null ? '∞' : Math.ceil(g.remaining_ms / 1000)}</span></div>
      <div id="qimg"></div>
      <div class="count"><b>${g.answered}</b>${esc(t('answered', { a: g.answered, b: s.active }))}</div></div>
    ${tiles(g, false)}`;
  image(g);
}

const reveal = g => g.kind === 'quiz' && (g.settings?.reveal || 'each') === 'each';

const sizeCls = n => n > 24 ? 'sz-s' : n > 12 ? 'sz-m' : 'sz-l';
function surveyNamed(g) {
  const q = g.question, list = g.named || [];
  if (q.type === 'open') {
    const n = list.length, cols = n <= 4 ? 2 : n <= 9 ? 3 : n <= 20 ? 4 : 5, fs = n <= 4 ? 1.5 : n <= 9 ? 1.15 : n <= 20 ? .9 : .72;
    return `<div class="named" style="column-count:${cols};font-size:${fs}em">${list.map(x => `<div class="na">${av(x.id, x.nick)}<div><b>${esc(x.nick)}</b><span>${esc(x.text)}</span></div></div>`).join('')}</div>`;
  }
  const per = q.options.map((_, i) => list.filter(x => (x.choices || []).includes(i)));
  const most = Math.max(0, ...per.map(p => p.length));
  return `<div class="groups ${sizeCls(most * 2)}" style="grid-template-columns:repeat(${q.options.length},minmax(0,1fr))">${q.options.map((o, i) => `
    <div class="grp"><div class="gh c${i}">${shape(i)}<span>${esc(o.text)}</span><b>${per[i].length}</b></div>
      <div class="gl">${per[i].length ? per[i].map(x => `<span class="gn">${av(x.id, x.nick)}${esc(x.nick)}</span>`).join('') : `<span class="muted">${esc(t('nobody'))}</span>`}</div></div>`).join('')}</div>`;
}

function results(g) {
  const q = g.question;
  if (g.kind === 'survey') {
    scr.innerHTML = `<div class="res" style="display:contents">${head(g)}<div class="qtitle sm">${esc(q.text)}</div>
      <div class="count">${esc(t('answered', { a: g.answered, b: s.active }))}</div>${surveyNamed(g)}</div>`;
    return;
  }
  let mid;
  if (q.type === 'open') {
    mid = `<div class="wall">${(g.texts || []).map(x => `<span>${esc(x)}</span>`).join('')}</div>`;
  } else {
    const max = Math.max(1, ...g.counts);
    mid = `<div class="bars">${g.counts.map((c, i) => `<div class="bar"><b>${c}${reveal(g) && q.options[i].correct ? ' ✓' : ''}</b>
      <i class="c${i}" style="height:${(c / max) * 85}%"></i><span>${shape(i)}</span></div>`).join('')}</div>${tiles(g, reveal(g))}`;
  }
  scr.innerHTML = `<div class="res" style="display:contents">${head(g)}<div class="qtitle">${esc(q.text)}</div>
    <div class="count">${esc(t('answered', { a: g.answered, b: s.active }))}</div>${mid}</div>`;
}

const snow = () => `<div class="snow" aria-hidden="true">${Array.from({ length: 46 }, (_, i) =>
  `<i style="left:${(i * 37) % 100}%;animation-delay:-${(i * 1.7) % 12}s;animation-duration:${9 + (i % 7)}s;font-size:${10 + (i % 4) * 6}px">❄</i>`).join('')}</div>`;
const lights = () => `<div class="lights" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<b class="l${i % 4}"></b>`).join('')}</div>`;

function leaders(g) {
  const top = (g.leaderboard || []).slice(0, 10);
  const q = g.question;
  const strip = reveal(g) && q.type !== 'open'
    ? `<div class="rightans">${q.options.map((o, i) => o.correct ? `<span class="c${i}">${shape(i)} ${esc(o.text)} · ${g.counts[i]}</span>` : '').join('')}</div>` : '';
  const medal = r => r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : r + '.';
  scr.innerHTML = `<div class="xmas">${snow()}${lights()}${head(g)}
    <div class="xhead"><div class="xtitle">🎄 ${esc(t('leaderboard'))}</div>${strip}</div>
    <div class="lb">${top.map((r, n) => `<div class="lbrow ${r.ok ? 'ok' : r.ms != null ? 'no' : ''}" style="animation-delay:${n * 70}ms">
      <span class="rk">${medal(r.rank)}</span><span class="grow nm">${av(r.id, r.nick)}<span>${esc(r.nick)}</span></span>
      <span class="gain">${r.ms != null ? (r.ok ? '+' + r.last : '✕') : '–'}</span>
      <span class="spd">${r.ms != null ? '⏱ ' + (r.ms / 1000).toFixed(1) + ' ' + esc(t('s')) : ''}</span>
      <span class="sc">${r.score}</span></div>`).join('')}</div></div>`;
}

function endView(g) {
  if (g.kind === 'quiz') {
    const lb = g.leaderboard || [];
    const pod = [1, 0, 2].map(i => lb[i] ? `<div class="pod p${i + 1}">${av(lb[i].id, lb[i].nick, 'xl')}<div class="nm">${esc(lb[i].nick)}</div><div>${lb[i].score}</div>
      <div class="blk">${i + 1}</div></div>` : '').join('');
    const rest = lb.slice(3);
    scr.innerHTML = `<div class="xmas">${snow()}${lights()}${head(g)}<div class="xtitle" style="text-align:center">🎄 ${esc(t('final'))} · ${esc(t('merry'))}</div><div class="podium">${pod}</div>
      ${rest.length ? `<div class="chips" style="justify-content:center;max-height:none">${rest.map(r => `<span class="chip">${r.rank}. ${av(r.id, r.nick)}${esc(r.nick)} · ${r.score}</span>`).join('')}</div>` : ''}</div>`;
  } else {
    scr.innerHTML = `${head(g)}<div class="qtitle">${esc(t('surveyDone'))}</div>
      <div class="lb">${(g.summary || []).map((q, n) => `<div class="lbrow" style="flex-direction:column;align-items:stretch;font-size:1em">
        <div>${n + 1}. ${esc(q.text)}</div>
        ${q.type === 'open' ? `<div class="muted">${esc(t('openAnswers'))}: ${q.answered}</div>` :
          q.options.map((o, i) => { const pct = q.answered ? Math.round(q.counts[i] / q.answered * 100) : 0;
            return `<div class="row" style="font-weight:500">${shape(i).replace('fill="#fff"', `fill="var(--c${i})"`)}<span style="width:30%">${esc(o)}</span>
              <div class="hbar grow"><i class="c${i}" style="width:${pct}%"></i></div><span>${q.counts[i]} (${pct}%)</span></div>`; }).join('')}
      </div>`).join('')}</div>`;
  }
}

setInterval(() => {
  if (!s?.game) return;
  if (startAt != null) {
    const ic = $('#icnt'), il = startAt - performance.now();
    if (ic) ic.textContent = Math.max(1, Math.ceil(il / 1000));
    if (il <= 0) { startAt = null; key = ''; draw(); }
  }
  const l = left(), c = $('#clk');
  if (c && l != null) c.textContent = Math.ceil(l / 1000);
  autoClose(s, l);
}, 250);

// Izmēra regulēšana lielajam ekrānam: pogas A− / A+ vai taustiņi - un +
let scale = (() => { try { return +localStorage.getItem('kv_scale') || 1; } catch { return 1; } })();
function setScale(v) {
  scale = Math.min(1.8, Math.max(0.5, Math.round(v * 20) / 20));
  scr.style.setProperty('--scale', scale);
  $('#szr').textContent = Math.round(scale * 100) + '%';
  try { localStorage.setItem('kv_scale', scale); } catch {}
}
setScale(scale);
$('#szm').onclick = () => setScale(scale - 0.1);
$('#szp').onclick = () => setScale(scale + 0.1);
$('#szr').onclick = () => setScale(1);
addEventListener('keydown', e => { if (e.key === '-' || e.key === '_') setScale(scale - 0.1); if (e.key === '+' || e.key === '=') setScale(scale + 0.1); });

async function step() { const a = nextAction(s?.game); if (a) { await doAction(s.game, a.fn).catch(() => {}); } }
nextBtn.onclick = step;
addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'ArrowRight') && !e.repeat) { e.preventDefault(); step(); } });

(async () => {
  const { data } = await sb.auth.getSession();
  if (!data.session || !roomId) return;
  poll();
})();
