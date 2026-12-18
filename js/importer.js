// Jautājumu saraksta atpazīšana no brīva teksta (vai JSON), ko sagatavojis cilvēks vai AI.
// Piemērs:
//   Vai ENERGUM suns ir zils?
//   1. nē nav
//   2. rīža
//   3. sarkanīgs
//   4. laikam nē
//   Pareizā atbilde: 2
// Ievads pirms jautājuma (rāda 10 s pirms tā): "Ievads: TAGAD BŪS 5 JAUTĀJUMI PAR KRISTAPU"
// Atbalsta arī: a) b) c), "- variants", "* pareizais variants", "variants (pareizi)", "variants ✓",
// vairākas pareizās ("Pareizās: 1, 3"), "Laiks: 30", jautājumu numurus "1." / "Q1:" / "Jautājums 1:".

const OPT = /^\s*(?:(\d{1,2}|[a-fA-F]|[а-еА-Е])\s*[.)\]:,]|\d\s+(?=\D)|[-–•*✓✔]|\(\s*(?:\d{1,2}|[a-fA-F])\s*\))\s*(.+?)\s*$/;
const CORRECT = /^\s*(?:(?:pa\S*i[zž]\S*|par\S*z\S*|corr?ect\S*|right|правильн\S*|верн\S*)(?:\s*(?:atbild\S*|answer\S*|ответ\S*|variant\S*|вариант\S*))?|atbild\S*|answer\S*|ответ\S*)\s*[:=–-]\s*(.+)$|^\s*(?:pa\S*i[zž]\S*|par\S*z\S*)\s+(?:atbild\S*|variant\S*)\s+(.+)$/i;
const TIME = /^\s*(?:laiks|time|время|taimeris)\s*[:=–-]?\s*(\d{1,3})\s*(?:s|sek\S*|sec\S*|сек\S*)?\s*$/i;
const QPREFIX = /^\s*(?:(?:jautājums|jautajums|question|вопрос|q)\s*\d*\s*[:.)-]?|\d{1,3}\s*[.)]\s*)\s*/i;
const INLINE_OK = /\s*(?:\((?:pareiz\S*|correct|верн\S*|правильн\S*)\)|\[(?:x|✓|✔)\]|✓|✔|✅|\*)\s*$/i;
const INTRO = /^\s*(?:📣\s*)?(?:ievads|ievada teksts|intro|sadaļa|sadala|tēma|tema|paziņojums|pazinojums|вступление|раздел|тема)\s*[:=–-]\s*(.+?)\s*$|^\s*📣\s*(.+?)\s*$/i;
const letterIdx = c => { const l = c.toLowerCase(); const lat = 'abcdef'.indexOf(l); return lat >= 0 ? lat : 'абвгде'.indexOf(l); };

function fromJson(text) {
  let data; try { data = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(data)) data = data?.questions;
  if (!Array.isArray(data)) return null;
  return data.map(x => {
    const opts = (x.options || x.answers || x.atbildes || x.variants || []).map(o => typeof o === 'string' ? { text: o } : { text: o.text ?? o.answer ?? '', correct: !!o.correct });
    let cor = x.correct ?? x.pareiza ?? x.correctIndex ?? x.answer;
    if (cor != null) for (const c of [].concat(cor)) {
      let i = typeof c === 'number' ? c - (x.zeroBased ? 0 : 1) : /^\d+$/.test(String(c)) ? +c - 1 : opts.findIndex(o => o.text.toLowerCase() === String(c).toLowerCase());
      if (typeof c === 'string' && /^[a-f]$/i.test(c)) i = letterIdx(c);
      if (opts[i]) opts[i].correct = true;
    }
    return { text: String(x.question ?? x.text ?? x.jautajums ?? ''), options: opts, time: x.time, intro: x.intro ?? x.ievads };
  });
}

export function parseQuestions(text) {
  text = String(text || '').replace(/\r/g, '').replace(/\u00a0/g, ' ');
  const warnings = [];
  let raw = fromJson(text.trim());
  if (!raw) {
    raw = [];
    let cur = null, pending = null;
    const push = () => { if (cur && (cur.text || cur.options.length)) raw.push(cur); cur = null; };
    for (let line of text.split('\n')) {
      line = line.replace(/^\s*[#>]+\s*/, '').replace(/\*\*/g, '').trim();
      if (!line) continue;
      const im = line.match(INTRO);
      if (im) { push(); pending = (im[1] || im[2]).trim(); continue; }
      const tm = line.match(TIME);
      if (tm && cur) { cur.time = +tm[1]; continue; }
      const cm = line.match(CORRECT);
      if (cm && cur && cur.options.length) { cur.correctRaw = cm[1] || cm[2]; continue; }
      const om = line.match(OPT);
      const looksQuestion = /[?？]\s*$/.test(line) && (!cur || cur.options.length >= 2 || !cur.text);
      if (om && cur && cur.text && !looksQuestion) {
        let t = om[2], ok = /^[*✓✔]/.test(line) && !/^\*\s*\*/.test(line);
        if (INLINE_OK.test(t)) { ok = true; t = t.replace(INLINE_OK, '').trim(); }
        cur.options.push({ text: t, correct: ok });
        continue;
      }
      // jauns jautājums vai jautājuma turpinājums
      if (!cur || cur.options.length) { push(); cur = { text: line.replace(QPREFIX, '').trim() || line, options: [], intro: pending }; pending = null; }
      else cur.text += ' ' + line;
    }
    push();
  }
  const questions = [];
  raw.forEach((r, n) => {
    const opts = (r.options || []).filter(o => String(o.text).trim()).slice(0, 6);
    if (r.correctRaw) {
      const v = r.correctRaw.trim();
      const parts = v.split(/\s*(?:,|;|\bun\b|\band\b|\bи\b|&)\s*/i).filter(Boolean);
      for (const p of parts) {
        let i = -1;
        const m = p.match(/^(\d{1,2})\b|^([a-fA-Fа-еА-Е])(?:\s*[.)]|$)/);
        if (m) i = m[1] ? +m[1] - 1 : letterIdx(m[2]);
        if (i < 0 || !opts[i]) i = opts.findIndex(o => o.text.toLowerCase() === p.toLowerCase().replace(/^\d+\s*[.)]\s*/, ''));
        if (opts[i]) opts[i].correct = true;
        else warnings.push({ q: n, key: 'impNoMatch', v: p });
      }
    }
    if ((r.options || []).length > 6) warnings.push({ q: n, key: 'impTooMany' });
    if (opts.length < 2) warnings.push({ q: n, key: 'impFewOpts' });
    if (!opts.some(o => o.correct)) warnings.push({ q: n, key: 'impNoCorrect' });
    const multi = opts.filter(o => o.correct).length > 1;
    const time = r.time >= 5 && r.time <= 120 ? Math.round(r.time) : 20;
    questions.push({ type: 'choice', text: String(r.text || '').trim(), options: opts.map(o => ({ text: String(o.text).trim(), correct: !!o.correct })),
      multi, timer: true, time, speed: true, image: null, ...(String(r.intro || '').trim() ? { intro: String(r.intro).trim().slice(0, 200), intro_s: 10 } : {}) });
  });
  return { questions, warnings };
}
