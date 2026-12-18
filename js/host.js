import { sb, $, esc, shape, rpc, joinUrl, qrSvg, toast, ask, langButton, fmtDate, validateSet, avatar } from './common.js?v=10';
import { t, applyStatic, lang } from './i18n.js?v=10';
import { nextAction, doAction, autoClose } from './control.js?v=10';
import { parseQuestions } from './importer.js?v=10';

const app = $('#app');
let user = null;
langButton($('#lang'));
applyStatic();
addEventListener('langchange', () => { applyStatic(); route(); });
$('#logout').onclick = async () => { await sb.auth.signOut(); location.hash = ''; boot(); };

// ============ pieteikšanās ============
function authView(mode = 'login', note = '') {
  app.innerHTML = `<form class="authbox" id="af">
    <div class="logo" style="margin-bottom:12px"><b>K</b>Kvizlis</div>
    <h2 style="margin-top:0">${esc(mode === 'login' ? t('login') : t('signup'))}</h2>
    <label for="em">${esc(t('email'))}</label><input id="em" type="email" autocomplete="username" required>
    <label for="pw">${esc(t('password'))}</label><input id="pw" type="password" minlength="8" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required>
    <p class="err" id="aerr"></p><p class="muted" id="anote"></p>
    <button type="submit" style="width:100%">${esc(mode === 'login' ? t('login') : t('signup'))}</button>
    <p><a href="#" id="swap">${esc(mode === 'login' ? t('noAccount') : t('haveAccount'))}</a></p></form>`;
  $('#anote').textContent = note;
  $('#swap').onclick = e => { e.preventDefault(); authView(mode === 'login' ? 'signup' : 'login'); };
  $('#af').onsubmit = async e => {
    e.preventDefault();
    const email = $('#em').value.trim(), password = $('#pw').value;
    const r = mode === 'login' ? await sb.auth.signInWithPassword({ email, password }) : await sb.auth.signUp({ email, password });
    if (r.error) { $('#aerr').textContent = r.error.message; return; }
    if (!r.data.session) return authView('login', t('checkEmail'));
    boot();
  };
}

async function boot() {
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  $('#logout').classList.toggle('hidden', !user);
  if (!user) return authView();
  route();
}
addEventListener('hashchange', route);

let pollT = null;
function route() {
  clearTimeout(pollT); pollT = null;
  if (!user) return;
  const [v, id] = location.hash.slice(1).split('/');
  if (v === 'edit' && id) return editor(id);
  if (v === 'room') return roomView();
  if (v === 'report' && id) return report(id);
  return dashboard();
}

// ============ sākuma panelis ============
const newQuestion = () => ({ type: 'choice', text: '', options: [0, 1, 2, 3].map(() => ({ text: '', correct: false })), multi: false, timer: true, time: 20, speed: true, image: null });

async function loadSets() {
  const { data, error } = await sb.from('quiz_sets').select('id,title,kind,questions,settings,updated_at').order('created_at').order('title');
  if (error) throw error;
  return data;
}

