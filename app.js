import days from './words.js';
import { parseSentence, fullSentence, spoken, shuffle, choices, meaningChoices } from './logic.js';

const view = document.getElementById('view');
const toastBox = document.getElementById('toast');
const SECTIONS = {
  words: { title: '단어장', sub: '영단어와 뜻을 보고 듣고, 모르는 단어를 표시합니다.' },
  test: { title: '단어 시험', sub: '영단어를 보고 알맞은 뜻을 넷 중에서 고릅니다.' },
  fill: { title: '문장 채우기', sub: '상황에 맞는 단어를 넷 중에서 고릅니다.' },
};
const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const ICON = {
  back: svg('M15 5l-7 7 7 7'),
  next: svg('M9 5l7 7-7 7'),
  close: svg('M6 6l12 12M18 6L6 18'),
  check: svg('M5 12.5l4.5 4.5L19 7.5'),
  twice: svg('M2 12.5l4.5 4.5L15 7.5M11 16l1 1 9.5-9.5'),
  sound: svg('M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11'),
};
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// 줄바꿈 때 "~"만 윗줄에 남지 않도록 뒤 글자와 붙인다.
const meaning = (x) => esc(x.m).replace(/~/g, '~\u2060');

/* ---------- 저장 (최고 점수, 시험 설정, 복습 표시) ---------- */
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`voca30.${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`voca30.${key}`, JSON.stringify(value)); } catch { toast('이 브라우저에서는 점수를 저장할 수 없습니다.'); }
  },
};

let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  toastBox.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.classList.remove('on'), 3500);
}

/* ---------- 발음: DAY별로 묶은 녹음을 재생하고, 없으면 기기의 영어 음성을 쓴다 ---------- */
const player = new Audio();
const packs = new Map(); // 녹음 파일 주소 -> ArrayBuffer
const loading = new Map();
const synth = window.speechSynthesis;
synth?.getVoices(); // 목록을 미리 불러 두게 한다.
let turn = 0;
let clipUrl = '';

function loadPack(d) {
  if (!d.audio || packs.has(d.audio)) return Promise.resolve();
  if (!loading.has(d.audio)) {
    loading.set(d.audio, fetch(d.audio)
      .then((r) => {
        if (!r.ok) throw new Error(`음성 파일 ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buffer) => packs.set(d.audio, buffer))
      .finally(() => loading.delete(d.audio)));
  }
  return loading.get(d.audio);
}
const prepare = (d) => loadPack(d).catch((err) => console.warn('음성 미리 받기 실패', err));

