import { $, esc, shape, rpc, retry, langButton, makeSelfie, avatar } from './common.js?v=10';
import { t, applyStatic, lang, toggleLang } from './i18n.js?v=10';
const L = (lv, ru) => (lang === 'ru' && ru && String(ru).trim()) ? ru : lv;
const qText = q => L(q.text, q.text_ru);
const optText = (q, i) => L(q.options[i], q.options_ru?.[i]);

const KEY = 'kv_player';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = v => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch {} };

const view = $('#view');
const urlPin = new URLSearchParams(location.search).get('pin')?.replace(/\D/g, '').slice(0, 6) || '';
let me = load();
if (me && urlPin && me.pin !== urlPin) { me = null; save(null); }

let st = null, lastKey = '', sel = new Set(), deadline = null, total = null, pollT = null, imgs = {};
let pending = null, startAt = null;
const inIntro = g => g?.phase === 'question' && startAt != null && startAt > performance.now();
let selfie = (() => { try { return localStorage.getItem('kv_selfie'); } catch { return null; } })();
const saveSelfie = v => { selfie = v; try { v ? localStorage.setItem('kv_selfie', v) : localStorage.removeItem('kv_selfie'); } catch {} };
const selfieBlock = () => `<div class="selfie"><span id="selfprev">${avatar(selfie, me?.nick || '🙂', 'big')}</span>
  <div><label class="selfbtn">📸 ${esc(t(selfie ? 'selfieChange' : 'selfieTake'))}<input type="file" id="selfie" accept="image/*" capture="user" hidden></label>
  ${selfie ? `<button type="button" class="small light" id="selfrm">${esc(t('selfieRemove'))}</button>` : ''}
  <div class="muted" style="font-size:13px;margin-top:4px">${esc(t('selfieHint'))}</div></div></div>`;
function bindSelfie(onChange) {
  const f = $('#selfie');
  if (f) f.onchange = async () => { if (!f.files[0]) return; try { saveSelfie(await makeSelfie(f.files[0])); await onChange(); } catch {} };
  const r = $('#selfrm'); if (r) r.onclick = async () => { saveSelfie(null); await onChange(); };
} // atbilde, kas nosūtīta, bet vēl nav redzama stāvoklī

langButton($('#lang'));
addEventListener('langchange', () => { applyStatic(); lastKey = ''; me?.token ? render() : joinForm(); });
applyStatic();

// ---------- valodas izvēle ----------
function langChoice() {
  view.innerHTML = `<div class="card status"><img src="img/energum-mark.png" alt="ENERGUM" class="brandmark">
    <div class="big">Izvēlies valodu · Выбери язык</div>
    <div class="langpick"><button data-l="lv">🇱🇻 Latviešu</button><button data-l="ru">Русский</button></div></div>`;
  view.querySelectorAll('[data-l]').forEach(b => b.onclick = () => {
    try { localStorage.setItem('kv_lang_chosen', '1'); } catch {}
    if (b.dataset.l !== lang) toggleLang(); else joinForm();
  });
}
const langChosen = () => { try { return localStorage.getItem('kv_lang_chosen') === '1'; } catch { return true; } };

// ---------- pievienošanās ----------
function joinForm(err, suggest) {
  if (!langChosen()) return langChoice();
  view.innerHTML = `<form class="card" id="jf" autocomplete="off">
    <div class="big">${esc(t('joinTitle'))}</div>
    <label for="pin">${esc(t('pin'))}</label>
    <input id="pin" class="pinbox" inputmode="numeric" maxlength="6" required>
    <label for="nick">${esc(t('nick'))}</label>
    <input id="nick" maxlength="24" required>
    ${selfieBlock()}
    <p class="err" id="jerr"></p>
    <button type="submit" style="width:100%">${esc(t('join'))}</button>
    <p class="muted" style="font-size:14px;margin-bottom:0">${esc(t('privacy'))}</p></form>`;
  const pin = $('#pin'), nick = $('#nick');
  pin.value = urlPin || me?.pin || '';
  nick.value = me?.nick || '';
  if (err) {
    $('#jerr').textContent = t(err, { s: suggest || '' });
    if (suggest) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'small light';
      b.textContent = t('useIt') + ': ' + suggest; b.onclick = () => { nick.value = suggest; };
      $('#jerr').after(b);
    }
  }
  bindSelfie(async () => { const p = pin.value, n = nick.value; joinForm(); $('#pin').value = p; $('#nick').value = n; });
  (pin.value ? nick : pin).focus();
  $('#jf').onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const r = await retry(() => rpc('p_join', { p_pin: pin.value.trim(), p_nick: nick.value, p_avatar: selfie || null }));
      if (r.error) return joinForm(r.error, r.suggest);
      me = { token: r.token, nick: r.nick, pin: pin.value.trim() }; save(me);
      lastKey = ''; poll();
    } catch { joinForm('net'); }
  };
}

