// =============================================================
// engine.js — 恋愛シミュの「判定」だけを書いたファイル
// じゃんけんの judge と同じ考え方: 点数を足して、勝ち／あいこ／負けを決める。
// ここでは 前進（勝ち）／続いた（あいこ）／止まった（負け）。
// 画面にはさわらない。
// =============================================================

// 性格（MBTI の文字）と様子によって、カードの効き目が変わる表
// 例: 相手に「T」があり、カードに「flattery」の性質があれば -1
// ★ 数字と理由は城田さんが調整してよい所
const MODIFIERS = [
  { when: "E", tag: "joke", value: 1, reason: "外向型（E）なので、ノリが合うと楽しい" },
  { when: "I", tag: "long", value: -1, reason: "内向型（I）なので、長い文は返すのが重い" },
  { when: "S", tag: "concrete", value: 1, reason: "感覚型（S）なので、具体的だとイメージしやすい" },
  { when: "N", tag: "hypo", value: 1, reason: "直観型（N）なので、見抜かれた感じがうれしい" },
  { when: "N", tag: "template", value: -1, reason: "直観型（N）なので、ありきたりだと退屈" },
  { when: "T", tag: "flattery", value: -1, reason: "思考型（T）なので、根拠のないほめ言葉は信用しない" },
  { when: "T", tag: "empathy", value: -1, reason: "思考型（T）なので、中身のない相づちは物足りない" },
  { when: "F", tag: "empathy", value: 1, reason: "感情型（F）なので、気持ちをわかってもらえるとうれしい" },
  { when: "J", tag: "plan", value: 1, reason: "判断型（J）なので、予定が具体的だと決めやすい" },
  { when: "J", tag: "vague", value: -1, reason: "判断型（J）なので、丸投げされると困る" },
  { when: "P", tag: "joke", value: 1, reason: "知覚型（P）なので、その場のノリが好き" },
];

// 相手のその日の様子（ムシキングの「ヒント」の役。返信の文面から読める）
const MOODS = {
  normal: { label: "ふつう", line: "" },
  busy: { label: "忙しそう", line: "（今週ちょっとバタバタしてて…）" },
  relaxed: { label: "ひまそう", line: "（今日はのんびりしてます〜）" },
};

const RESULT = {
  advance: { label: "前進", heat: 15 },
  stay: { label: "続いた", heat: -5 },
  stop: { label: "止まった", heat: -20 },
};

const MAX_TURNS = 12;

// -------------------------------------------------------------
// 1枚のカードを、今の相手・状況で送ったら何点になるかを計算する
// 返すもの: { score: 合計点, parts: [{ value, reason }] 内訳 }
// 内訳を全部返すので、「相手の心の声」としてそのまま画面に出せる
// -------------------------------------------------------------
function evaluate(card, partner, game) {
  const parts = [];
  const add = (value, reason) => parts.push({ value, reason });

  // 1. 段階に合っているか（カードごとの基本の効き目）
  add(card.base[game.stage], `「${STAGES[game.stage]}」の段階での効き目`);

  // 2. 性格との相性（MBTI の文字ごと）
  MODIFIERS.forEach((m) => {
    if (partner.type.includes(m.when) && card.tags.includes(m.tag)) {
      add(m.value, m.reason);
    }
  });

  // 3. その日の様子
  if (game.mood === "busy" && card.tags.includes("long")) add(-1, "今日は忙しいので、長いと後回しにしたい");
  if (game.mood === "relaxed" && (card.tags.includes("joke") || card.tags.includes("empathy"))) {
    add(1, "今日はひまなので、ゆるいやりとりも楽しい");
  }

  // 4. 流れ（直前までのやりとり）
  const last = game.log[game.log.length - 1];
  if (last && last.cardId === card.id) add(-1, "さっきと同じ調子で、テンプレっぽい");
  if (last && last.result === "stay" && card.tags.includes("empathy")) {
    add(-1, "相づちの往復が続いて、飽きてきた");
  }
  if (game.stage === 1 && card.tags.includes("invite") && game.heat >= 70) {
    add(1, "盛り上がっているので、誘われてもうれしい");
  }
  if (card.id === "fix" && game.log.some((r) => r.cardId === "dislike")) {
    add(1, "苦手なものを避けてくれたお店なので安心");
  }
  if (game.heat < 30) add(-1, "そもそも気持ちが冷めかけている");

  // 5. 自由入力のときだけ: 文から読み取った追加の加点・減点（analyze.js が作る）
  (card.extra || []).forEach((x) => add(x.value, x.reason));

  const score = parts.reduce((sum, p) => sum + p.value, 0);
  return { score, parts };
}

// 点数から結果を決める（じゃんけんの judge にあたる）
function judgeMessage(score) {
  if (score >= 2) return "advance";
  if (score >= 0) return "stay";
  return "stop";
}

// -------------------------------------------------------------
// 手札を配る: 今の段階で前進できるカードを必ず1枚入れて、残りはランダム
// （全部ハズレの手札だと運だけのゲームになるので）
// -------------------------------------------------------------
function dealHand(stage, size = 4) {
  const good = CARDS.filter((c) => c.base[stage] >= 2);
  const first = good[Math.floor(Math.random() * good.length)];
  const rest = shuffle(CARDS.filter((c) => c.id !== first.id)).slice(0, size - 1);
  return shuffle([first, ...rest]);
}

function rollMood() {
  const r = Math.random();
  if (r < 0.2) return "busy";
  if (r < 0.4) return "relaxed";
  return "normal";
}

// 配列を混ぜる（フィッシャー–イェーツ法）
function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 相手の「返信の様子」。気持ち（熱量）が高いほど早く・長く返ってくる
function replySignal(heat) {
  if (heat >= 70) return "数分で返信・長め";
  if (heat >= 40) return "1時間後に返信・ふつう";
  if (heat >= 20) return "半日後に返信・短い";
  return "返信が遅い・ひとこと";
}
