// =============================================================
// engine.js — 恋愛シミュの「判定」だけを書いたファイル
// じゃんけんの judge と同じ考え方: 点数を足して、勝ち／あいこ／負けを決める。
// ここでは 前進（勝ち）／続いた（あいこ）／止まった（負け）。
// 画面にはさわらない。
// =============================================================

// 性格（MBTI の文字）によって、カードの効き目が変わる表
// 例: 相手のタイプに「T」があり、カードに「flattery」の性質があれば -1
// why: 「なぜ？」を開いたときの説明 / thought: 相手の心の中のつぶやき
// ★ 数字と文は城田さんが調整してよい所
const MODIFIERS = [
  { when: "E", tag: "joke", value: 1, why: "E（外向型）: ノリが合うとうれしい", thought: "こういうノリは好き。" },
  { when: "I", tag: "long", value: -1, why: "I（内向型）: 長い文は返すのが重い", thought: "返すのに時間がかかりそう。" },
  { when: "S", tag: "concrete", value: 1, why: "S（感覚型）: 具体的な話は答えやすい", thought: "話がわかりやすくていい。" },
  { when: "N", tag: "hypo", value: 1, why: "N（直観型）: 見抜かれるとうれしい", thought: "そこに気づくの、面白い人。" },
  { when: "N", tag: "template", value: -1, why: "N（直観型）: ありきたりな文は退屈", thought: "ありきたりで、ちょっと退屈。" },
  { when: "T", tag: "flattery", value: -1, why: "T（思考型）: 根拠のないほめ言葉は信用しない", thought: "何を見てそう思ったんだろう。" },
  { when: "T", tag: "empathy", value: -1, why: "T（思考型）: 中身のない相づちは物足りない", thought: "それで、何の話だっけ。" },
  { when: "F", tag: "empathy", value: 1, why: "F（感情型）: 気持ちをわかってもらえるとうれしい", thought: "わかってくれるのは、うれしい。" },
  { when: "J", tag: "plan", value: 1, why: "J（判断型）: 予定が具体的だと決めやすい", thought: "決まっていると予定に入れやすい。" },
  { when: "J", tag: "vague", value: -1, why: "J（判断型）: 丸投げされると困る", thought: "そっちで決めてくれたらいいのに。" },
  { when: "P", tag: "joke", value: 1, why: "P（知覚型）: その場のノリが好き", thought: "こういうやりとり、楽しい。" },
];

const RESULT = {
  advance: { label: "前進", heat: 15 },
  stay: { label: "続いた", heat: -5 },
  stop: { label: "止まった", heat: -20 },
};

const MAX_TURNS = 12;

// -------------------------------------------------------------
// 1枚のカードを、今の相手・状況で送ったら何点になるかを計算する
// 返すもの: { score: 合計点, parts: [{ value, why, thought }] 内訳 }
// -------------------------------------------------------------
function evaluate(card, partner, game) {
  const parts = [];
  const add = (value, why, thought = "") => parts.push({ value, why, thought });

  // 1. 段階に合っているか（カードごとの基本の効き目）
  add(card.base[game.stage], `「${STAGES[game.stage]}」の段階での効き目`);

  // 2. 性格との相性（MBTI の文字ごと）
  MODIFIERS.forEach((m) => {
    if (partner.type.includes(m.when) && card.tags.includes(m.tag)) {
      add(m.value, m.why, m.thought);
    }
  });

  // 3. その日の様子
  if (game.mood === "busy" && card.tags.includes("long")) {
    add(-1, "今日は忙しい: 長い文はあとまわし", "今日は忙しいから、あとで読もう。");
  }
  if (game.mood === "relaxed" && (card.tags.includes("joke") || card.tags.includes("empathy"))) {
    add(1, "今日はひま: ゆるいやりとりも楽しい", "今日はひまだし、ゆるい話も楽しい。");
  }

  // 4. 流れ（直前までのやりとり）
  const last = game.log[game.log.length - 1];
  if (last && last.cardId === card.id) add(-1, "同じカードを続けた", "さっきと同じ感じ。");
  if (last && last.result === "stay" && card.tags.includes("empathy")) {
    add(-1, "相づちの往復が続いた", "このやりとり、そろそろ飽きてきた。");
  }
  if (game.stage === 1 && card.tags.includes("invite") && game.heat >= 70) {
    add(1, "話が弾んでいる（熱量70以上）", "話も弾んでるし、誘われたら行きたい。");
  }
  if (card.id === "fix" && game.log.some((r) => r.cardId === "dislike")) {
    add(1, "先に苦手なものを聞いていた", "苦手なものを避けてくれたんだ。");
  }
  if (game.heat < 30) add(-1, "熱量が30未満", "正直、気持ちが冷めてきた。");

  const score = parts.reduce((sum, p) => sum + p.value, 0);
  return { score, parts };
}

// 点数から結果を決める（じゃんけんの judge にあたる）
function judgeMessage(score) {
  if (score >= 2) return "advance";
  if (score >= 0) return "stay";
  return "stop";
}

// 相手の心の中: カードごとの一言に、いちばん効いた理由のつぶやきを1つ足す
function innerVoice(card, result, parts) {
  const base = card.inner[{ advance: "good", stay: "meh", stop: "bad" }[result]];
  const strongest = parts
    .filter((p) => p.thought)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  return strongest ? `${base}${strongest.thought}` : base;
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
  if (r < 0.15) return "busy";
  if (r < 0.3) return "relaxed";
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

// 相手の「返信の様子」。熱量が高いほど早く返ってくる
function replySignal(heat) {
  if (heat >= 70) return "すぐ返信が来る";
  if (heat >= 40) return "少し時間をおいて返信";
  if (heat >= 20) return "返信が遅め";
  return "なかなか返信が来ない";
}
