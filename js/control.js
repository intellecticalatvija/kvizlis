import { rpc } from './common.js?v=10';
import { t } from './i18n.js?v=10';

// Kāda ir nākamā darbība un tās nosaukums konkrētajā spēles posmā
export function nextAction(g) {
  if (!g) return null;
  const last = g.q_index + 1 >= g.q_count;
  if (g.phase === 'question' && g.intro?.start_ms > 0) return { label: t('skipIntro'), fn: 'h_skip_intro' };
  if (g.phase === 'question') return { label: t('stopAnswers'), fn: 'h_close_question' };
  if (g.phase === 'results') {
    if (g.kind === 'quiz') return { label: t('showLeaders'), fn: 'h_leaderboard' };   // vecām spēlēm
    return { label: last ? t('finish') : t('next'), fn: 'h_next' };
  }
  if (g.phase === 'leaderboard') return { label: last ? t('finish') : t('next'), fn: 'h_next' };
  return null;
}

let busy = false;
export async function doAction(g, fn) {
  if (busy) return; busy = true;
  try { await rpc(fn, { p_game: g.id }); } finally { busy = false; }
}

// Automātiski aizver jautājumu, kad laiks beidzies vai visi atbildējuši
let closing = null;
export function autoClose(s, localLeftMs) {
  const g = s.game;
  if (!g || g.phase !== 'question' || closing === g.id + g.q_index) return;
  const allIn = s.active > 0 && g.answered >= s.active;
  const timeUp = g.remaining_ms != null && localLeftMs <= 0;
  if (allIn || timeUp) {
    closing = g.id + g.q_index;
    rpc('h_close_question', { p_game: g.id }).catch(() => { closing = null; });
  }
}
