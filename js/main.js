// =============================================================
// main.js — 画面を動かすファイル
// ボタンが押されたら janken.js の関数で勝負を決め、結果を画面に書く。
// =============================================================

// アプリの状態はこの1か所にまとめる（どこで何が変わるか追いやすくするため）
const state = {
  mode: "read",   // "read"=読心 / "random"=でたらめ
  history: [],    // [{ player, cpu, result, predicted }] 古い順
  busy: false,    // 「じゃん・けん・ぽん」の最中は次の手を受け付けない
};

// よく使う要素を先につかんでおく
const el = {
  playerHand: document.getElementById("player-hand"),
  cpuHand: document.getElementById("cpu-hand"),
  call: document.getElementById("call"),
  result: document.getElementById("result"),
  reading: document.getElementById("reading"),
  win: document.getElementById("win"),
  lose: document.getElementById("lose"),
  draw: document.getElementById("draw"),
  rate: document.getElementById("rate"),
  hit: document.getElementById("hit"),
  hitBox: document.getElementById("hit-box"),
  history: document.getElementById("history"),
  bars: document.getElementById("bars"),
  insights: document.getElementById("insights"),
};

const RESULT_TEXT = { win: "あなたの勝ち", lose: "あなたの負け", draw: "あいこ" };

// -------------------------------------------------------------
// 1回の勝負
// -------------------------------------------------------------
async function play(playerHand) {
  if (state.busy) return;
  state.busy = true;
  document.body.classList.add("is-playing");

  // CPU の手は「ぽん」の前に決めておく（あなたの手を見てから決めるとズルになる）
  // decideCpuHand に渡すのはこれまでの履歴だけで、今回の手は渡していない
  const { hand: cpuHand, prediction } = decideCpuHand(state.mode, state.history);

  await countdown();

  const result = judge(playerHand, cpuHand);
  state.history.push({
    player: playerHand,
    cpu: cpuHand,
    result,
    predicted: prediction ? prediction.hand : null,
  });

  showRound(playerHand, cpuHand, result, prediction);
  render();

  document.body.classList.remove("is-playing");
  state.busy = false;
}

// 「じゃん」「けん」「ぽん」を順に出す。await で待てるように Promise で包む
function countdown() {
  const words = ["じゃん", "けん", "ぽん！"];
  el.result.textContent = "";
  el.reading.textContent = "";
  el.playerHand.textContent = "✊";
  el.cpuHand.textContent = "✊";
  el.cpuHand.classList.remove("is-empty");
  el.playerHand.classList.add("is-shaking");
  el.cpuHand.classList.add("is-shaking");

  return new Promise((resolve) => {
    let i = 0;
    const tick = () => {
      el.call.textContent = words[i];
      i++;
      if (i < words.length) {
        setTimeout(tick, 220);
      } else {
        el.playerHand.classList.remove("is-shaking");
        el.cpuHand.classList.remove("is-shaking");
        resolve();
      }
    };
    tick();
  });
}

// 今回の勝負の結果を真ん中に出す
function showRound(playerHand, cpuHand, result, prediction) {
  el.playerHand.textContent = HANDS[playerHand].icon;
  el.cpuHand.textContent = HANDS[cpuHand].icon;
  el.result.textContent = RESULT_TEXT[result];
  el.result.dataset.result = result;

  // 読心モードのときだけ「CPU がどう読んだか」を後から明かす
  if (state.mode === "read" && prediction) {
    if (prediction.hand === null) {
      el.reading.textContent = prediction.reason;
    } else {
      const hit = prediction.hand === playerHand ? "読み通り" : "読みはずれ";
      el.reading.textContent =
        `CPUは「${HANDS[prediction.hand].name}」と読んで${HANDS[cpuHand].name}を出した（${hit}）。${prediction.reason}`;
    }
  } else {
    el.reading.textContent = "";
  }
}

