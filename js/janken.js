// =============================================================
// janken.js — じゃんけんの「決まりごと」と「読み」だけを書いたファイル
// 画面（HTML）には一切さわらない。だから単体で試せて、読みやすい。
// 画面を動かすのは main.js の役目。
// =============================================================

// 手は数字で持つ。0=グー 1=チョキ 2=パー
// 文字（"グー"）で持つより、数字にしておくと勝ち負けを計算で出せる。
const HANDS = [
  { name: "グー", icon: "✊" },
  { name: "チョキ", icon: "✌️" },
  { name: "パー", icon: "✋" },
];

// -------------------------------------------------------------
// 勝ち負けを決める
// (相手 - 自分 + 3) % 3 が
//   0 → あいこ、1 → 自分の勝ち、2 → 自分の負け
// 例: 自分グー(0) 相手チョキ(1) → (1-0+3)%3 = 1 → 勝ち
//     自分パー(2) 相手グー(0)   → (0-2+3)%3 = 1 → 勝ち
// if を9通り並べる代わりに、1行の計算で済む。+3 はマイナスにしないため。
// -------------------------------------------------------------
function judge(player, cpu) {
  const diff = (cpu - player + 3) % 3;
  if (diff === 0) return "draw";
  if (diff === 1) return "win";
  return "lose";
}

// ある手に「勝つ手」を返す。グー→パー、チョキ→グー、パー→チョキ
// (hand + 2) % 3 で出せる。
function counterOf(hand) {
  return (hand + 2) % 3;
}

// 0・1・2 のどれかをでたらめに返す
function randomHand() {
  return Math.floor(Math.random() * 3);
}

// -------------------------------------------------------------
// クセを読む（このアプリの中心）
// 考え方: 「直前に何を出して、勝ったか負けたか」が同じとき、
// 次に何を出したかを数えておく。いちばん多い手が、次に出る手だと予想する。
//
// history は [{ player: 0, cpu: 1, result: "win" }, ...] の配列（古い順）
// 返すもの: { hand: 予想した手(0〜2) か null, reason: 根拠の説明 }
// -------------------------------------------------------------
function predictNext(history) {
  if (history.length === 0) {
    return { hand: null, counts: null, reason: "まだ材料がないので、でたらめに出します" };
  }

  const last = history[history.length - 1];
  const counts = [0, 0, 0]; // グー・チョキ・パーの回数

  // 「前の回が last と同じ状況（同じ手で、同じ結果）」だった回を探し、
  // その次の回に何を出したかを数える
  for (let i = 0; i < history.length - 1; i++) {
    const before = history[i];
    if (before.player === last.player && before.result === last.result) {
      const next = history[i + 1];
      counts[next.player]++;
    }
  }

  const total = counts[0] + counts[1] + counts[2];

  // ★ 何回たまったら信じるか（今は2回）。城田さんが変えて試せる所
  if (total >= 2) {
    const hand = indexOfMax(counts);
    const situation = `${HANDS[last.player].name}で${resultLabel(last.result)}たあと`;
    return {
      hand,
      counts,
      reason: `${situation}は、${total}回中${counts[hand]}回「${HANDS[hand].name}」でした`,
    };
  }

  // 同じ状況がまだ少ないときは、全体でいちばん多く出している手を予想する
  if (history.length >= 3) {
    const all = handCounts(history);
    const hand = indexOfMax(all);
    return {
      hand,
      counts: all,
      reason: `全体では「${HANDS[hand].name}」をいちばん多く出しています`,
    };
  }

  return { hand: null, counts: null, reason: "まだ材料が少ないので、でたらめに出します" };
}

// CPU の手を決める。読心・バトルモードなら「予想した手に勝つ手」を出す
// 返すもの: { hand: CPU が出す手, prediction: 読み（でたらめモードは null） }
function decideCpuHand(mode, history) {
  if (mode === "random") {
    return { hand: randomHand(), prediction: null };
  }
  const prediction = predictNext(history);
  const hand = prediction.hand === null ? randomHand() : counterOf(prediction.hand);
  return { hand, prediction };
}

// -------------------------------------------------------------
// バトルモード（ムシキング風）の決まりごと
// 勝った手ごとに、相手に与えるダメージが違う。
// グーは強いが読まれやすい、パーは弱いが安全、という駆け引きを作る。
// ★ 数字は城田さんが調整してよい所
// -------------------------------------------------------------
const BATTLE = {
  maxHp: 100,
  damage: [30, 20, 15], // グー・チョキ・パーで勝ったときのダメージ
  hintRate: 0.35,       // CPU の考えがヒントとして漏れる確率（35%）
};

// -------------------------------------------------------------
// クセの集計（画面の「あなたのクセ」に出すもの）
// -------------------------------------------------------------

// グー・チョキ・パーを何回ずつ出したか
function handCounts(history) {
  const counts = [0, 0, 0];
  history.forEach((round) => counts[round.player]++);
  return counts;
}

// 勝った次・負けた次に「同じ手を出したか」「変えたか」
// 心理学でもよく言われる「勝ったら同じ手、負けたら変える」を確かめる
function stayOrSwitch(history, result) {
  let stay = 0;
  let change = 0;
  for (let i = 0; i < history.length - 1; i++) {
    if (history[i].result !== result) continue;
    if (history[i + 1].player === history[i].player) stay++;
    else change++;
  }
  return { stay, change };
}

// -------------------------------------------------------------
// 小さな道具
// -------------------------------------------------------------
function indexOfMax(numbers) {
  let best = 0;
  for (let i = 1; i < numbers.length; i++) {
    if (numbers[i] > numbers[best]) best = i;
  }
  return best;
}

function resultLabel(result) {
  return { win: "勝っ", lose: "負け", draw: "あいこだっ" }[result];
}
