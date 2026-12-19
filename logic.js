// 화면과 무관한 계산만 모은 파일. tests/logic.test.mjs 에서 검사한다.

/** 예문을 빈칸 기준으로 나눈다. parts 는 빈칸 앞뒤 글, answers 는 빈칸별 정답. */
export function parseSentence({ w, s }) {
  const parts = [];
  const answers = [];
  let last = 0;
  for (const hit of s.matchAll(/_|\[([^\]]+)\]/g)) {
    parts.push(s.slice(last, hit.index));
    answers.push(hit[1] ?? w);
    last = hit.index + hit[0].length;
  }
  parts.push(s.slice(last));
  return { parts, answers };
}

/** 빈칸을 정답으로 채운 문장. 문장 첫머리 빈칸이면 첫 글자를 대문자로 쓴다. */
export function fullSentence(word) {
  const { parts, answers } = parseSentence(word);
  return parts.reduce((out, part, i) => {
    const a = answers[i - 1];
    const starts = /(^|[.!?]\s+)["“]?$/.test(out) && !/\b(a\.m|p\.m|Ms|Mr)\.\s+$/.test(out);
    return out + (starts ? a[0].toUpperCase() + a.slice(1) : a) + part;
  });
}

/** 음성으로 읽을 글. 괄호, 슬래시, -ing 표기를 소리 내기 좋은 꼴로 바꾼다. */
export const spoken = (w) =>
  w.replace(/\((?:PR|chief[^)]*)\)/, '').replace(/[()]/g, '').replace(/ -ing$/, ' doing')
    .replace(/\/\S+$/, '').replace(/\s+/g, ' ').trim();

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const senses = (m) => m.replace(/\([^)]*\)/g, '').split(/[,;]/).map((x) => x.replace(/[~\s]/g, '')).filter(Boolean);

/** 뜻을 보고 품사를 어림한다. 보기 4개의 품사를 맞추는 데 쓴다. */
function wordClass(m) {
  const first = senses(m)[0] ?? '';
  if (first.endsWith('다')) return 'verb';
  if (/(한|된|인|는|의|운|은|진|난)$/.test(first)) return 'adjective';
  if (/(게|히|으로)$/.test(first)) return 'adverb';
  return 'noun';
}

/** 오답 보기 3개. 뜻이 겹치는 단어는 빼고, 품사와 길이가 비슷한 것을 먼저 고른다. */
function distractors(word, pool, random) {
  const used = new Set(senses(word.m));
  const isPhrase = word.w.includes(' ');
  const distance = (x) => (x.w.includes(' ') !== isPhrase ? 2 : 0) + (wordClass(x.m) !== wordClass(word.m) ? 1 : 0);
  const ranked = shuffle(pool, random)
    .filter((x) => x.w !== word.w && !senses(x.m).some((k) => used.has(k)))
    .map((x) => [distance(x), x])
    .sort((a, b) => a[0] - b[0]);
  const picked = [];
  for (const [, x] of ranked) {
    if (picked.length < 3 && !picked.some((p) => p.m === x.m)) picked.push(x);
  }
  return picked;
}

/** 문장 채우기 보기 4개(영단어). */
export function choices(word, pool, random = Math.random) {
  const answer = parseSentence(word).answers.join(' ... ');
  return shuffle([answer, ...distractors(word, pool, random).map((x) => x.w)], random);
}

/** 단어 시험 보기 4개. 화면에는 각 단어의 뜻을 보여 준다. */
export const meaningChoices = (word, pool, random = Math.random) =>
  shuffle([word, ...distractors(word, pool, random)], random);
