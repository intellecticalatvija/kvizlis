import { sb, $, esc, shape, rpc, joinUrl, qrSvg } from './common.js';
import { t, applyStatic } from './i18n.js';
import { nextAction, doAction, autoClose } from './control.js';

const roomId = new URLSearchParams(location.search).get('room');
const scr = $('#scr'), nextBtn = $('#nextbtn');
let s = null, key = '', deadline = null, imgs = {};
applyStatic();
addEventListener('langchange', () => { key = ''; draw(); });
addEventListener('storage', e => { if (e.key === 'kv_lang') location.reload(); });

async function poll() {
  try {
    s = await rpc('h_state', { p_room: roomId });
    const g = s.game;
    deadline = g?.remaining_ms != null ? performance.now() + g.remaining_ms : null;
    draw();
  } catch (e) {
    scr.innerHTML = `<p>${esc(t('mustLogin'))}</p>`;
  }
  setTimeout(poll, 700);
}

const left = () => deadline == null ? null : Math.max(0, deadline - performance.now());

function draw() {
  if (!s) return;
  const g = s.game;
  const k = JSON.stringify([s.room, g?.id, g?.phase, g?.q_index, g?.answered, s.active, g?.counts, g?.texts, g?.leaderboard?.slice(0, 5),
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

const head = g => `<header><div class="logo"><b>K</b>Kvizlis</div>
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
      <div class="chips">${ps.length ? ps.map(p => `<span class="chip">${esc(p.nick)}</span>`).join('') : `<span class="muted">${esc(t('waitingPlayers'))}</span>`}</div>
    </div></div>`;
}

async function image(g) {
  const q = g.question; const k = g.id + ':' + g.q_index;
  if (!q.has_image) return;
  if (!(k in imgs)) { try { imgs[k] = await rpc('h_image', { p_game: g.id, p_q: g.q_index }); } catch { imgs[k] = null; } }
  const box = $('#qimg');
  if (box && imgs[k] && /^data:image\//.test(imgs[k])) { const im = new Image(); im.src = imgs[k]; im.className = 'qimg'; im.alt = ''; box.replaceChildren(im); }
}

function tiles(g, mark) {
  const q = g.question;
  if (q.type === 'open') return '';
  return `<div class="tiles">${q.options.map((o, i) => `<div class="tile c${i} ${mark && !o.correct ? 'dim' : ''}">${shape(i)}<span>${esc(o.text)}</span>${mark && o.correct ? '<span class="tick">✓</span>' : ''}</div>`).join('')}</div>`;
}

function question(g) {
  scr.innerHTML = `${head(g)}<div class="qtitle">${esc(g.question.text)}</div>
    <div class="qmid"><div class="clock"><span id="clk">${g.remaining_ms == null ? '∞' : Math.ceil(g.remaining_ms / 1000)}</span></div>
      <div id="qimg"></div>
      <div class="count"><b>${g.answered}</b>${esc(t('answered', { a: g.answered, b: s.active }))}</div></div>
    ${tiles(g, false)}`;
  image(g);
}

const reveal = g => g.kind === 'quiz' && (g.settings?.reveal || 'each') === 'each';

function results(g) {
  const q = g.question;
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

function leaders(g) {
  const top = (g.leaderboard || []).slice(0, 5);
  scr.innerHTML = `${head(g)}<div class="qtitle">${esc(t('leaderboard'))}</div><div class="lb">
    ${top.map(r => `<div class="lbrow"><span class="rk">${r.rank}.</span><span class="grow">${esc(r.nick)}</span>
      ${r.last ? `<span class="gain">+${r.last}</span>` : ''}<span>${r.score}</span></div>`).join('')}</div>`;
}

function endView(g) {
  if (g.kind === 'quiz') {
    const lb = g.leaderboard || [];
    const pod = [1, 0, 2].map(i => lb[i] ? `<div class="pod p${i + 1}"><div class="nm">${esc(lb[i].nick)}</div><div>${lb[i].score}</div>
      <div class="blk">${i + 1}</div></div>` : '').join('');
    const rest = lb.slice(3);
    scr.innerHTML = `${head(g)}<div class="qtitle">${esc(t('final'))}</div><div class="podium">${pod}</div>
      ${rest.length ? `<div class="chips" style="justify-content:center;max-height:none">${rest.map(r => `<span class="chip">${r.rank}. ${esc(r.nick)} · ${r.score}</span>`).join('')}</div>` : ''}`;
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
  const l = left(), c = $('#clk');
  if (c && l != null) c.textContent = Math.ceil(l / 1000);
  autoClose(s, l);
}, 250);

async function step() { const a = nextAction(s?.game); if (a) { await doAction(s.game, a.fn).catch(() => {}); } }
nextBtn.onclick = step;
addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'ArrowRight') && !e.repeat) { e.preventDefault(); step(); } });

(async () => {
  const { data } = await sb.auth.getSession();
  if (!data.session || !roomId) return;
  poll();
})();