async function dashboard() {
  $('#savestate').textContent = '';
  let sets = await loadSets();
  if (!sets.length) {
    // pirmā pieteikšanās: divi tukši melnraksti
    await sb.from('quiz_sets').insert([
      { title: t('defaultSet1'), kind: 'quiz', questions: [newQuestion()], settings: { reveal: 'each' } },
      { title: t('defaultSet2'), kind: 'quiz', questions: [newQuestion()], settings: { reveal: 'each' } }]);
    sets = await loadSets();
  }
  const { data: games } = await sb.from('games').select('id,title,kind,created_at,player_count,phase').order('created_at', { ascending: false }).limit(100);
  const roomId = localStorage.getItem('kv_room');
  app.innerHTML = `
    <div class="row" style="justify-content:space-between"><h2>${esc(t('mySets'))}</h2>
      <div class="row"><button class="light" id="newbulk">📋 ${esc(t('bulkNew'))}</button><button class="light" id="newset">${esc(t('newSet'))}</button>
      <button class="accent" id="openroom">${esc(roomId ? t('backToRoom') : t('openRoom'))}</button></div></div>
    <div class="grid">${sets.map(s => {
      const issues = validateSet(s);
      return `<div class="setcard"><h3>${esc(s.title)}</h3>
        <div class="muted">${esc(t(s.kind))} · ${s.questions.length} ${esc(t('questions'))}</div>
        <div class="${issues.length ? 'err' : ''}" style="font-size:14px">${issues.length ? '⚠ ' + esc(issues[0].msg) : '✓ ' + esc(t('valid'))}</div>
        <div class="row" style="margin-top:auto"><a href="#edit/${s.id}"><button class="small">${esc(t('edit'))}</button></a>
          <button class="small light" data-dup="${s.id}">${esc(t('duplicate'))}</button>
          <button class="small light" data-del="${s.id}">${esc(t('del'))}</button></div></div>`;
    }).join('')}</div>
    <h2>${esc(t('reports'))}</h2>
    ${games?.length ? `<div class="scroll"><table><thead><tr><th>${esc(t('date'))}</th><th>${esc(t('title'))}</th><th>${esc(t('mode'))}</th><th>${esc(t('players'))}</th></tr></thead><tbody>
      ${games.map(g => `<tr><td>${esc(fmtDate(g.created_at))}</td><td><a href="#report/${g.id}">${esc(g.title)}</a></td><td>${esc(t(g.kind))}</td><td>${g.player_count}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="muted">${esc(t('noGames'))}</p>`}`;
  $('#newset').onclick = async () => {
    const { data } = await sb.from('quiz_sets').insert({ title: t('newSetName'), kind: 'quiz', questions: [newQuestion()], settings: { reveal: 'each' } }).select('id').single();
    location.hash = 'edit/' + data.id;
  };
  $('#openroom').onclick = () => { location.hash = 'room'; };
  $('#newbulk').onclick = async () => {
    const { data } = await sb.from('quiz_sets').insert({ title: t('newSetName'), kind: 'quiz', questions: [newQuestion()], settings: { reveal: 'each' } }).select('id').single();
    openBulk = true; location.hash = 'edit/' + data.id;
  };
  app.querySelectorAll('[data-dup]').forEach(b => b.onclick = async () => {
    const s = sets.find(x => x.id === b.dataset.dup);
    await sb.from('quiz_sets').insert({ title: s.title + ' ' + t('copyOf'), kind: s.kind, questions: s.questions, settings: s.settings });
    dashboard();
  });
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const s = sets.find(x => x.id === b.dataset.del);
    if (!await ask(t('delSet', { s: s.title }), t('del'))) return;
    await sb.from('quiz_sets').delete().eq('id', s.id);
    dashboard();
  });
}

// ============ redaktors ============
let ed = null, qi = 0, saveT = null, dirty = false, openBulk = false;
function setSave(s) { $('#savestate').textContent = s; }
function touch() {
  dirty = true; setSave(t('saving'));
  clearTimeout(saveT); saveT = setTimeout(saveNow, 700);
}
async function saveNow() {
  if (!ed || !dirty) return;
  dirty = false;
  const { error } = await sb.from('quiz_sets').update({ title: ed.title, kind: ed.kind, settings: ed.settings, questions: ed.questions, updated_at: new Date().toISOString() }).eq('id', ed.id);
  if (error) { dirty = true; setSave(t('saveErr')); clearTimeout(saveT); saveT = setTimeout(saveNow, 2500); }
  else if (!dirty) { setSave(t('saved')); renderIssues(); }
}
addEventListener('beforeunload', e => { if (dirty) { saveNow(); e.preventDefault(); } });

async function editor(id) {
  const { data, error } = await sb.from('quiz_sets').select('*').eq('id', id).single();
  if (error) { location.hash = ''; return; }
  ed = data; ed.settings ||= {}; ed.settings.reveal ||= 'each'; qi = 0;
  setSave(t('saved'));
  drawEditor();
  if (openBulk) { openBulk = false; bulkImport(); }
}

function drawEditor() {
  const q = ed.questions[qi];
  const issues = validateSet(ed);
  const bad = new Set(issues.map(i => i.q));
  app.innerHTML = `
    <div class="row" style="margin-bottom:14px"><a href="#" id="back"><button class="light small">${esc(t('back'))}</button></a>
      <input id="stitle" class="grow" style="font-size:22px;font-weight:700;max-width:560px" value="${esc(ed.title)}" aria-label="${esc(t('title'))}">
      <button class="accent small" id="bulk">📋 ${esc(t('bulk'))}</button>
      <button class="light small" id="trall">${esc(t('translate'))}</button>
      <select id="skind" style="width:auto"><option value="quiz">${esc(t('quiz'))}</option><option value="survey">${esc(t('survey'))}</option></select></div>
    <div id="issues"></div>
    <div class="editor" style="margin-top:14px">
      <div class="panel"><div class="qlist" id="qlist">${ed.questions.map((x, i) => `<div class="qitem ${i === qi ? 'on' : ''} ${bad.has(i) ? 'bad' : ''}" data-q="${i}" draggable="true">
          <span class="n">${i + 1}.</span><span class="tx">${x.intro?.trim() ? `<span class="qintro">📣</span>` : ''}${esc(x.text || '…')}</span></div>`).join('')}</div>
        <button class="light small" id="addq" style="width:100%;margin-top:10px">${esc(t('addQ'))}</button></div>
      <div class="panel">${q ? `
        <div class="row" style="justify-content:space-between"><b>${esc(t('question'))} ${qi + 1}</b>
          <div class="row"><button class="small light" id="qup" ${qi === 0 ? 'disabled' : ''} title="${esc(t('up'))}">↑</button>
          <button class="small light" id="qdown" ${qi === ed.questions.length - 1 ? 'disabled' : ''} title="${esc(t('down'))}">↓</button>
          <button class="small light" id="qcopy">${esc(t('copyQ'))}</button>
          <button class="small light" id="qdel" ${ed.questions.length < 2 ? 'disabled' : ''}>${esc(t('delQ'))}</button></div></div>
        <details class="introbox" ${q.intro?.trim() ? 'open' : ''}><summary>📣 ${esc(t('introLabel'))}</summary>
          <input id="qintro" maxlength="200" placeholder="${esc(t('introPh'))}" value="${esc(q.intro || '')}">
          <div class="row" style="margin-top:6px"><input id="qintroru" class="ru grow" maxlength="200" placeholder="${esc(t('introRu'))}" value="${esc(q.intro_ru || '')}">
          <label style="margin:0;white-space:nowrap">${esc(t('introSecs'))} <input id="qintros" type="number" min="3" max="60" style="width:5em" value="${q.intro_s || 10}"></label></div></details>
        <label for="qtext">${esc(t('qText'))}</label><textarea id="qtext" rows="3" maxlength="400">${esc(q.text)}</textarea>
        <label for="qtextru" class="rulabel">${esc(t('ruText'))}</label><textarea id="qtextru" class="ru" rows="2" maxlength="400" title="${esc(t('ruHint'))}">${esc(q.text_ru || '')}</textarea>
        ${q.type === 'open' ? '' : `<label>${esc(t('option'))}</label>
          <div id="opts">${q.options.map((o, i) => `<div class="optrow"><span class="sw c${i}">${shape(i)}</span>
            <div class="optin"><input data-opt="${i}" value="${esc(o.text)}" maxlength="120" aria-label="${esc(t('option'))} ${i + 1}">
            <input data-optru="${i}" class="ru" value="${esc(o.text_ru || '')}" maxlength="120" placeholder="${esc(t('ruText'))}" aria-label="${esc(t('ruText'))} ${i + 1}"></div>
            ${ed.kind === 'quiz' ? `<label><input type="checkbox" data-cor="${i}" ${o.correct ? 'checked' : ''}>${esc(t('markCorrect'))}</label>` : ''}
            <button class="small light" data-rmopt="${i}" ${q.options.length <= 2 ? 'disabled' : ''} aria-label="${esc(t('del'))}">✕</button></div>`).join('')}</div>
          <button class="small light" id="addopt" ${q.options.length >= 6 ? 'disabled' : ''}>${esc(t('addOpt'))}</button>`}
        <label>${esc(t('funImg'))}</label>
        <div class="row"><label class="light" style="margin:0"><input type="file" id="img" accept="image/*" style="display:none"><span class="tag" style="background:var(--line);padding:8px 12px;cursor:pointer">${esc(t('addImage'))}</span></label>
          ${q.image ? `<button class="small light" id="rmimg">${esc(t('removeImage'))}</button>` : ''}</div>
        <input id="imgurl" style="margin-top:8px" placeholder="${esc(t('imageUrl'))}" value="${esc(/^https:/.test(q.image || '') ? q.image : '')}">
        ${q.image ? `<img class="thumb" src="${esc(q.image)}" alt="">` : ''}
        <div style="margin-top:16px"><button class="light" id="prev">📱 ${esc(t('preview'))}</button></div>` : ''}
      </div>
      <div class="panel"><b>${esc(t('settings'))}</b>${q ? `
        <label for="qtype">${esc(t('qType'))}</label>
        <select id="qtype"><option value="choice">${esc(t('tChoice'))}</option>${ed.kind === 'survey' || q.type === 'open' ? `<option value="open">${esc(t('tOpen'))}</option>` : ''}</select>
        ${q.type === 'open' ? '' : `<label class="check"><input type="checkbox" id="qmulti" ${q.multi ? 'checked' : ''}>${esc(t('multi'))}</label>`}
        <label class="check"><input type="checkbox" id="qtimer" ${q.timer !== false ? 'checked' : ''}>${esc(t('timer'))}</label>
        ${q.timer !== false ? `<div class="row"><input id="qtime" type="number" min="5" max="120" value="${q.time ?? 20}" style="width:100px"><span>${esc(t('seconds'))}</span></div>` : ''}
        ${ed.kind === 'quiz' && q.timer !== false ? `<label class="check"><input type="checkbox" id="qspeed" ${q.speed !== false ? 'checked' : ''}>${esc(t('speed'))}</label>` : ''}` : ''}
        ${ed.kind === 'quiz' ? `<hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
          <label for="reveal">${esc(t('reveal'))}</label>
          <select id="reveal"><option value="each">${esc(t('revealEach'))}</option><option value="end">${esc(t('revealEnd'))}</option></select>` : ''}
      </div></div>`;
  renderIssues();
  $('#skind').value = ed.kind;
  if (q) $('#qtype').value = q.type || 'choice';
  if ($('#reveal')) $('#reveal').value = ed.settings.reveal;
  bindEditor();
}

function renderIssues() {
  const box = $('#issues'); if (!box || !ed) return;
  const issues = validateSet(ed);
  box.innerHTML = issues.length
    ? `<div class="issues"><b>${esc(t('fixThese'))}</b><ul>${issues.map(i => `<li><a href="#" data-goq="${i.q}">${esc(i.msg)}</a></li>`).join('')}</ul></div>`
    : `<div class="issues okk">✓ ${esc(t('valid'))}</div>`;
  box.querySelectorAll('[data-goq]').forEach(a => a.onclick = e => { e.preventDefault(); if (+a.dataset.goq >= 0) { qi = +a.dataset.goq; drawEditor(); } });
  document.querySelectorAll('.qitem').forEach(el => el.classList.toggle('bad', issues.some(i => i.q === +el.dataset.q)));
}

function bindEditor() {
  const q = ed.questions[qi];
  const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
  on('#stitle', 'input', e => { ed.title = e.target.value; touch(); });
  on('#skind', 'change', e => {
    ed.kind = e.target.value;
    if (ed.kind === 'quiz') ed.questions.forEach(x => { if (x.type === 'open') x.type = 'choice'; if (!x.options?.length) x.options = newQuestion().options; });
    touch(); drawEditor();
  });
  on('#reveal', 'change', e => { ed.settings.reveal = e.target.value; touch(); });
  app.querySelectorAll('.qitem').forEach(el => {
    el.onclick = () => { qi = +el.dataset.q; drawEditor(); };
    el.ondragstart = e => e.dataTransfer.setData('text/plain', el.dataset.q);
    el.ondragover = e => e.preventDefault();
    el.ondrop = e => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'), to = +el.dataset.q; move(from, to); };
  });
  on('#bulk', 'click', () => bulkImport());
  on('#trall', 'click', async e => {
    const b = e.target; b.disabled = true; b.textContent = t('translating');
    try { await translateSet(ed, true); touch(); drawEditor(); toast(t('translated'), 3500); }
    catch { toast(t('trErr'), 4000); b.disabled = false; b.textContent = t('translate'); }
  });
  on('#addq', 'click', () => { ed.questions.push(newQuestion()); qi = ed.questions.length - 1; touch(); drawEditor(); $('#qtext')?.focus(); });
  if (!q) return;
  on('#qup', 'click', () => move(qi, qi - 1));
  on('#qdown', 'click', () => move(qi, qi + 1));
  on('#qcopy', 'click', () => { ed.questions.splice(qi + 1, 0, structuredClone(q)); qi++; touch(); drawEditor(); });
  on('#qdel', 'click', async () => { if (!await ask(t('delQ') + ' ' + (qi + 1) + '?', t('del'))) return; ed.questions.splice(qi, 1); qi = Math.max(0, qi - 1); touch(); drawEditor(); });
  on('#qintro', 'input', e => { q.intro = e.target.value; const tx = $(`.qitem[data-q="${qi}"] .tx`); if (tx) tx.innerHTML = (q.intro.trim() ? '<span class="qintro">📣</span>' : '') + esc(q.text || '…'); touch(); });
  on('#qintroru', 'input', e => { q.intro_ru = e.target.value; q.intro_ru_manual = !!e.target.value.trim(); touch(); });
  on('#qintros', 'change', e => { q.intro_s = Math.max(3, Math.min(60, +e.target.value || 10)); e.target.value = q.intro_s; touch(); });
  on('#qtextru', 'input', e => { q.text_ru = e.target.value; q.ru_manual = !!e.target.value.trim(); touch(); });
  app.querySelectorAll('[data-optru]').forEach(el => el.oninput = () => { q.options[+el.dataset.optru].text_ru = el.value; touch(); });
  on('#imgurl', 'change', e => { const v = e.target.value.trim(); if (!v || /^https:\/\//.test(v)) { q.image = v || null; touch(); drawEditor(); } });
  on('#qtext', 'input', e => { q.text = e.target.value; const tx = $(`.qitem[data-q="${qi}"] .tx`); if (tx) tx.innerHTML = (q.intro?.trim() ? '<span class="qintro">📣</span>' : '') + esc(q.text || '…'); touch(); });
  app.querySelectorAll('[data-opt]').forEach(el => el.oninput = () => { q.options[+el.dataset.opt].text = el.value; touch(); });
  app.querySelectorAll('[data-cor]').forEach(el => el.onchange = () => {
    q.options[+el.dataset.cor].correct = el.checked;
    if (q.options.filter(o => o.correct).length > 1 && !q.multi) { q.multi = true; touch(); return drawEditor(); }
    touch();
  });
  app.querySelectorAll('[data-rmopt]').forEach(el => el.onclick = () => { q.options.splice(+el.dataset.rmopt, 1); touch(); drawEditor(); });
  on('#addopt', 'click', () => { q.options.push({ text: '', correct: false }); touch(); drawEditor(); app.querySelector(`[data-opt="${q.options.length - 1}"]`)?.focus(); });
  on('#qtype', 'change', e => { q.type = e.target.value; if (q.type === 'choice' && !q.options?.length) q.options = newQuestion().options; touch(); drawEditor(); });
  on('#qmulti', 'change', e => { q.multi = e.target.checked; touch(); });
  on('#qtimer', 'change', e => { q.timer = e.target.checked; touch(); drawEditor(); });
  on('#qtime', 'input', e => { q.time = Math.round(+e.target.value || 0); touch(); });
  on('#qspeed', 'change', e => { q.speed = e.target.checked; touch(); });
  on('#rmimg', 'click', () => { q.image = null; touch(); drawEditor(); });
  on('#img', 'change', async e => { const f = e.target.files[0]; if (!f) return; q.image = await shrink(f); touch(); drawEditor(); });
  on('#prev', 'click', () => preview(q));
}

function move(from, to) {
  if (to < 0 || to >= ed.questions.length || from === to) return;
  const [x] = ed.questions.splice(from, 1); ed.questions.splice(to, 0, x); qi = to; touch(); drawEditor();
}

// Attēlu samazina līdz 1000 px un saglabā kā JPEG
function shrink(file) {
  if (file.type === 'image/gif' && file.size < 2.5e6) return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  return new Promise((res, rej) => {
    const im = new Image(); const url = URL.createObjectURL(file);
    im.onload = () => {
      const k = Math.min(1, 1000 / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.8));
    };
    im.onerror = rej; im.src = url;
  });
}

function preview(q) {
  const m = document.createElement('div'); m.className = 'modal';
  const opts = q.type === 'open' ? `<textarea rows="3" placeholder="${esc(t('typeAnswer'))}"></textarea><button>${esc(t('submit'))}</button>`
    : `<div class="answers ${q.options.length > 4 ? 'one' : ''}">${q.options.map((o, i) => `<div class="ans c${i}">${shape(i)}<span>${esc(o.text)}</span></div>`).join('')}</div>
       ${q.multi ? `<button>${esc(t('submit'))}</button>` : ''}`;
  m.innerHTML = `<div class="box" style="background:transparent;max-width:380px;padding:0"><div class="phoneprev">
    <div class="row" style="justify-content:space-between"><span>${esc(t('question'))} ${qi + 1}/${ed.questions.length}</span><b>${q.timer !== false ? (q.time || 20) + ' ' + t('s') : ''}</b></div>
    ${q.timer !== false ? '<div class="timerbar"><i style="width:70%"></i></div>' : ''}
    <div class="card"><div class="big">${esc(q.text || '…')}</div>${q.image ? `<img class="thumb" src="${esc(q.image)}" alt="">` : ''}</div>${opts}</div>
    <button class="light" style="width:100%;margin-top:10px">${esc(t('close'))}</button></div>`;
  m.onclick = e => { if (e.target === m || e.target.textContent === t('close')) m.remove(); };
  document.body.append(m);
}

// ============ jautājumu ielīmēšana ar sarakstu ============
function bulkImport() {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="box" style="max-width:980px">
    <div class="row" style="justify-content:space-between"><h2 style="margin:0">📋 ${esc(t('bulk'))}</h2><button class="light small" data-x>${esc(t('close'))}</button></div>
    <p class="muted" style="margin:6px 0 10px">${esc(t('bulkHelp'))}</p>
    <div class="bulkgrid"><div>
      <textarea id="bulktext" rows="16" placeholder="${esc(t('bulkExample'))}"></textarea>
      <div class="row" style="margin-top:8px"><label class="tag" style="background:var(--line);padding:8px 12px;cursor:pointer;margin:0">📄 ${esc(t('bulkFile'))}<input type="file" id="bulkfile" accept=".txt,.md,.csv,.json,text/*" style="display:none"></label></div>
    </div><div><b id="bulkcount"></b><div id="bulkprev" class="bulkprev"></div></div></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px">
      <label class="check" style="margin:0 auto 0 0"><input type="radio" name="bm" value="add" checked> ${esc(t('bulkAdd'))}</label>
      <label class="check" style="margin:0"><input type="radio" name="bm" value="replace"> ${esc(t('bulkReplace'))}</label>
      <button id="bulkgo" class="accent" disabled>${esc(t('bulkGo'))}</button></div></div>`;
  document.body.append(m);
  const ta = m.querySelector('#bulktext'); let parsed = { questions: [], warnings: [] };
  const upd = () => {
    parsed = parseQuestions(ta.value);
    const W = {}; parsed.warnings.forEach(w => (W[w.q] ||= []).push(t(w.key, { v: w.v || '' })));
    m.querySelector('#bulkcount').textContent = t('bulkFound', { n: parsed.questions.length });
    m.querySelector('#bulkprev').innerHTML = parsed.questions.map((q, i) => `<div class="bq ${W[i] ? 'warn' : ''}">${q.intro ? `<div class="qintro" style="margin-bottom:4px">📣 ${esc(q.intro)}</div>` : ''}<b>${i + 1}. ${esc(q.text || '…')}</b>
      <div>${q.options.map((o, k) => `<span class="bo ${o.correct ? 'ok' : ''}">${o.correct ? '✓ ' : ''}${esc(o.text)}</span>`).join('')}</div>
      ${W[i] ? `<div class="err" style="font-size:13px">⚠ ${W[i].map(esc).join(' · ')}</div>` : ''}
      <div class="muted" style="font-size:12px">${q.time} ${esc(t('s'))}${q.multi ? ' · ' + esc(t('multi')) : ''}</div></div>`).join('');
    m.querySelector('#bulkgo').disabled = parsed.questions.length === 0;
  };
  ta.oninput = upd;
  m.querySelector('#bulkfile').onchange = async e => { const f = e.target.files[0]; if (f) { ta.value = await f.text(); upd(); } };
  m.querySelector('[data-x]').onclick = () => m.remove();
  m.querySelector('#bulkgo').onclick = () => {
    const replace = m.querySelector('[name=bm]:checked').value === 'replace';
    const empty = ed.questions.length === 1 && !String(ed.questions[0].text || '').trim();
    ed.questions = (replace || empty) ? parsed.questions : ed.questions.concat(parsed.questions);
    if (ed.kind !== 'quiz') ed.kind = 'quiz';
    qi = 0; touch(); drawEditor(); m.remove();
    toast(t('bulkDone', { n: parsed.questions.length }), 3500);
    translateSet(ed, false).then(() => { touch(); drawEditor(); }).catch(() => {});
  };
  ta.focus();
}

// ============ automātiskā tulkošana LV -> RU ============
async function tr1(text) {
  const q = encodeURIComponent(text);
  try {
    const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=lv&tl=ru&dt=t&q=${q}`);
    if (r.ok) { const j = await r.json(); const out = j[0].map(x => x[0]).join(''); if (out) return out; }
  } catch {}
  const r = await fetch(`https://api.mymemory.translated.net/get?q=${q}&langpair=lv|ru`);
  const j = await r.json();
  if (!j.responseData?.translatedText || j.responseStatus != 200) throw new Error('tr');
  return j.responseData.translatedText;
}
// Iztulko tukšos krievu laukus (force: arī tos, kas jau aizpildīti automātiski)
async function translateSet(set, force) {
  const jobs = [];
  for (const q of set.questions) {
    if (String(q.text || '').trim() && (force ? !q.ru_manual : !q.text_ru)) jobs.push(async () => { q.text_ru = await tr1(q.text); });
    if (String(q.intro || '').trim() && (force ? !q.intro_ru_manual : !q.intro_ru)) jobs.push(async () => { q.intro_ru = await tr1(q.intro); });
    for (const o of q.options || []) if (String(o.text || '').trim() && (force || !o.text_ru) && !/^\d+([.,]\d+)?$/.test(o.text.trim())) jobs.push(async () => { o.text_ru = await tr1(o.text); });
  }
  for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(f => f()));
}

// ============ spēles istaba ============
let room = null;
async function roomView() {
  $('#savestate').textContent = '';
  let id = localStorage.getItem('kv_room');
  if (id) {
    const { data } = await sb.from('rooms').select('*').eq('id', id).maybeSingle();
    room = data && !data.closed ? data : null;
  }
  if (!room) { room = await rpc('h_create_room'); localStorage.setItem('kv_room', room.id); }
  const sets = await loadSets();
  const url = joinUrl(room.pin);
  app.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:10px"><a href="#"><button class="light small">${esc(t('back'))}</button></a>
      <div class="row"><button class="accent" id="scrbtn">🖥 ${esc(t('openScreen'))}</button><button class="small danger" id="closeroom">${esc(t('closeRoom'))}</button></div></div>
    <div class="roomgrid"><div class="ctrl">
      <div class="panel"><div class="row" style="align-items:flex-start;gap:20px">
        <div style="width:170px">${qrSvg(url)}</div>
        <div class="grow"><div class="muted">${esc(t('pinLabel'))}</div><div style="font-size:44px;font-weight:800;letter-spacing:.08em">${esc(room.pin)}</div>
          <div class="muted" style="margin-top:6px">${esc(t('joinAt'))}</div><a href="${esc(url)}" target="_blank" rel="noopener" style="word-break:break-all">${esc(url)}</a>
          <div style="margin-top:8px"><button class="small light" id="copylink">${esc(t('copyLink'))}</button></div></div></div></div>
      <div class="panel" id="gamebox"></div>
      <div class="panel" id="startbox">
        <label for="setsel">${esc(t('chooseSet'))}</label>
        <select id="setsel">${sets.map(s => `<option value="${s.id}">${esc(s.title)} (${esc(t(s.kind))}, ${s.questions.length})</option>`).join('')}</select>
        <div id="setcheck" style="margin:10px 0"></div>
        <button id="startbtn" class="accent" style="width:100%;font-size:20px">${esc(t('start'))}</button></div>
    </div>
    <div class="panel"><div class="row" style="justify-content:space-between"><b id="pcount"></b><button class="small light" id="lockbtn"></button></div>
      <div class="plist" id="plist" style="margin-top:10px"></div></div></div>`;
  $('#scrbtn').onclick = () => window.open('screen.html?room=' + room.id, 'kvizlis_screen');
  $('#copylink').onclick = async () => { try { await navigator.clipboard.writeText(url); toast(t('copied')); } catch {} };
  $('#closeroom').onclick = async () => {
    if (!await ask(t('closeRoomQ'), t('closeRoom'))) return;
    await rpc('h_close_room', { p_room: room.id }); localStorage.removeItem('kv_room'); room = null; location.hash = '';
  };
  const check = () => {
    const s = sets.find(x => x.id === $('#setsel').value); const issues = s ? validateSet(s) : [];
    $('#setcheck').innerHTML = issues.length ? `<div class="issues"><b>${esc(t('fixThese'))}</b><ul>${issues.map(i => `<li>${esc(i.msg)}</li>`).join('')}</ul>
      <a href="#edit/${s.id}">${esc(t('edit'))} ›</a></div>` : `<div class="issues okk">✓ ${esc(t('valid'))}</div>`;
    return issues.length === 0;
  };
  $('#setsel').onchange = check; check();
  $('#startbtn').onclick = async () => {
    if (!check()) return;
    $('#startbtn').disabled = true;
    const st = sets.find(x => x.id === $('#setsel').value);
    try {
      const before = JSON.stringify(st.questions);
      await translateSet(st, false);
      if (JSON.stringify(st.questions) !== before) await sb.from('quiz_sets').update({ questions: st.questions }).eq('id', st.id);
    } catch {}
    try { await rpc('h_start_game', { p_room: room.id, p_set: $('#setsel').value }); }
    catch (e) { toast(t('err') + (e.message === 'no_players' ? t('needPlayer') : e.message)); }
    $('#startbtn').disabled = false; pollRoom();
  };
  drawRoom.pk = drawRoom.gk = null;
  pollRoom();
}

let hs = null, hdead = null, havs = {}, havKey = '';
async function pollRoom() {
  clearTimeout(pollT);
  if (!location.hash.startsWith('#room') || !room) return;
  try { hs = await rpc('h_state', { p_room: room.id });
    const ak = hs.players.map(p => p.id + ':' + p.av).join();
    if (ak !== havKey) { try { havs = await rpc('h_avatars', { p_room: room.id }) || {}; havKey = ak; drawRoom.pk = null; } catch {} }
    hdead = hs.game?.remaining_ms != null ? performance.now() + hs.game.remaining_ms : null; drawRoom(); } catch {}
  pollT = setTimeout(pollRoom, 1000);
}

function drawRoom() {
  if (!hs || !$('#plist')) return;
  const active = hs.players.filter(p => !p.kicked);
  $('#pcount').textContent = `${t('joined')}: ${active.length}`;
  $('#lockbtn').textContent = hs.room.locked ? '🔒 ' + t('unlockJoin') : t('lockJoin');
  $('#lockbtn').onclick = async () => { await rpc('h_lock', { p_room: room.id, p_locked: !hs.room.locked }); pollRoom(); };
  const pk = JSON.stringify([hs.players, lang]);
  if (pk !== drawRoom.pk) { drawRoom.pk = pk;
  $('#plist').innerHTML = active.map(p => `<div class="pl"><span class="dot ${p.online ? 'on' : ''}" title="${esc(p.online ? t('online') : t('offline'))}"></span>
    ${avatar(havs[p.id], p.nick)}<span class="grow">${esc(p.nick)}</span><button class="small light" data-kick="${p.id}">${esc(t('kick'))}</button></div>`).join('') || `<p class="muted">${esc(t('waitingPlayers'))}</p>`;
  $('#plist').querySelectorAll('[data-kick]').forEach(b => b.onclick = async () => {
    const p = active.find(x => x.id === b.dataset.kick);
    if (!await ask(t('kick') + ': ' + p.nick + '?', t('kick'))) return;
    await rpc('h_kick', { p_player: p.id }); pollRoom();
  });
  const kicked = hs.players.filter(p => p.kicked);
  if (kicked.length) {
    $('#plist').insertAdjacentHTML('beforeend', `<div class="muted" style="margin-top:10px">${esc(t('kickedList'))}</div>` +
      kicked.map(p => `<div class="pl" style="opacity:.7"><span class="dot"></span><span class="grow"><s>${esc(p.nick)}</s></span>
        <button class="small light" data-unkick="${p.id}">${esc(t('unkick'))}</button></div>`).join(''));
    $('#plist').querySelectorAll('[data-unkick]').forEach(b => b.onclick = async () => { await rpc('h_unkick', { p_player: b.dataset.unkick }); pollRoom(); });
  }
  }
  const g = hs.game, box = $('#gamebox');
  const running = g && g.phase !== 'end';
  $('#startbox').classList.toggle('hidden', !!running);
  $('#startbtn').disabled = active.length === 0;
  $('#startbtn').title = active.length ? '' : t('needPlayer');
  if (!g) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const a = nextAction(g);
  const gk = JSON.stringify([g.id, g.phase, g.q_index, a?.label]);
  if ($('#ansct')) $('#ansct').textContent = t('answered', { a: g.answered, b: hs.active });
  if (gk === drawRoom.gk && $('#ansct')) return;
  drawRoom.gk = gk;
  const phaseName = { question: t('question'), results: t('results'), leaderboard: t('leaderboard'), end: t('final') }[g.phase];
  box.innerHTML = `<div class="row" style="justify-content:space-between"><b>${esc(g.title)}</b><span class="muted">${esc(t('question'))} ${g.q_index + 1}/${g.q_count} · ${esc(phaseName)}</span></div>
    <div class="big" style="margin:8px 0">${esc(g.question.text)}</div>
    <div class="row"><b style="font-size:20px" id="ansct">${esc(t('answered', { a: g.answered, b: hs.active }))}</b><span id="hleft" class="muted"></span></div>
    <div class="row" style="margin-top:12px">
      ${a ? `<button class="accent" id="nextact" style="font-size:18px">${esc(a.label)}</button>` : ''}
      ${running ? `<button class="light" id="endgame">${esc(t('endGame'))}</button>` : `<button class="light" id="tolobby">${esc(t('newGame'))}</button>
        <a href="#report/${g.id}"><button class="light">${esc(t('reports'))}</button></a>`}</div>`;
  if (a) $('#nextact').onclick = async () => { $('#nextact').disabled = true; await doAction(g, a.fn).catch(e => toast(t('err') + e.message)); pollRoom(); };
  if ($('#endgame')) $('#endgame').onclick = async () => { if (await ask(t('endGame') + '?', t('endGame'))) { await rpc('h_end_game', { p_game: g.id }); pollRoom(); } };
  if ($('#tolobby')) $('#tolobby').onclick = async () => { await rpc('h_to_lobby', { p_room: room.id }); pollRoom(); };
}

setInterval(() => {
  if (!hs?.game || !location.hash.startsWith('#room')) return;
  const l = hdead == null ? null : Math.max(0, hdead - performance.now());
  const el = $('#hleft'); if (el) el.textContent = hs.game.phase === 'question' ? (l == null ? t('noTimer') : '· ' + Math.ceil(l / 1000) + ' ' + t('s')) : '';
  autoClose(hs, l);
}, 250);

// ============ pārskats ============
async function report(id) {
  $('#savestate').textContent = '';
  const { data: g } = await sb.from('games').select('*').eq('id', id).single();
  const { data: ans } = await sb.from('answers').select('*').eq('game', id).order('id');
  const { data: pls } = await sb.from('players').select('id,nickname,kicked,joined_at').eq('room', g.room).order('joined_at');
  const qs = g.snapshot.questions;
  const answeredBy = new Set(ans.map(a => a.player));
  const end = g.ended_at ? new Date(g.ended_at) : new Date();
  const people = pls.filter(p => answeredBy.has(p.id) || (!p.kicked && new Date(p.joined_at) <= end));
  const A = {}; ans.forEach(a => { (A[a.player] ||= {})[a.q_index] = a; });
  const ansText = (q, a) => !a ? t('noResp') : (a.text_answer ?? a.choices.map(c => q.options[c]?.text).join('; '));
  const correctIdx = q => (q.options || []).map((o, i) => o.correct ? i : -1).filter(i => i >= 0);
  const total = p => qs.reduce((s, _, i) => s + (A[p.id]?.[i]?.points || 0), 0);
  let tab = 'q';

  function draw() {
    app.innerHTML = `<div class="row" style="justify-content:space-between"><a href="#"><button class="light small">${esc(t('back'))}</button></a>
        <div class="row"><button class="light" id="csv">⬇ ${esc(t('csv'))}</button><button class="small danger" id="delg">${esc(t('delGame'))}</button></div></div>
      <h2>${esc(g.title)}</h2><p class="muted">${esc(fmtDate(g.created_at))} · ${esc(t(g.kind))} · ${people.length} ${esc(t('players'))}</p>
      <div class="tabs"><button data-tab="q" class="${tab === 'q' ? 'on' : ''}">${esc(t('byQuestion'))}</button><button data-tab="p" class="${tab === 'p' ? 'on' : ''}">${esc(t('byPlayer'))}</button></div>
      <div id="rep"></div>`;
    app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
    $('#csv').onclick = csv;
    $('#delg').onclick = async () => { if (await ask(t('delGameQ'), t('del'))) { await sb.from('games').delete().eq('id', g.id); location.hash = ''; } };
    tab === 'q' ? byQ() : byP();
  }

  function byQ() {
    $('#rep').innerHTML = qs.map((q, i) => {
      const qa = ans.filter(a => a.q_index === i);
      const n = qa.length, none = people.length - n;
      let body;
      if (q.type === 'open') body = `<ul>${qa.map(a => `<li>${esc(a.text_answer)} <span class="muted">— ${esc(pls.find(p => p.id === a.player)?.nickname)}</span></li>`).join('')}</ul>`;
      else body = `<table><tbody>${q.options.map((o, k) => {
        const c = qa.filter(a => a.choices.includes(k)).length; const pct = n ? Math.round(c / n * 100) : 0;
        return `<tr><td style="width:45%">${shape(k).replace('fill="#fff"', `fill="var(--c${k})"`)} ${esc(o.text)} ${g.kind === 'quiz' && o.correct ? `<span class="tag ok">✓ ${esc(t('correctMark'))}</span>` : ''}</td>
          <td style="width:90px">${c} (${pct}%)</td><td><div class="hbar"><i class="c${k}" style="width:${pct}%"></i></div></td></tr>`; }).join('')}</tbody></table>
        ${q.multi ? `<p class="muted" style="font-size:14px">${esc(t('multiNote'))}</p>` : ''}`;
      return `<div class="panel" style="margin-bottom:12px"><b>${i + 1}. ${esc(q.text)}</b>
        <p class="muted" style="margin:4px 0 8px">${n} / ${people.length} · ${esc(t('noAnswerCount'))}: ${none}</p>${body}</div>`;
    }).join('');
  }

  function byP() {
    const sorted = [...people].sort((a, b) => g.kind === 'quiz' ? total(b) - total(a) : a.nickname.localeCompare(b.nickname));
    $('#rep').innerHTML = `<div class="scroll"><table><thead><tr><th>${esc(t('nickname'))}</th>${g.kind === 'quiz' ? `<th>${esc(t('total'))}</th>` : ''}
      ${qs.map((q, i) => `<th title="${esc(q.text)}">${i + 1}. ${esc(q.text.slice(0, 40))}</th>`).join('')}</tr></thead><tbody>
      ${sorted.map(p => `<tr><td class="nick"><button data-p="${p.id}">${esc(p.nickname)}</button></td>${g.kind === 'quiz' ? `<td><b>${total(p)}</b></td>` : ''}
        ${qs.map((q, i) => { const a = A[p.id]?.[i]; return `<td>${esc(ansText(q, a))}${g.kind === 'quiz' && a ? ` <span class="tag ${a.correct ? 'ok' : 'bad'}">${a.correct ? '✓' : '✕'}</span>` : ''}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div>`;
    app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => detail(people.find(p => p.id === b.dataset.p)));
  }

  function detail(p) {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="box"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(p.nickname)}</h2><button class="light small" id="x">${esc(t('close'))}</button></div>
      ${g.kind === 'quiz' ? `<p><b>${esc(t('total'))}: ${total(p)}</b></p>` : ''}
      ${qs.map((q, i) => { const a = A[p.id]?.[i];
        return `<div class="sumq"><b>${i + 1}. ${esc(q.text)}</b><div>${esc(t('answer'))}: ${esc(ansText(q, a))}</div>
          ${a ? `<div class="muted">${esc(t('time'))}: ${(a.ms / 1000).toFixed(1)} ${esc(t('s'))}</div>` : ''}
          ${g.kind === 'quiz' ? `<div>${a ? `<span class="tag ${a.correct ? 'ok' : 'bad'}">${a.correct ? '✓ ' + esc(t('correct')) : '✕ ' + esc(t('wrong'))}</span> · ${a.points} ${esc(t('pts'))}` : ''}
            ${!a?.correct ? `<span class="muted"> ${esc(t('rightWas'))}: ${esc(correctIdx(q).map(k => q.options[k].text).join('; '))}</span>` : ''}</div>` : ''}</div>`; }).join('')}</div>`;
    m.onclick = e => { if (e.target === m || e.target.id === 'x') m.remove(); };
    document.body.append(m);
  }

  function csv() {
    // Teksts, kas sākas ar = + - @, tiek pasargāts no izpildes kā formula
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const head = [t('title'), t('date'), t('nickname'), 'Nr.', t('question'), t('answer'), t('csvCorrect'), t('score'), t('time') + ' (' + t('s') + ')'];
    const rows = [head];
    for (const p of people) qs.forEach((q, i) => {
      const a = A[p.id]?.[i];
      rows.push([g.title, fmtDate(g.created_at), p.nickname, i + 1, q.text, ansText(q, a),
        g.kind === 'quiz' ? (a ? (a.correct ? t('yes') : t('no')) : t('no')) : '', g.kind === 'quiz' ? (a?.points ?? 0) : '',
        a ? (a.ms / 1000).toFixed(1).replace('.', ',') : '']);
    });
    const text = '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = (g.title.replace(/[^\p{L}\p{N}]+/gu, '_') || 'parskats') + '.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  draw();
}

boot();