// ---------- stāvokļa nolasīšana ----------
async function poll() {
  clearTimeout(pollT);
  if (!me?.token) return joinForm();
  try {
    const s = await rpc('p_state', { p_token: me.token });
    $('#net').classList.add('hidden');
    if (s.error === 'no_player') { save(null); me = null; return joinForm(); }
    st = s;
    const g = s.game;
    if (g && g.remaining_ms != null) { deadline = performance.now() + g.remaining_ms; total = g.time * 1000; }
    else deadline = null;
    startAt = g?.intro?.start_ms > 0 ? performance.now() + g.intro.start_ms : null;
    render();
  } catch { $('#net').classList.remove('hidden'); }
  pollT = setTimeout(poll, st?.game?.phase === 'question' ? 800 : 1200);
}

function stateKey() {
  const g = st.game;
  if (st.kicked || st.closed) return 'x' + st.kicked + st.closed;
  if (!g) return 'lobby';
  const answered = !!g.answer || pending === g.id + ':' + g.q_index;
  const expired = g.phase === 'question' && deadline != null && deadline - performance.now() <= 0;
  return [g.id, g.phase, g.q_index, answered, expired, inIntro(g), JSON.stringify(g.answer), JSON.stringify(g.me), JSON.stringify(g.top), !!g.summary].join('|');
}

function render() {
  if (!st) return;
  const k = stateKey();
  if (k === lastKey) return;
  const g = st.game;
  if (!g || g.phase !== 'question' || lastKey.split('|')[2] !== String(g.q_index)) sel = new Set();
  lastKey = k;
  if (st.kicked) return msg('✕', t('kicked'), true);
  if (st.closed) return msg('✓', t('closed'), true);
  if (!g) {
    msg('✓', t('youAreIn'), false, `<div class="big" style="margin:10px 0">${esc(st.nick)}</div><p>${esc(t('waitStart'))}</p>${selfieBlock()}`);
    bindSelfie(async () => { try { await rpc('p_set_avatar', { p_token: me.token, p_avatar: selfie || null }); } catch {} lastKey = ''; render(); });
    return;
  }
  if (g.phase === 'question') return question(g);
  if (g.phase === 'results') return results(g);
  if (g.phase === 'leaderboard') return leaders(g);
  if (g.phase === 'end') return endView(g);
}

function msg(icon, title, leave, extra = '') {
  view.innerHTML = `<div class="card status"><div class="icon">${esc(icon)}</div><div class="big">${esc(title)}</div>${extra}
    ${leave ? `<button class="light" id="lv" style="margin-top:16px">${esc(t('leave'))}</button>` : ''}</div>`;
  if (leave) $('#lv').onclick = () => { save(null); me = null; lastKey = ''; joinForm(); };
}

const qHead = g => `<div class="row" style="justify-content:space-between"><span class="muted">${esc(t('question'))} ${g.q_index + 1}/${g.q_count}</span><b id="secs"></b></div>
  ${g.remaining_ms != null ? '<div class="timerbar"><i id="tbar"></i></div>' : ''}`;