function stopSound() {
  turn += 1;
  player.pause();
  synth?.cancel();
  document.querySelectorAll('.playing').forEach((b) => b.classList.remove('playing'));
}
function speakByDevice(text, done) {
  const voices = synth?.getVoices() ?? [];
  const english = voices.filter((v) => /^en[-_]/i.test(v.lang));
  const voice = english.find((v) => /^en[-_]US/i.test(v.lang) && /Samantha|Ava|Google|Aria|Jenny/i.test(v.name))
    || english.find((v) => /^en[-_]US/i.test(v.lang)) || english[0];
  if (!synth || (voices.length && !voice)) {
    done();
    toast('음성 파일을 받지 못했습니다. 인터넷에 연결한 뒤 다시 눌러 주세요.');
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  if (voice) u.voice = voice;
  u.rate = 0.9;
  u.onend = done;
  u.onerror = done;
  synth.speak(u);
}
/** kind: 'w' 단어, 's' 예문, 'e0'부터 추가 예문. 돌려주는 값은 [녹음 위치, 읽을 글] */
function clip(x, kind) {
  if (kind === 'w') return [x.a, spoken(x.w)];
  if (kind === 's') return [x.b, fullSentence(x)];
  const extra = x.e[kind.slice(1)];
  return [extra[3], extra[1].replace(/[[\]]/g, '')];
}
async function speak(d, x, kind, button) {
  stopSound();
  const mine = turn;
  const done = () => { if (mine === turn) button?.classList.remove('playing'); };
  button?.classList.add('playing');
  const [range, text] = clip(x, kind);
  if (range && !packs.has(d.audio)) {
    try { await loadPack(d); } catch (err) { console.warn('음성 받기 실패', err); }
    if (mine !== turn) return;
  }
  const pack = packs.get(d.audio);
  if (!range || !pack) {
    speakByDevice(text, done);
    return;
  }
  URL.revokeObjectURL(clipUrl);
  clipUrl = URL.createObjectURL(new Blob([pack.slice(...range)], { type: 'audio/mpeg' }));
  player.src = clipUrl;
  player.onended = done;
  try {
    await player.play();
  } catch (err) {
    done();
    if (err.name === 'AbortError') return;
    toast(err.name === 'NotAllowedError' ? '소리 버튼을 한 번 더 눌러 주세요.' : '음성을 재생하지 못했습니다.');
  }
}
const soundButton = (d, x, kind = 'w') =>
  `<button type="button" class="icon" data-say="${kind}" data-day="${d.day}" data-i="${d.words.indexOf(x)}" aria-label="${kind === 'w' ? esc(x.w) : '문장'} 발음 듣기">${ICON.sound}</button>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-say]');
  if (!b) return;
  const d = days[b.dataset.day - 1];
  speak(d, d.words[b.dataset.i], b.dataset.say, b);
});

/* ---------- 복습 표시: 0 없음, 1 몰랐던 단어, 2 다시 봐도 기억 안 나는 단어 ---------- */
const MARKS = ['표시 없음', '몰랐던 단어', '다시 봐도 기억 안 나는 단어'];
const marksOf = (d) => store.get(`marks.${d.day}`, {});
const markLabel = (x, level) => `${x.w}: ${MARKS[level]}. 누르면 ${MARKS[(level + 1) % 3]}`;
const markButton = (d, x, level) =>
  `<button type="button" class="mark" data-mark data-day="${d.day}" data-i="${d.words.indexOf(x)}" aria-label="${esc(markLabel(x, level))}"><i>${level === 2 ? ICON.twice : ICON.check}</i></button>`;
view.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mark]');
  if (!b) return;
  const d = days[b.dataset.day - 1];
  const x = d.words[b.dataset.i];
  const marks = marksOf(d);
  const level = ((marks[x.w] ?? 0) + 1) % 3;
  if (level) marks[x.w] = level;
  else delete marks[x.w];
  store.set(`marks.${d.day}`, marks);
  b.closest('li').dataset.level = level;
  b.setAttribute('aria-label', markLabel(x, level));
  b.firstElementChild.innerHTML = level === 2 ? ICON.twice : ICON.check;
  view.dispatchEvent(new Event('marked'));
});

/* ---------- DAY 목록 ---------- */
const scoreKey = (section, day) => `best.${section}.${day}`;
function showDays(section) {
  const { title, sub } = SECTIONS[section];
  const rows = days.map((d) => {
    const best = section === 'words' ? null : store.get(scoreKey(section, d.day), null);
    const marked = section === 'words' ? Object.keys(marksOf(d)).length : 0;
    const note = best !== null ? `최고 ${best}점` : marked ? `표시 ${marked} / ${d.words.length}개` : `${d.words.length}개`;
    return `<li><a href="#/${section}/${d.day}" aria-label="DAY ${d.day} ${d.title}, ${note}">
      <span class="n">${d.day}</span><span class="t">${d.title}</span><span class="s ${best !== null ? 'done' : marked ? 'marked' : ''}">${note}</span></a></li>`;
  });
  view.innerHTML = `<h1>${title}</h1><p class="sub">${sub}</p><ol class="days">${rows.join('')}</ol>`;
}
const dayHead = (section, d) => `<header class="head">
  <a class="icon" href="#/${section}" aria-label="DAY 목록">${ICON.back}</a>
  <div><h1>DAY ${d.day}. ${d.title}</h1><p class="sub">${SECTIONS[section].title}, ${d.words.length}개</p></div>
  ${d.day < days.length ? `<a class="icon" href="#/${section}/${d.day + 1}" aria-label="다음 DAY">${ICON.next}</a>` : ''}
</header>`;

/* ---------- 단어 카드: 영단어를 누르면 품사, 뜻, 예문, 파생어를 보여 준다 ---------- */
const POS = { n: '명사', v: '동사', adj: '형용사', adv: '부사', prep: '전치사', conj: '접속사', pron: '대명사', phr: '표현' };
const tag = (pos) => `<abbr class="pos" title="${POS[pos]}">${pos}</abbr>`;
/** 목록에 보일 뜻: 품사별로 한 줄씩. +로 시작하는 뜻은 카드에서만 보인다. */
const briefMeaning = (x) => `<span>${x.p
  .map(([pos, senses]) => [pos, senses.filter((m) => !m.startsWith('+'))])
  .filter(([, senses]) => senses.length)
  .map(([pos, senses]) => `<span class="sense">${tag(pos)} ${meaning({ m: senses.join(', ') })}</span>`).join('')}</span>`;

function markedSentence(x) {
  const full = fullSentence(x);
  const { parts, answers } = parseSentence(x);
  let at = 0;
  return parts.map((part, i) => {
    const word = answers[i] ?? '';
    const html = esc(part) + (word ? `<mark>${esc(full.slice(at + part.length, at + part.length + word.length))}</mark>` : '');
    at += part.length + word.length;
    return html;
  }).join('');
}

const card = document.getElementById('card');
let cardStep = null; // 이전, 다음 단어로 옮기는 함수
card.addEventListener('close', stopSound);
card.addEventListener('click', (e) => {
  const step = e.target.closest('[data-step]');
  if (step) cardStep(Number(step.dataset.step));
  else if (e.target === card || e.target.closest('[data-close]')) card.close();
});
card.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') cardStep(-1);
  if (e.key === 'ArrowRight') cardStep(1);
});
function showCard(d, x, list, at) {
  const example = (pos) => {
    const rows = x.t[0] === pos ? [[markedSentence(x), x.t[1], 's']] : [];
    x.e.forEach(([p, en, ko], i) => {
      if (p === pos) rows.push([esc(en).replace('[', '<mark>').replace(']', '</mark>'), ko, `e${i}`]);
    });
    return rows.map(([en, ko, kind]) =>
      `<div class="ex"><p class="en" lang="en">${en}</p>${soundButton(d, x, kind)}<p class="tr">${esc(ko)}</p></div>`).join('');
  };
  card.innerHTML = `<header><h2 lang="en">${esc(x.w)}</h2>${soundButton(d, x)}
      <button type="button" class="icon" data-close aria-label="닫기">${ICON.close}</button></header>
    <div class="body">${x.p.map(([pos, senses]) => `<section>
      <h3>${tag(pos)} <small>${POS[pos]}</small></h3>
      <p class="mean">${meaning({ m: senses.map((m) => m.replace(/^\+/, '')).join(', ') })}</p>${example(pos)}</section>`).join('')}
      ${x.r.length ? `<section class="rel"><h3>파생어</h3><ul>${x.r.map(([w, pos, m]) =>
        `<li><b lang="en">${esc(w)}</b>${tag(pos)}<span>${meaning({ m })}</span></li>`).join('')}</ul></section>` : ''}</div>
    <footer><button type="button" data-step="-1" ${at > 0 ? '' : 'disabled'}>이전 단어</button>
      <button type="button" data-step="1" ${at + 1 < list.length ? '' : 'disabled'}>다음 단어</button></footer>`;
  cardStep = (by) => {
    if (!list[at + by]) return;
    stopSound();
    showCard(d, list[at + by], list, at + by);
  };
  if (!card.open) card.showModal();
  card.querySelector('.body').scrollTop = 0;
}
view.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (!b) return;
  const d = days[b.dataset.day - 1];
  const shown = [...b.closest('ul').querySelectorAll('li:not([hidden]) [data-open]')];
  showCard(d, d.words[b.dataset.i], shown.map((o) => d.words[o.dataset.i]), shown.indexOf(b));
});

/* ---------- 구성 1: 단어장 ---------- */
let markedHandler = null; // 단어장 화면의 표시 개수 갱신
view.addEventListener('marked', () => markedHandler?.());
const wordRow = (d, x, level, meaningTag) => `<li data-level="${level}">${soundButton(d, x)}<button type="button" class="w" lang="en" data-open data-day="${d.day}" data-i="${d.words.indexOf(x)}" aria-haspopup="dialog">${esc(x.w)}</button>${meaningTag}${markButton(d, x, level)}</li>`;
function showWords(d) {
  prepare(d);
  const marks = marksOf(d);
  view.innerHTML = `${dayHead('words', d)}
    <div class="tools">
      <button type="button" class="sheet" aria-pressed="false">뜻 모두 가리기</button>
      <div class="filter" role="group" aria-label="표시별로 보기">${['전체', '몰랐음', '또 모름'].map((name, i) =>
        `<button type="button" data-show="${i}" aria-pressed="${i === 0}">${name} <b></b></button>`).join('')}</div>
    </div>
    <p class="sub tip">영단어를 누르면 예문과 파생어가 나오고, 뜻을 누르면 그 칸만 가려집니다. 오른쪽 칸은 한 번 누르면 몰랐던 단어, 두 번 누르면 다시 봐도 기억 안 나는 단어입니다.</p>
    <ul class="words">${d.words.map((x) => wordRow(d, x, marks[x.w] ?? 0, `<button type="button" class="m">${briefMeaning(x)}</button>`)).join('')}</ul>
    <p class="none" hidden>아직 표시한 단어가 없습니다.</p>`;
  const sheet = view.querySelector('.sheet');
  const list = view.querySelector('.words');
  const rows = [...list.children];
  const filters = [...view.querySelectorAll('[data-show]')];
  const cover = (cell, on) => {
    cell.classList.toggle('hid', on);
    if (on) cell.setAttribute('aria-label', '가린 뜻 보기');
    else cell.removeAttribute('aria-label');
  };
  sheet.onclick = () => {
    const on = sheet.getAttribute('aria-pressed') !== 'true';
    sheet.setAttribute('aria-pressed', on);
    sheet.textContent = on ? '뜻 모두 보기' : '뜻 모두 가리기';
    list.querySelectorAll('.m').forEach((cell) => cover(cell, on));
  };
  list.addEventListener('click', (e) => {
    const cell = e.target.closest('.m');
    if (cell) cover(cell, !cell.classList.contains('hid'));
  });
  const count = () => filters.forEach((f, i) => {
    f.querySelector('b').textContent = i ? rows.filter((r) => r.dataset.level === String(i)).length : rows.length;
  });
  filters.forEach((f, i) => {
    f.onclick = () => {
      filters.forEach((o) => o.setAttribute('aria-pressed', o === f));
      rows.forEach((r) => { r.hidden = i > 0 && r.dataset.level !== String(i); });
      view.querySelector('.none').hidden = rows.some((r) => !r.hidden);
    };
  });
  markedHandler = count;
  count();
}
/* ---------- 구성 2, 3: 시험 준비 ---------- */
const segment = (name, items, value) => `<div class="seg">${items.map(([v, text]) =>
  `<label><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div>`;
function showSetup(section, d) {
  prepare(d);
  const saved = store.get(`setup.${section}`, { count: '20' });
  const counts = [['10', '10개'], ['20', '20개'], ['all', `전체 ${d.words.length}개`]];
  view.innerHTML = `${dayHead(section, d)}<form class="setup">
    <fieldset><legend>문제 수</legend>${segment('count', counts, saved.count)}</fieldset>
    <button class="go">시작하기</button></form>`;
  view.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    const count = new FormData(e.target).get('count');
    store.set(`setup.${section}`, { count });
    const words = shuffle(d.words).slice(0, count === 'all' ? undefined : Number(count));
    runQuiz({ section, d, words, scored: true });
  };
}

/* ---------- 문제 풀기 ---------- */
function runQuiz(quiz) {
  const { section, d, words } = quiz;
  const wrong = [];
  let index = 0;
  document.body.classList.add('quiz');

  const frame = (body) => {
    view.innerHTML = `<header class="head"><button type="button" class="icon" data-quit aria-label="그만하기">${ICON.close}</button>
      <div><h1>DAY ${d.day}. ${d.title}</h1></div><p class="sub">${index + 1} / ${words.length}</p></header>
      <div class="bar"><i style="width:${((index + 1) / words.length) * 100}%"></i></div>${body}<div class="after"></div>`;
    view.querySelector('[data-quit]').onclick = () => {
      if (index === 0 || confirm('그만할까요? 지금까지 푼 내용은 저장되지 않습니다.')) route();
    };
    window.scrollTo(0, 0);
  };
  const showAfter = (html) => {
    const after = view.querySelector('.after');
    after.innerHTML = `${html}<button type="button" class="go">${index + 1 < words.length ? '다음 문제' : '결과 보기'}</button>`;
    const button = after.querySelector('.go');
    button.onclick = () => {
      stopSound();
      index += 1;
      if (index < words.length) ask();
      else showResult(quiz, wrong);
    };
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: 'nearest' });
    return after;
  };
  const ask = () => (section === 'fill' ? askSentence(words[index]) : askWord(words[index]));

  /** 문장 채우기 오답 설명: 정답과 고른 단어의 뜻, 품사가 다르면 그 차이, 문장 해석 */
  const explainSentence = (x, picked) => {
    const [need, translation] = x.t;
    const kinds = picked.p.map(([pos]) => pos);
    const differs = need !== 'phr' && !kinds.includes(need) && !kinds.includes('phr');
    return `<div class="verdict no why" role="status"><div class="row"><b>틀렸습니다.</b>${soundButton(d, x, 's')}</div>
      <dl><dt>해석</dt><dd>${esc(translation)}</dd>
        <dt>정답</dt><dd class="right"><b class="w" lang="en">${esc(x.w)}</b>${briefMeaning(x)}</dd>
        <dt>고른 답</dt><dd><b class="w" lang="en">${esc(picked.w)}</b>${briefMeaning(picked)}
          ${differs ? `<p>빈칸은 ${POS[need]} 자리인데, 고른 단어는 ${kinds.map((k) => POS[k]).join(', ')}입니다.</p>` : ''}</dd></dl></div>`;
  };

  /** 문장 채우기: 빈칸에 들어갈 단어를 넷 중에서 고른다. */
  function askSentence(x) {
    const { parts, answers } = parseSentence(x);
    const answer = answers.join(' ... ');
    frame(`<section class="ask"><p class="en" lang="en">${parts.map(esc).join('<span class="gap" role="img" aria-label="빈칸"></span>')}</p>
        <button type="button" class="hint">뜻 보기</button><p class="ko" hidden>${meaning(x)}</p></section>
      <div class="opts" lang="en">${choices(x, d.words).map((w) => `<button type="button">${esc(w)}</button>`).join('')}</div>`);
    const hint = view.querySelector('.hint');
    const showMeaning = () => {
      hint.hidden = true;
      view.querySelector('.ko').hidden = false;
    };
    hint.onclick = showMeaning;
    const options = [...view.querySelectorAll('.opts button')];
    options.forEach((option) => {
      option.onclick = () => {
        const ok = option.textContent === answer;
        if (!ok) {
          wrong.push(x);
          option.classList.add('no');
        }
        options.forEach((o) => {
          o.disabled = true;
          if (o.textContent === answer) o.classList.add('yes');
        });
        view.querySelectorAll('.en .gap').forEach((gap, n) => {
          const mark = document.createElement('mark');
          mark.textContent = answers[n];
          gap.replaceWith(mark);
        });
        showMeaning();
        const after = showAfter(ok
          ? `<div class="verdict" role="status"><div class="row"><b>맞았습니다.</b>${soundButton(d, x, 's')}</div></div>`
          : explainSentence(x, d.words.find((p) => p.w === option.textContent)));
        speak(d, x, 's', after.querySelector('[data-say]'));
      };
    });
  }

  /** 단어 시험 오답 설명: 정답 뜻, 고른 뜻이 원래 어느 단어의 뜻인지, 정답 단어의 예문 */
  const explain = (x, picked) => `<div class="verdict no why" role="status"><b>틀렸습니다.</b>
    <dl><dt>정답</dt><dd class="right"><b class="w" lang="en">${esc(x.w)}</b>${briefMeaning(x)}</dd>
      <dt>고른 답</dt><dd><b class="w" lang="en">${esc(picked.w)}</b>${briefMeaning(picked)}
        <p>고른 뜻은 <span lang="en">${esc(picked.w)}</span>의 뜻입니다.</p></dd>
      <dt>예문</dt><dd><div class="ex"><p class="en" lang="en">${markedSentence(x)}</p>${soundButton(d, x, 's')}<p class="tr">${esc(x.t[1])}</p></div></dd></dl></div>`;

  /** 단어 시험: 영단어를 보고 뜻을 넷 중에서 고른다. */
  function askWord(x) {
    const picks = meaningChoices(x, d.words);
    frame(`<section class="ask"><div class="row"><p class="big" lang="en">${esc(x.w)}</p>${soundButton(d, x)}</div></section>
      <div class="opts mean">${picks.map((p) => `<button type="button">${meaning(p)}</button>`).join('')}</div>`);
    const options = [...view.querySelectorAll('.opts button')];
    options.forEach((option, i) => {
      option.onclick = () => {
        const ok = picks[i] === x;
        if (!ok) {
          wrong.push(x);
          option.classList.add('no');
        }
        options.forEach((o, n) => {
          o.disabled = true;
          if (picks[n] === x) o.classList.add('yes');
        });
        showAfter(ok ? '<div class="verdict" role="status"><b>맞았습니다.</b></div>' : explain(x, picks[i]));
        speak(d, x, 'w', view.querySelector('.ask [data-say]'));
      };
    });
  }
  ask();
}

