// =============================================================
// main.js — 画面を動かすファイル
// ボタンが押されたら janken.js の関数で勝負を決め、結果を画面に書く。
// =============================================================

// アプリの状態はこの1か所にまとめる（どこで何が変わるか追いやすくするため）
const state = {
  mode: "read",     // "read"=読心 / "random"=でたらめ / "battle"=バトル（ムシキング風）
  history: [],      // [{ player, cpu, result, predicted }] 古い順
  next: null,       // 次の勝負で CPU が出す手（先に決めておく）{ hand, prediction }
  showMind: true,   // 「CPUの頭の中」を見せるか
  hint: false,      // バトルモードで、今回ヒントが漏れたか
  hp: { player: BATTLE.maxHp, cpu: BATTLE.maxHp },
  over: false,      // バトルの決着がついたか
  busy: false,      // 「じゃん・けん・ぽん」の最中は次の手を受け付けない
};

// よく使う要素を先につかんでおく
const $ = (id) => document.getElementById(id);
const el = {
  playerHand: $("player-hand"),
  cpuHand: $("cpu-hand"),
  call: $("call"),
  result: $("result"),
  reading: $("reading"),
  win: $("win"),
  lose: $("lose"),
  draw: $("draw"),
  rate: $("rate"),
  hit: $("hit"),
  hitBox: $("hit-box"),
  history: $("history"),
  bars: $("bars"),
  insights: $("insights"),
  mind: $("mind"),
  mindBody: $("mind-body"),
  mindToggle: $("mind-toggle"),
  hpPlayer: $("hp-player"),
  hpCpu: $("hp-cpu"),
  hpPlayerNum: $("hp-player-num"),
  hpCpuNum: $("hp-cpu-num"),
};

const RESULT_TEXT = { win: "あなたの勝ち", lose: "あなたの負け", draw: "あいこ" };

// -------------------------------------------------------------
// 次の勝負の CPU の手を、先に決めておく
// 勝負の前に決めるので「あなたの手を見てから出す」ズルはできない。
// 先に決めてあるから、「CPUの頭の中」に出す考えと、実際に出す手が必ず一致する。
// -------------------------------------------------------------
function prepareNext() {
  state.next = decideCpuHand(state.mode, state.history);
  // バトルモードでは、ムシキングのように「ときどきだけ」相手の考えが漏れる
  state.hint = state.mode === "battle" && Math.random() < BATTLE.hintRate;
}

// -------------------------------------------------------------
// 1回の勝負
// -------------------------------------------------------------
async function play(playerHand) {
  if (state.busy || state.over) return;
  state.busy = true;
  document.body.classList.add("is-playing");

  const { hand: cpuHand, prediction } = state.next;

  await countdown();

  const result = judge(playerHand, cpuHand);
  state.history.push({
    player: playerHand,
    cpu: cpuHand,
    result,
    predicted: prediction ? prediction.hand : null,
  });

  const damage = state.mode === "battle" ? applyDamage(result, playerHand, cpuHand) : 0;

  showRound(playerHand, cpuHand, result, prediction, damage);
  prepareNext();
  render();

  document.body.classList.remove("is-playing");
  state.busy = false;
}