// -------------------------------------------------------------
// 成績・履歴・クセを書き直す（毎回、全部を作り直すだけ。単純で壊れにくい）
// -------------------------------------------------------------
function render() {
  const h = state.history;
  const win = h.filter((r) => r.result === "win").length;
  const lose = h.filter((r) => r.result === "lose").length;
  const draw = h.filter((r) => r.result === "draw").length;

  el.win.textContent = win;
  el.lose.textContent = lose;
  el.draw.textContent = draw;
  // 勝率は「あいこを除いた勝負」のうち勝った割合
  el.rate.textContent = win + lose === 0 ? "-" : `${Math.round((win / (win + lose)) * 100)}%`;

  // CPU の読みの的中率（予想した回だけ数える）
  const guessed = h.filter((r) => r.predicted !== null);
  const hits = guessed.filter((r) => r.predicted === r.player).length;
  el.hit.textContent = guessed.length === 0 ? "-" : `${Math.round((hits / guessed.length) * 100)}%`;
  el.hitBox.hidden = state.mode !== "read";

  renderHistory();
  renderHabit();
}

function renderHistory() {
  // 新しい順に20回まで
  const recent = state.history.slice(-20).reverse();
  el.history.innerHTML = recent
    .map((r) => `<li class="history-item" data-result="${r.result}" title="${RESULT_TEXT[r.result]}">${HANDS[r.player].icon}</li>`)
    .join("");
}

function renderHabit() {
  const h = state.history;
  const counts = handCounts(h);
  const total = h.length;

  // 出した手の割合の棒グラフ。でたらめなら3つとも33%前後になるはず
  el.bars.innerHTML = HANDS.map((hand, i) => {
    const pct = total === 0 ? 0 : Math.round((counts[i] / total) * 100);
    return `
      <div class="bar">
        <span class="bar-label">${hand.icon} ${hand.name}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
        <span class="bar-num">${pct}%</span>
      </div>`;
  }).join("");

  // ★ 何回から「クセ」と言うか（今は10回）。城田さんが判断する所
  if (total < 10) {
    el.insights.innerHTML = `<li>あと${10 - total}回勝負すると、ここにクセが出ます。</li>`;
    return;
  }

  const lines = [];
  const top = indexOfMax(counts);
  const topPct = Math.round((counts[top] / total) * 100);
  if (topPct >= 40) {
    lines.push(`「${HANDS[top].name}」が多め（${topPct}%）。でたらめなら33%前後です。`);
  } else {
    lines.push("3つの手はほぼ均等。かなりでたらめに出せています。");
  }

  const afterWin = stayOrSwitch(h, "win");
  if (afterWin.stay + afterWin.change >= 3) {
    lines.push(afterWin.stay >= afterWin.change
      ? `勝った次は同じ手を出しがち（${afterWin.stay + afterWin.change}回中${afterWin.stay}回）。`
      : `勝った次は手を変えがち（${afterWin.stay + afterWin.change}回中${afterWin.change}回）。`);
  }

  const afterLose = stayOrSwitch(h, "lose");
  if (afterLose.stay + afterLose.change >= 3) {
    lines.push(afterLose.change >= afterLose.stay
      ? `負けた次は手を変えがち（${afterLose.stay + afterLose.change}回中${afterLose.change}回）。`
      : `負けた次も同じ手で粘りがち（${afterLose.stay + afterLose.change}回中${afterLose.stay}回）。`);
  }

  el.insights.innerHTML = lines.map((line) => `<li>${line}</li>`).join("");
}

// -------------------------------------------------------------
// 最初の状態に戻す
// -------------------------------------------------------------
function reset() {
  state.history = [];
  el.playerHand.textContent = "?";
  el.cpuHand.textContent = "?";
  el.cpuHand.classList.add("is-empty");
  el.call.textContent = "手を選んでください";
  el.result.textContent = "";
  el.reading.textContent = "";
  render();
}

// -------------------------------------------------------------
// 操作をつなぐ
// -------------------------------------------------------------
document.querySelectorAll(".choice").forEach((button) => {
  button.addEventListener("click", () => play(Number(button.dataset.hand)));
});

// キーボードの 1・2・3 でも出せる（何十回も押すので、マウスより速いように）
document.addEventListener("keydown", (event) => {
  const index = ["1", "2", "3"].indexOf(event.key);
  if (index !== -1) play(index);
});

document.querySelectorAll(".mode-btn").forEach((button) => {
  button.addEventListener("click", () => {
    if (state.busy) return;
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("is-active"));
    button.classList.add("is-active");
    state.mode = button.dataset.mode;
    reset(); // モードが違う成績を混ぜないため
  });
});

document.getElementById("reset").addEventListener("click", reset);

render();