function introView(g) {
  const txt = L(g.intro.text, g.intro.text_ru);
  view.innerHTML = `<div class="card status intro"><div class="muted">${esc(t('question'))} ${g.q_index + 1}/${g.q_count}</div>
    <div class="big introtxt">${esc(txt)}</div><div class="introcnt" id="icnt">${Math.ceil((startAt - performance.now()) / 1000)}</div>
    <div class="muted">${esc(t('introSoon'))}</div></div>`;
}

function question(g) {
  const q = g.question;
  if (inIntro(g)) return introView(g);
  if (g.answer || pending === g.id + ':' + g.q_index)
    return msg('✓', t('received'), false, `<p>${esc(t('waitOthers'))}</p>`);
  if (deadline != null && deadline - performance.now() <= 0) return msg('⏱', t('timeUp'));
  let body;
  if (q.type === 'open') {
    body = `<textarea id="otext" rows="4" maxlength="500" placeholder="${esc(t('typeAnswer'))}"></textarea>
      <button id="send" style="width:100%">${esc(t('submit'))}</button>`;
  } else {
    body = `${q.multi ? `<p class="muted" style="margin:0">${esc(t('chooseMany'))}</p>` : ''}
      <div class="answers ${q.options.length > 4 || q.options.some(o => o.length > 40) ? 'one' : ''}">
      ${q.options.map((o, i) => `<button class="ans c${i}" data-i="${i}">${shape(i)}<span>${esc(optText(q, i))}</span></button>`).join('')}</div>
      ${q.multi ? `<button id="send" style="width:100%" disabled>${esc(t('submit'))}</button>` : ''}`;
  }
  view.innerHTML = `${qHead(g)}<div class="card"><div class="big">${esc(qText(q))}</div><div id="qimg"></div></div>${body}`;
  if (q.image_url) { const im = new Image(); im.src = q.image_url; im.className = 'thumb'; im.alt = ''; $('#qimg').replaceChildren(im); }
  else if (q.has_image) showImage(g);
  view.querySelectorAll('.ans').forEach(b => b.onclick = () => {
    const i = +b.dataset.i;
    if (!q.multi) return send(g, [i], null);
    sel.has(i) ? sel.delete(i) : sel.add(i);
    b.classList.toggle('sel', sel.has(i));
    $('#send').disabled = sel.size === 0;
  });
  const sendBtn = $('#send');
  if (sendBtn) sendBtn.onclick = () => q.type === 'open'
    ? ($('#otext').value.trim() && send(g, [], $('#otext').value))
    : send(g, [...sel].sort((a, b) => a - b), null);
}

async function showImage(g) {
  const k = g.id + ':' + g.q_index;
  if (!(k in imgs)) { try { imgs[k] = await rpc('p_image', { p_token: me.token, p_game: g.id, p_q: g.q_index }); } catch { imgs[k] = null; } }
  const box = $('#qimg');
  if (box && imgs[k] && /^(data:image\/|https:\/\/)/.test(imgs[k])) { const im = new Image(); im.src = imgs[k]; im.className = 'thumb'; im.alt = ''; box.replaceChildren(im); }
}

async function send(g, choices, text) {
  view.querySelectorAll('button').forEach(b => b.disabled = true);
  try {
    const r = await retry(() => rpc('p_answer', { p_token: me.token, p_q: g.q_index, p_choices: choices, p_text: text }));
    if (r.ok) { pending = g.id + ':' + g.q_index; lastKey = ''; render(); return; }
    if (r.error === 'too_late' || r.error === 'closed') { lastKey = ''; return msg('⏱', t('timeUp')); }
  } catch {}
  view.querySelectorAll('button').forEach(b => b.disabled = false);
  $('#net').classList.remove('hidden');
}

function correctList(g) {
  if (!g.correct) return '';
  return `<div class="card" style="margin-top:12px;text-align:left"><b>${esc(t('rightWas'))}:</b>
    ${g.correct.map(i => `<div class="row" style="margin-top:6px"><span class="tag c${i}" style="color:#fff">${shape(i)}</span>${esc(optText(g.question, i))}</div>`).join('')}</div>`;
}

