// Valodas: latviešu (noklusējums) un krievu
const DICT = {
  lv: {
    app: 'Kvizlis', lang: 'RU', langName: 'Latviešu',
    // dalībnieks
    joinTitle: 'Pievienojies spēlei', pin: 'Spēles PIN', nick: 'Tavs vārds vai segvārds', join: 'Pievienoties',
    privacy: 'Vadītājs redzēs tavu segvārdu un tavas atbildes.',
    bad_pin: 'Šāda spēle nav atrasta. Pārbaudi PIN.', locked: 'Pievienošanās šai spēlei ir slēgta.',
    nick_empty: 'Ieraksti savu vārdu.', nick_taken: 'Šis vārds jau aizņemts. Varbūt “{s}”?', useIt: 'Ņemt šo',
    net: 'Nav savienojuma. Mēģinu vēlreiz…',
    youAreIn: 'Tu esi iekšā!', waitStart: 'Skaties uz lielo ekrānu. Spēle drīz sāksies.',
    submit: 'Iesniegt atbildi', chooseMany: 'Var izvēlēties vairākus', received: 'Atbilde saņemta',
    waitOthers: 'Gaidām pārējos…', typeAnswer: 'Raksti savu atbildi…', timeUp: 'Laiks beidzies',
    noAnswer: 'Tu neatbildēji', correct: 'Pareizi!', wrong: 'Nepareizi', points: 'punkti', pts: 'p.',
    place: 'vieta', yourPlace: 'Tava vieta', of: 'no', score: 'Punkti', thanks: 'Paldies par atbildēm!',
    yourAnswers: 'Tavas atbildes', rightWas: 'Pareizi', gameOver: 'Spēle beigusies',
    kicked: 'Vadītājs tevi izslēdza no spēles.', closed: 'Spēle ir beigusies. Paldies!', leave: 'Iziet',
    question: 'Jautājums', nextSoon: 'Gaidi nākamo jautājumu', answersShownEnd: 'Pareizās atbildes redzēsi spēles beigās.',
    // vadītājs
    lookScreen: 'Līderi ir redzami lielajā ekrānā.', translate: '🌐 Tulkot visu uz krievu valodu', translating: 'Tulkoju…', translated: 'Iztulkots. Vari pārbaudīt un labot krievu tekstus.', trErr: 'Automātiskā tulkošana neizdevās. Ieraksti krievu tekstu pats vai mēģini vēlāk.',
    ruText: 'Krieviski', ruHint: 'Krieviski runājošie dalībnieki redz šo tekstu. Ja tukšs, tulkojums tiek izveidots automātiski, sākot spēli.',
    imageUrl: 'vai ielīmē bildes/GIF saiti (https://…)', funImg: 'Bilde vai GIF zem jautājuma', fastest: 'Ātrums', merry: 'Priecīgus Ziemassvētkus!',
    login: 'Pieteikties', signup: 'Izveidot vadītāja kontu', email: 'E-pasts', password: 'Parole (vismaz 8 zīmes)',
    logout: 'Iziet', haveAccount: 'Man jau ir konts', noAccount: 'Pirmo reizi? Izveido kontu',
    hostPanel: 'Vadītāja panelis', mySets: 'Mani jautājumu komplekti', newSet: '+ Jauns komplekts',
    edit: 'Rediģēt', duplicate: 'Dublēt', del: 'Dzēst', cancel: 'Atcelt', confirm: 'Apstiprināt',
    delSet: 'Dzēst komplektu “{s}”? To nevarēs atjaunot.', questions: 'jautājumi',
    quiz: 'Viktorīna', survey: 'Aptauja', reports: 'Spēļu pārskati', noGames: 'Vēl nav aizvadītu spēļu.',
    players: 'dalībnieki', openRoom: 'Atvērt spēles istabu', room: 'Spēles istaba', backToRoom: 'Atpakaļ uz istabu',
    saving: 'Saglabā…', saved: 'Saglabāts', saveErr: 'Neizdevās saglabāt, mēģinu vēlreiz',
    title: 'Nosaukums', mode: 'Režīms', addQ: '+ Jautājums', copyQ: 'Kopēt', delQ: 'Dzēst', up: 'Uz augšu', down: 'Uz leju',
    qText: 'Jautājuma teksts', option: 'Variants', addOpt: '+ Variants', markCorrect: 'Pareizs',
    settings: 'Iestatījumi', qType: 'Jautājuma veids', tChoice: 'Izvēles jautājums', tOpen: 'Atvērts jautājums',
    multi: 'Drīkst izvēlēties vairākus', timer: 'Taimeris', seconds: 'sekundes', speed: 'Punkti par ātrumu (1000 uzreiz, laika beigās 0)',
    reveal: 'Kad rādīt pareizās atbildes', revealEach: 'Pēc katra jautājuma', revealEnd: 'Tikai spēles beigās',
    image: 'Attēls', addImage: 'Pievienot attēlu', removeImage: 'Noņemt', preview: 'Priekšskatīt tālrunī',
    back: '‹ Atpakaļ', close: 'Aizvērt', valid: 'Komplekts ir gatavs spēlei', fixThese: 'Pirms spēles jāizlabo:',
    vNoQ: 'Komplektā nav neviena jautājuma.', vText: '{n}. jautājums: nav ievadīts jautājuma teksts.',
    vOpts: '{n}. jautājums: vajag 2–6 aizpildītus atbilžu variantus (tagad {c}).', vEmptyOpt: '{n}. jautājums: {k}. variants ir tukšs.',
    vCorrect: '{n}. jautājums: atzīmē vismaz vienu pareizo variantu.', vOneCorrect: '{n}. jautājums: atzīmēti vairāki pareizie, bet ieslēgts “viens variants”. Ieslēdz “Drīkst izvēlēties vairākus” vai atstāj vienu pareizo.',
    vOpenQuiz: '{n}. jautājums: atvērtie jautājumi ir tikai aptaujā.', vTime: '{n}. jautājums: laikam jābūt 5–120 sekundēm.',
    pinLabel: 'PIN', joinAt: 'Pievienojies:', waitingPlayers: 'Gaidām dalībniekus…', joined: 'Pievienojušies',
    lockJoin: 'Slēgt pievienošanos', unlockJoin: 'Atvērt pievienošanos', kick: 'Izslēgt', csvCorrect: 'Pareizi', unkick: 'Atgriezt spēlē', kickedList: 'Izslēgtie (var atgriezt):', chooseSet: 'Izvēlies komplektu',
    start: 'Sākt spēli', openScreen: 'Atvērt projektora skatu', copyLink: 'Kopēt saiti', copied: 'Nokopēts',
    stopAnswers: 'Pārtraukt atbilžu pieņemšanu', showResults: 'Rādīt atbilžu sadalījumu', showLeaders: 'Rādīt līderus',
    next: 'Nākamais jautājums', finish: 'Rādīt rezultātus', endGame: 'Beigt spēli', newGame: 'Nākamā spēle šajā istabā',
    closeRoom: 'Aizvērt istabu', closeRoomQ: 'Aizvērt istabu? Dalībniekiem būs jāpievienojas no jauna.',
    answered: 'Atbildējuši {a} no {b}', leaderboard: 'Līderi', results: 'Rezultāti', final: 'Kopvērtējums',
    noTimer: 'Bez taimera', surveyDone: 'Aptauja pabeigta', needPlayer: 'Gaidām vismaz vienu dalībnieku',
    byQuestion: 'Pēc jautājumiem', byPlayer: 'Pēc dalībniekiem', csv: 'Lejupielādēt CSV (Excel)',
    noResp: 'Nav atbildes', noAnswerCount: 'Neatbildēja', multiNote: 'Vienā jautājumā varēja izvēlēties vairākus variantus, tāpēc procentu summa var pārsniegt 100 %.',
    time: 'Laiks', answer: 'Atbilde', nickname: 'Segvārds', total: 'Kopā', date: 'Datums', delGame: 'Dzēst pārskatu',
    delGameQ: 'Dzēst šīs spēles pārskatu un visas atbildes?', s: 's', ofAnswered: 'no atbildējušajiem',
    online: 'tiešsaistē', offline: 'nav tiešsaistē', projectorHint: 'Šis ir projektora skats. Vadības pogas ir vadītāja logā.',
    nextStep: 'Tālāk', openAnswers: 'Atbildes', mustLogin: 'Atver šo lapu tajā pašā pārlūkā, kur esi pieteicies vadītāja panelī.',
    defaultSet1: 'Viktorīna 1', defaultSet2: 'Viktorīna 2', newSetName: 'Jauns komplekts', copyOf: '(kopija)',
    roomOpen: 'Istaba ir atvērta', yes: 'Jā', no: 'Nē', correctMark: 'pareizs', err: 'Kļūda: ', checkEmail: 'Konts izveidots. Ja Supabase prasa e-pasta apstiprinājumu, apstiprini to un piesakies.',
  },
  ru: {
    app: 'Kvizlis', lang: 'LV', langName: 'Русский',
    joinTitle: 'Присоединиться к игре', pin: 'PIN игры', nick: 'Твоё имя или ник', join: 'Войти',
    privacy: 'Ведущий увидит твой ник и твои ответы.',
    bad_pin: 'Игра не найдена. Проверь PIN.', locked: 'Вход в эту игру закрыт.',
    nick_empty: 'Введи своё имя.', nick_taken: 'Это имя уже занято. Может, «{s}»?', useIt: 'Взять это',
    net: 'Нет соединения. Пробую снова…',
    youAreIn: 'Ты в игре!', waitStart: 'Смотри на большой экран. Игра скоро начнётся.',
    submit: 'Отправить ответ', chooseMany: 'Можно выбрать несколько', received: 'Ответ получен',
    waitOthers: 'Ждём остальных…', typeAnswer: 'Напиши свой ответ…', timeUp: 'Время вышло',
    noAnswer: 'Ты не ответил(а)', correct: 'Верно!', wrong: 'Неверно', points: 'очков', pts: 'оч.',
    place: 'место', yourPlace: 'Твоё место', of: 'из', score: 'Очки', thanks: 'Спасибо за ответы!',
    yourAnswers: 'Твои ответы', rightWas: 'Правильно', gameOver: 'Игра окончена',
    kicked: 'Ведущий исключил тебя из игры.', closed: 'Игра окончена. Спасибо!', leave: 'Выйти',
    question: 'Вопрос', nextSoon: 'Жди следующий вопрос', answersShownEnd: 'Правильные ответы увидишь в конце игры.',
    lookScreen: 'Лидеры показаны на большом экране.', translate: '🌐 Перевести всё на русский', translating: 'Перевожу…', translated: 'Переведено. Можно проверить и исправить русские тексты.', trErr: 'Автоперевод не удался. Введи текст сам или попробуй позже.',
    ruText: 'По-русски', ruHint: 'Русскоязычные участники видят этот текст. Если пусто, перевод создаётся автоматически при старте игры.',
    imageUrl: 'или вставь ссылку на картинку/GIF (https://…)', funImg: 'Картинка или GIF под вопросом', fastest: 'Скорость', merry: 'С Рождеством!',
    login: 'Войти', signup: 'Создать аккаунт ведущего', email: 'E-mail', password: 'Пароль (минимум 8 символов)',
    logout: 'Выйти', haveAccount: 'У меня уже есть аккаунт', noAccount: 'Впервые? Создай аккаунт',
    hostPanel: 'Панель ведущего', mySets: 'Мои наборы вопросов', newSet: '+ Новый набор',
    edit: 'Изменить', duplicate: 'Копировать', del: 'Удалить', cancel: 'Отмена', confirm: 'Подтвердить',
    delSet: 'Удалить набор «{s}»? Восстановить будет нельзя.', questions: 'вопросов',
    quiz: 'Викторина', survey: 'Опрос', reports: 'Отчёты игр', noGames: 'Игр ещё не было.',
    players: 'участников', openRoom: 'Открыть игровую комнату', room: 'Игровая комната', backToRoom: 'Назад в комнату',
    saving: 'Сохраняю…', saved: 'Сохранено', saveErr: 'Не удалось сохранить, пробую снова',
    title: 'Название', mode: 'Режим', addQ: '+ Вопрос', copyQ: 'Копия', delQ: 'Удалить', up: 'Вверх', down: 'Вниз',
    qText: 'Текст вопроса', option: 'Вариант', addOpt: '+ Вариант', markCorrect: 'Верный',
    settings: 'Настройки', qType: 'Тип вопроса', tChoice: 'Вопрос с выбором', tOpen: 'Открытый вопрос',
    multi: 'Можно выбрать несколько', timer: 'Таймер', seconds: 'секунд', speed: 'Очки за скорость (1000 сразу, 0 в конце)',
    reveal: 'Когда показывать правильные ответы', revealEach: 'После каждого вопроса', revealEnd: 'Только в конце игры',
    image: 'Изображение', addImage: 'Добавить изображение', removeImage: 'Убрать', preview: 'Просмотр на телефоне',
    back: '‹ Назад', close: 'Закрыть', valid: 'Набор готов к игре', fixThese: 'Перед игрой нужно исправить:',
    vNoQ: 'В наборе нет вопросов.', vText: 'Вопрос {n}: не введён текст вопроса.',
    vOpts: 'Вопрос {n}: нужно 2–6 заполненных вариантов (сейчас {c}).', vEmptyOpt: 'Вопрос {n}: вариант {k} пустой.',
    vCorrect: 'Вопрос {n}: отметь хотя бы один верный вариант.', vOneCorrect: 'Вопрос {n}: отмечено несколько верных, но разрешён один вариант. Включи «Можно выбрать несколько» или оставь один верный.',
    vOpenQuiz: 'Вопрос {n}: открытые вопросы только в опросе.', vTime: 'Вопрос {n}: время должно быть 5–120 секунд.',
    pinLabel: 'PIN', joinAt: 'Заходи:', waitingPlayers: 'Ждём участников…', joined: 'Присоединились',
    lockJoin: 'Закрыть вход', unlockJoin: 'Открыть вход', kick: 'Исключить', csvCorrect: 'Верно', unkick: 'Вернуть в игру', kickedList: 'Исключённые (можно вернуть):', chooseSet: 'Выбери набор',
    start: 'Начать игру', openScreen: 'Открыть экран проектора', copyLink: 'Копировать ссылку', copied: 'Скопировано',
    stopAnswers: 'Остановить приём ответов', showResults: 'Показать распределение', showLeaders: 'Показать лидеров',
    next: 'Следующий вопрос', finish: 'Показать итоги', endGame: 'Завершить игру', newGame: 'Следующая игра в этой комнате',
    closeRoom: 'Закрыть комнату', closeRoomQ: 'Закрыть комнату? Участникам придётся заходить заново.',
    answered: 'Ответили {a} из {b}', leaderboard: 'Лидеры', results: 'Результаты', final: 'Итоговый рейтинг',
    noTimer: 'Без таймера', surveyDone: 'Опрос завершён', needPlayer: 'Ждём хотя бы одного участника',
    byQuestion: 'По вопросам', byPlayer: 'По участникам', csv: 'Скачать CSV (Excel)',
    noResp: 'Нет ответа', noAnswerCount: 'Не ответили', multiNote: 'В вопросе можно было выбрать несколько вариантов, поэтому сумма процентов может превышать 100 %.',
    time: 'Время', answer: 'Ответ', nickname: 'Ник', total: 'Всего', date: 'Дата', delGame: 'Удалить отчёт',
    delGameQ: 'Удалить отчёт этой игры и все ответы?', s: 'с', ofAnswered: 'от ответивших',
    online: 'в сети', offline: 'не в сети', projectorHint: 'Это экран проектора. Кнопки управления в окне ведущего.',
    nextStep: 'Дальше', openAnswers: 'Ответы', mustLogin: 'Открой эту страницу в том же браузере, где ты вошёл в панель ведущего.',
    defaultSet1: 'Viktorīna 1', defaultSet2: 'Viktorīna 2', newSetName: 'Новый набор', copyOf: '(копия)',
    roomOpen: 'Комната открыта', yes: 'Да', no: 'Нет', correctMark: 'верный', err: 'Ошибка: ', checkEmail: 'Аккаунт создан. Если Supabase требует подтверждения e-mail, подтверди его и войди.',
  }
};
export let lang = (() => { try { return localStorage.getItem('kv_lang') === 'ru' ? 'ru' : 'lv'; } catch { return 'lv'; } })();
export function t(k, vars) {
  let s = DICT[lang][k] ?? DICT.lv[k] ?? k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll('{' + a + '}', b);
  return s;
}
export function toggleLang() {
  lang = lang === 'lv' ? 'ru' : 'lv';
  try { localStorage.setItem('kv_lang', lang); } catch {}
  document.documentElement.lang = lang;
  dispatchEvent(new Event('langchange'));
}
document.documentElement.lang = lang;
// Aizpilda elementus ar data-t atribūtu
export function applyStatic(root = document) {
  root.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
  root.querySelectorAll('[data-tp]').forEach(e => { e.placeholder = t(e.dataset.tp); });
}