/* ---------- 결과 ---------- */
function showResult(quiz, wrong) {
  const { section, d, words, scored } = quiz;
  const right = words.length - wrong.length;
  if (scored) {
    const score = Math.round((right / words.length) * 100);
    store.set(scoreKey(section, d.day), Math.max(score, store.get(scoreKey(section, d.day), 0)));
  }
  const marks = marksOf(d);
  document.body.classList.remove('quiz');
  view.innerHTML = `<h1>DAY ${d.day}. ${d.title}</h1><p class="sub">${SECTIONS[section].title} 결과</p>
    <p class="score">${right}<small> / ${words.length}</small></p>
    <p class="sub">${wrong.length ? `${wrong.length}개를 틀렸습니다.` : '모두 맞았습니다.'}</p>
    <div class="stack">${wrong.length ? '<button type="button" class="go" data-again>틀린 단어만 다시 풀기</button>' : ''}
      <button type="button" class="go ${wrong.length ? 'alt' : ''}" data-new>새로 시험 보기</button></div>
    ${wrong.length ? `<h2>틀린 단어</h2><ul class="words plain">${wrong.map((x) => wordRow(d, x, marks[x.w] ?? 0, `<span class="m">${briefMeaning(x)}</span>`)).join('')}</ul>` : ''}`;
  view.querySelector('[data-new]').onclick = route;
  const again = view.querySelector('[data-again]');
  if (again) again.onclick = () => runQuiz({ ...quiz, words: shuffle(wrong), scored: false });
  window.scrollTo(0, 0);
}

/* ---------- 이동 ---------- */
function route() {
  stopSound();
  if (card.open) card.close();
  markedHandler = null;
  document.body.classList.remove('quiz');
  const [, name, number] = location.hash.split('/');
  const section = name in SECTIONS ? name : 'words';
  const d = days[Number(number) - 1];
  document.querySelectorAll('#tabs a').forEach((a) => {
    // DAY 안에서 다른 탭을 누르면 같은 DAY로, 지금 탭을 누르면 DAY 목록으로 간다.
    const own = a.dataset.tab === section;
    a.href = `#/${a.dataset.tab}${d && !own ? `/${d.day}` : ''}`;
    if (own) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  view.className = d && section !== 'words' ? 'narrow' : '';
  if (!d) showDays(section);
  else if (section === 'words') showWords(d);
  else showSetup(section, d);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.error('오프라인 저장 등록 실패', err));
}