function results(g) {
  const a = g.answer;
  if (!a) return msg('–', t('noAnswer'), false, correctList(g));
  if (g.kind === 'quiz' && a.correct != null)
    return msg(a.correct ? '✓' : '✕', a.correct ? t('correct') : t('wrong'), false,
      `<div class="big" style="margin-top:8px">+${a.points} ${esc(t('pts'))}</div>${a.correct ? '' : correctList(g)}`);
  if (g.kind === 'quiz') return msg('✓', t('received'), false, `<p>${esc(t('answersShownEnd'))}</p>`);
  return msg('✓', t('received'), false, `<p>${esc(t('nextSoon'))}</p>`);
}

function leaders(g) {
  // Telefonā rāda tikai paša rezultātu; līderu tabula ir uz lielā ekrāna
  const a = g.answer, m = g.me;
  let icon = '–', title = t('noAnswer'), extra = '';
  if (a && g.kind === 'quiz' && a.correct != null) { icon = a.correct ? '✓' : '✕'; title = a.correct ? t('correct') : t('wrong'); extra = `<div class="big" style="margin-top:8px">+${a.points} ${esc(t('pts'))}</div>`; }
  else if (a) { icon = '✓'; title = t('received'); extra = `<p>${esc(t('answersShownEnd'))}</p>`; }
  if (a && a.correct === false || (!a && g.correct)) extra += correctList(g);
  extra += m ? `<p class="muted" style="margin:14px 0 0">${esc(t('score'))}: <b>${m.score}</b> · ${esc(t('yourPlace'))}: <b>${m.rank}.</b> ${esc(t('of'))} ${g.total}</p>` : '';
  extra += `<p class="muted" style="margin:6px 0 0">${esc(t('lookScreen'))}</p>`;
  msg(icon, title, false, extra);
  const card = view.querySelector('.status'); if (a?.correct) card.classList.add('win'); else if (a && a.correct === false) card.classList.add('lose');
}

function endView(g) {
  const sum = (g.summary || []).map((q, i) => {
    const mine = q.mine;
    let ans = t('noResp');
    if (mine?.text) ans = mine.text;
    else if (mine?.choices?.length) ans = mine.choices.map(c => optText(q, c)).join(', ');
    const right = q.correct ? q.correct.map(c => optText(q, c)).join(', ') : '';
    return `<div class="sumq"><b>${i + 1}. ${esc(qText(q))}</b><div>${esc(ans)}
      ${g.kind === 'quiz' && mine ? ` <span class="tag ${mine.correct ? 'ok' : 'bad'}">${mine.correct ? '✓ +' + mine.points : '✕'}</span>` : ''}</div>
      ${g.kind === 'quiz' && !mine?.correct ? `<div class="muted">${esc(t('rightWas'))}: ${esc(right)}</div>` : ''}</div>`;
  }).join('');
  const head = g.kind === 'quiz' && g.me
    ? `<div class="card status"><div class="muted">${esc(t('gameOver'))}</div><div class="icon">${g.me.rank}.</div>
       <div class="big">${esc(t('place'))} ${esc(t('of'))} ${g.total} · ${g.me.score} ${esc(t('pts'))}</div></div>`
    : `<div class="card status"><div class="icon">✓</div><div class="big">${esc(t('thanks'))}</div></div>`;
  view.innerHTML = `${head}<div class="card"><b>${esc(t('yourAnswers'))}</b>${sum}</div>`;
}

// taimeris
setInterval(() => {
  const g = st?.game;
  if (!g || g.phase !== 'question') return;
  if (startAt != null) {
    const c = $('#icnt'), il = startAt - performance.now();
    if (c) c.textContent = Math.max(1, Math.ceil(il / 1000));
    if (il <= 0) { startAt = null; render(); }
    return;
  }
  if (deadline == null) return;
  const left = Math.max(0, deadline - performance.now());
  const s = $('#secs'), b = $('#tbar');
  if (s) s.textContent = Math.ceil(left / 1000) + ' ' + t('s');
  if (b) b.style.width = (total ? (left / total) * 100 : 0) + '%';
  if (left <= 0) render();
}, 250);

document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
me?.token ? poll() : joinForm();