// バトルモード: 勝った側の手の強さだけ、負けた側の体力を減らす
function applyDamage(result, playerHand, cpuHand) {
  if (result === "draw") return 0;
  const winnerHand = result === "win" ? playerHand : cpuHand;
  const damage = BATTLE.damage[winnerHand];
  const loser = result === "win" ? "cpu" : "player";
  state.hp[loser] = Math.max(0, state.hp[loser] - damage);
  if (state.hp[loser] === 0) state.over = true;
  return damage;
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
function showRound(playerHand, cpuHand, result, prediction, damage) {
  el.playerHand.textContent = HANDS[playerHand].icon;
  el.cpuHand.textContent = HANDS[cpuHand].icon;
  el.result.dataset.result = result;
  el.result.textContent = RESULT_TEXT[result];

  if (state.mode === "battle") {
    if (damage > 0) {
      const target = result === "win" ? "CPU" : "あなた";
      el.result.insertAdjacentHTML("beforeend", `<span class="damage">${target}に ${damage} ダメージ</span>`);
    }
    if (state.over) {
      el.call.textContent = state.hp.cpu === 0 ? "決着！ あなたの勝利" : "決着… CPU の勝利";
    }
  }

  // 読心・バトルモードでは「CPU がどう読んだか」を後から明かす
  if (prediction) {
    if (prediction.hand === null) {
      el.reading.textContent = "読む材料がまだ少ないので、CPU はでたらめに出した";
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
// 成績・履歴・クセ・CPUの頭の中を書き直す
// （毎回、全部を作り直すだけ。単純で壊れにくい）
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
  el.hitBox.hidden = state.mode === "random";

  document.body.dataset.mode = state.mode;
  document.body.classList.toggle("is-over", state.over);
  renderHp();
  renderMind();
  renderHistory();
  renderHabit();
}

function renderHp() {
  const pct = (hp) => `${(hp / BATTLE.maxHp) * 100}%`;
  el.hpPlayer.style.width = pct(state.hp.player);
  el.hpCpu.style.width = pct(state.hp.cpu);
  el.hpPlayerNum.textContent = state.hp.player;
  el.hpCpuNum.textContent = state.hp.cpu;
}

// 「CPUの頭の中」: 次の勝負で CPU が何を考えているかを、出す前に見せる
// 発表のフィードバック（コンピューター側の思考を読めると面白い・ムシキング的に）から足した
function renderMind() {
  const { hand, prediction } = state.next;

  if (state.mode === "random") {
    el.mindBody.innerHTML = `<p class="mind-plan">でたらめモードの CPU は何も考えていません。次の手はサイコロまかせです。</p>`;
    return;
  }

  // バトルモード: ヒントが漏れた回だけ、考えが見える
  if (state.mode === "battle" && !state.hint) {
    el.mindBody.innerHTML = `<p class="mind-plan is-hidden">CPU は考えを隠しています…（ときどきヒントが漏れます）</p>`;
    return;
  }
  // 読心モード: 「見る」をオフにしていたら隠す
  if (state.mode === "read" && !state.showMind) {
    el.mindBody.innerHTML = `<p class="mind-plan is-hidden">（CPU の考えは隠しています）</p>`;
    return;
  }

  const head = state.mode === "battle" ? `<p class="mind-hint">ヒント！</p>` : "";

  if (prediction.hand === null) {
    el.mindBody.innerHTML = `${head}<p class="mind-plan">${prediction.reason}。<br>→ 次は <strong>${HANDS[hand].icon} ${HANDS[hand].name}</strong> を出すつもり。</p>`;
    return;
  }

  // 読みの根拠の回数を、割合の棒にして見せる
  const total = prediction.counts[0] + prediction.counts[1] + prediction.counts[2];
  const bars = HANDS.map((h, i) => {
    const pct = Math.round((prediction.counts[i] / total) * 100);
    return `
      <div class="bar">
        <span class="bar-label">${h.icon} ${h.name}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
        <span class="bar-num">${pct}%</span>
      </div>`;
  }).join("");

  el.mindBody.innerHTML = `
    ${head}
    <p class="mind-label">あなたが次に出しそうな手（CPU の読み）</p>
    ${bars}
    <p class="mind-plan">${prediction.reason}。<br>→ だから CPU は <strong>${HANDS[hand].icon} ${HANDS[hand].name}</strong> を出すつもり。</p>`;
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
  state.hp = { player: BATTLE.maxHp, cpu: BATTLE.maxHp };
  state.over = false;
  el.playerHand.textContent = "?";
  el.cpuHand.textContent = "?";
  el.cpuHand.classList.add("is-empty");
  el.call.textContent = "手を選んでください";
  el.result.textContent = "";
  el.reading.textContent = "";
  prepareNext();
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

el.mindToggle.addEventListener("change", () => {
  state.showMind = el.mindToggle.checked;
  renderMind();
});

$("reset").addEventListener("click", reset);

prepareNext();
render();
