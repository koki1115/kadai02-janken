// =============================================================
// level.js — あなたのコミュニケーションレベルを判定する
// 送ったカード（自由入力なら近いカード）と結果から、4つの力と総合ランクを出す。
// =============================================================

// カードごとに、どの力が上がる／下がるか
// ★ 点数は城田さんが調整してよい所
const SKILL_POINTS = {
  profile: { 観察力: 15 },
  hypo: { 観察力: 15, 質問力: 5 },
  factpraise: { 観察力: 10 },
  greeting: { 観察力: -10 },
  material: { 質問力: 15 },
  dislike: { 質問力: 10, 段取り力: 10 },
  triple: { 質問力: -15, 距離感: -5 },
  likeask: { 質問力: -5, 段取り力: -10 },
  empathy: { 質問力: -5 },
  planinvite: { 段取り力: 20 },
  fix: { 段取り力: 20 },
  vagueinvite: { 段取り力: -15 },
  line: { 段取り力: -10, 距離感: -15 },
  longself: { 距離感: -15 },
  flattery: { 距離感: -15 },
  joke: { 距離感: 5 },
};

const SKILL_TIPS = {
  観察力: "相手のプロフの具体に触れたり、「もしかして◯◯ですか」と仮説で聞いたりすると伸びる",
  質問力: "1通で聞くのは1つだけ。会うための材料（よく行く場所・空く曜日・苦手なもの）を集める",
  段取り力: "誘うときは候補日を2〜3つと場所の案を出し、決まったらお店と時間まで送る",
  距離感: "長文・大げさなほめ言葉・急な連絡先交換を避け、相手の文の長さに合わせる",
};

const RANKS = [
  { min: 85, rank: "S", title: "会話の達人" },
  { min: 70, rank: "A", title: "頼れる聞き上手" },
  { min: 55, rank: "B", title: "もう一歩で約束できる人" },
  { min: 40, rank: "C", title: "まずは相手を見よう" },
  { min: 0, rank: "D", title: "自分の話が多めかも" },
];

function computeLevel(log, won) {
  const skills = { 観察力: 50, 質問力: 50, 段取り力: 50, 距離感: 60 };

  log.forEach((r) => {
    const points = SKILL_POINTS[r.cardId] || {};
    Object.entries(points).forEach(([skill, value]) => {
      // うまくいかなかった良い手は半分だけ、うまくいった悪い手もそのまま減らす
      const v = value > 0 && r.result !== "advance" ? value / 2 : value;
      skills[skill] += v;
    });
  });
  Object.keys(skills).forEach((k) => {
    skills[k] = Math.round(Math.max(0, Math.min(100, skills[k])));
  });

  const values = Object.values(skills);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const advanceRate = log.length === 0 ? 0 : log.filter((r) => r.result === "advance").length / log.length;
  const score = Math.round(avg * 0.5 + advanceRate * 100 * 0.3 + (won ? 20 : 0));
  const { rank, title } = RANKS.find((r) => score >= r.min);

  const weakest = Object.entries(skills).sort((a, b) => a[1] - b[1])[0][0];
  return { score, rank, title, skills, advanceRate, weakest, tip: SKILL_TIPS[weakest] };
}
