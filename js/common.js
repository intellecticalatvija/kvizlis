import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=10';
import { t, toggleLang } from './i18n.js?v=10';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kv_auth' }
});

export const $ = s => document.querySelector(s);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Formas atbilžu variantiem (trijstūris, rombs, aplis, kvadrāts, zvaigzne, sešstūris)
const SHAPES = [
  '<polygon points="12,3 22,21 2,21"/>',
  '<polygon points="12,2 22,12 12,22 2,12"/>',
  '<circle cx="12" cy="12" r="10"/>',
  '<rect x="3" y="3" width="18" height="18" rx="2"/>',
  '<polygon points="12,2 15,9 22,9.5 16.5,14 18.5,21.5 12,17.5 5.5,21.5 7.5,14 2,9.5 9,9"/>',
  '<polygon points="7,3 17,3 22,12 17,21 7,21 2,12"/>'
];
export const shape = i => `<svg class="shape" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">${SHAPES[i % 6]}</svg>`;

export async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args || {});
  if (error) throw error;
  return data;
}

export function joinUrl(pin) {
  const base = location.href.replace(/[^/]*([?#].*)?$/, '');
  return base + '?pin=' + pin;
}

export function qrSvg(text) {
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
}

export function toast(msg, ms = 2200) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
  document.body.append(d); setTimeout(() => d.remove(), ms);
}

// Apstiprinājuma logs (pārlūka confirm() netiek izmantots)
export function ask(text, okLabel = t('confirm'), danger = true) {
  return new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="box"><p class="big" style="margin-top:0"></p><div class="row" style="justify-content:flex-end">
      <button class="light" data-a="0">${esc(t('cancel'))}</button><button class="${danger ? 'danger' : ''}" data-a="1">${esc(okLabel)}</button></div></div>`;
    m.querySelector('p').textContent = text;
    m.addEventListener('click', e => { const a = e.target.dataset?.a; if (a != null || e.target === m) { m.remove(); res(a === '1'); } });
    document.body.append(m); m.querySelector('[data-a="1"]').focus();
  });
}

export function langButton(el) {
  el.textContent = t('lang');
  el.onclick = () => toggleLang();
  addEventListener('langchange', () => { el.textContent = t('lang'); });
}

// Atkārtota izpilde ar pauzi (tīkla pārrāvumiem)
export async function retry(fn, tries = 4) {
  let e;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (x) { e = x; if (x?.code && x.code !== 'PGRST000' && !/fetch|network/i.test(x.message)) throw x; await new Promise(r => setTimeout(r, 600 * (i + 1))); }
  }
  throw e;
}

export function fmtDate(s) {
  return new Date(s).toLocaleString(document.documentElement.lang === 'ru' ? 'ru-RU' : 'lv-LV', { dateStyle: 'medium', timeStyle: 'short' });
}

// Komplekta pārbaude pirms spēles: atgriež precīzu kļūdu sarakstu
export function validateSet(set) {
  const out = []; const qs = set.questions || [];
  if (!qs.length) out.push({ q: -1, msg: t('vNoQ') });
  qs.forEach((q, i) => {
    const n = i + 1;
    if (!String(q.text || '').trim()) out.push({ q: i, msg: t('vText', { n }) });
    if (q.timer !== false && (q.time < 5 || q.time > 120)) out.push({ q: i, msg: t('vTime', { n }) });
    if (q.type === 'open') { if (set.kind === 'quiz') out.push({ q: i, msg: t('vOpenQuiz', { n }) }); return; }
    const opts = q.options || [];
    opts.forEach((o, k) => { if (!String(o.text || '').trim()) out.push({ q: i, msg: t('vEmptyOpt', { n, k: k + 1 }) }); });
    const filled = opts.filter(o => String(o.text || '').trim()).length;
    if (filled < 2 || opts.length > 6) out.push({ q: i, msg: t('vOpts', { n, c: filled }) });
    if (set.kind === 'quiz') {
      const c = opts.filter(o => o.correct).length;
      if (!c) out.push({ q: i, msg: t('vCorrect', { n }) });
      else if (c > 1 && !q.multi) out.push({ q: i, msg: t('vOneCorrect', { n }) });
    }
  });
  return out;
}

// Selfijs: izgriež kvadrātu no centra, samazina līdz 160 px un saglabā kā JPEG
export function makeSelfie(file) {
  return new Promise((res, rej) => {
    const im = new Image(); const url = URL.createObjectURL(file);
    im.onload = () => {
      const S = 160, side = Math.min(im.width, im.height);
      const c = document.createElement('canvas'); c.width = c.height = S;
      c.getContext('2d').drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.75));
    };
    im.onerror = rej; im.src = url;
  });
}
const AVC = ['#e2403a', '#1f6fe0', '#e9a400', '#1fa35b', '#0aa5b8', '#d4448f', '#7a5cff', '#ff7a2f'];
// Apaļa bilde pie vārda; ja selfija nav, pirmais burts krāsainā aplī
export function avatar(src, nick, cls = '') {
  if (src && /^data:image\/(jpeg|png|webp);base64,/.test(src)) return `<img class="av ${cls}" src="${src}" alt="">`;
  const n = String(nick || '?'); let h = 0; for (const ch of n) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `<span class="av ${cls}" style="background:${AVC[h % AVC.length]}">${esc([...n.trim()][0] || '?').toUpperCase()}</span>`;
}
