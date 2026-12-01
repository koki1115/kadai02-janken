// =============================================================
// main.js — 恋愛シミュの画面を動かすファイル
// カードが押されたら engine.js で判定し、トークと相手の心の声を画面に出す。
// =============================================================

const game = {
  partner: null,
  stage: 0,        // 今の段階（STAGES の番号）
  heat: 50,        // 相手の気持ち（0になったら既読スルー）。じゃんけんのバトルの体力にあたる
  turn: 0,
  mood: "normal",  // 相手のその日の様子
  hand: [],        // 今配られているカード
  log: [],         // [{ cardId, result, score }]
  peeks: 3,        // 「心を読む」の残り回数
  peeking: false,  // 今のターンで心を読んでいるか
  busy: false,
  over: false,
};

const $ = (id) => document.getElementById(id);

// -------------------------------------------------------------
// 相手を選ぶ画面
// -------------------------------------------------------------
function renderPartners() {
  $("partners").innerHTML = PARTNERS.map((p) => `
    <button class="partner" data-id="${p.id}" type="button">
      <span class="partner-name">${p.name}<small>${p.age}歳・${p.job}</small></span>
      <span class="type">${p.type}</span>
      <span class="partner-profile">${p.profile}</span>
    </button>`).join("");

  document.querySelectorAll(".partner").forEach((button) => {
    button.addEventListener("click", () => start(button.dataset.id));
  });
}

// -------------------------------------------------------------
// ゲームを始める
// -------------------------------------------------------------
function start(partnerId) {
  Object.assign(game, {
    partner: PARTNERS.find((p) => p.id === partnerId),
    stage: 0, heat: 50, turn: 0, mood: "normal", log: [],
    peeks: 3, peeking: false, busy: false, over: false,
  });
  $("select").hidden = true;
  $("game").hidden = false;
  $("end").hidden = true;
  $("hand-head").hidden = false;
  $("chat").innerHTML = "";
  addNote(`${game.partner.name}さんとマッチしました。最初の一通を送りましょう。`);
  nextTurn();
}

function nextTurn() {
  game.hand = dealHand(game.stage);
  game.peeking = false;
  render();
}

// -------------------------------------------------------------
// カードを送る（1ターン）
// -------------------------------------------------------------
async function send(cardId) {
  if (game.busy || game.over) return;
  game.busy = true;
  document.body.classList.add("is-sending");

  const card = CARDS.find((c) => c.id === cardId);
  const p = game.partner;
  const { score, parts } = evaluate(card, p, game);
  const result = judgeMessage(score);
  const stageBefore = game.stage;

  addBubble("me", card.text(p));
  addTyping();
  await wait(result === "stop" ? 1100 : 700);
  removeTyping();

  // 結果を状態に反映する
  game.turn++;
  game.log.push({ cardId, result, score });
  game.heat = Math.max(0, Math.min(100, game.heat + RESULT[result].heat));
  if (result === "advance") game.stage++;

  // 次のターンの様子を決め、返信の文面ににじませる（読める人は読める）
  game.mood = rollMood();
  addBubble("them", replyText(card, result, stageBefore) + (result === "stop" || game.stage >= 4 ? "" : MOODS[game.mood].line));
  addMind(card, result, score, parts);

  // 勝ち負けの判定
  if (game.stage >= 4) finish("win");
  else if (game.heat <= 0) finish("block");
  else if (game.turn >= MAX_TURNS) finish("fade");
  else nextTurn();

  document.body.classList.remove("is-sending");
  game.busy = false;
}

// 前進したときの返事は、送ったカードに合わせて選ぶ（行き先を聞いたら行き先を答える）
const REPLY_KEY = { profile: "hook", factpraise: "praise", material: "area", hypo: "guess", joke: "joke" };

function replyText(card, result, stageBefore) {
  const lines = game.partner.replies;
  if (result === "advance") {
    if (stageBefore === 3) return lines.advance.confirm;
    if (stageBefore === 2) return lines.advance.accept;
    return lines.advance[REPLY_KEY[card.id] || "hook"];
  }
  const list = lines[result];
  return list[game.turn % list.length];
}

// -------------------------------------------------------------
// トーク欄に足すもの
// -------------------------------------------------------------
function addBubble(who, text) {
  $("chat").insertAdjacentHTML("beforeend", `<div class="bubble ${who}">${escapeHtml(text)}</div>`);
  scrollChat();
}

function addNote(text) {
  $("chat").insertAdjacentHTML("beforeend", `<p class="note">${escapeHtml(text)}</p>`);
}

function addTyping() {
  $("chat").insertAdjacentHTML("beforeend", `<div class="bubble them typing" id="typing">入力中…</div>`);
  scrollChat();
}
function removeTyping() {
  const t = $("typing");
  if (t) t.remove();
}

// 相手の心の声: 点数の内訳をそのまま見せる（発表のフィードバック「思考を読めると面白い」）
function addMind(card, result, score, parts) {
  const rows = parts
    .filter((x) => x.value !== 0 || x.reason.includes("段階"))
    .map((x) => `<li><span class="pt ${x.value > 0 ? "plus" : x.value < 0 ? "minus" : ""}">${x.value > 0 ? "+" : ""}${x.value}</span>${escapeHtml(x.reason)}</li>`)
    .join("");
  $("chat").insertAdjacentHTML("beforeend", `
    <details class="mind" open>
      <summary>${game.partner.name}さんの心の声 → <b class="r-${result}">${RESULT[result].label}</b>（${score}点）</summary>
      <ul>${rows}</ul>
      <p class="lesson">${escapeHtml(card.lesson)}</p>
    </details>`);
  scrollChat();
}

function scrollChat() {
  const c = $("chat");
  c.scrollTop = c.scrollHeight;
}

// -------------------------------------------------------------
// 画面の上の状態と、手札を書き直す
// -------------------------------------------------------------
function render() {
  const p = game.partner;
  $("who").innerHTML = `${p.name}さん <span class="type">${p.type}</span> <small>${p.job}</small>`;
  $("stages").innerHTML = STAGES.map((s, i) =>
    `<li class="${i < game.stage ? "done" : i === game.stage ? "now" : ""}">${s}</li>`).join("");
  $("heat-fill").style.width = `${game.heat}%`;
  $("heat-num").textContent = game.heat;
  $("turn").textContent = `${game.turn} / ${MAX_TURNS}通`;
  $("signal").textContent = game.turn === 0 ? "まだやりとりはありません" : replySignal(game.heat);
  $("peek").textContent = `心を読む（あと${game.peeks}回）`;
  $("peek").disabled = game.peeks === 0 || game.peeking;

  $("hand").innerHTML = game.hand.map((c, i) => {
    let forecast = "";
    if (game.peeking) {
      const r = judgeMessage(evaluate(c, p, game).score);
      forecast = `<span class="forecast r-${r}">${RESULT[r].label}しそう</span>`;
    }
    return `
      <button class="card" data-id="${c.id}" type="button">
        <span class="card-label">${c.label}<kbd>${i + 1}</kbd></span>
        <span class="card-text">${escapeHtml(c.text(p))}</span>
        ${forecast}
      </button>`;
  }).join("");

  document.querySelectorAll(".card").forEach((button) => {
    button.addEventListener("click", () => send(button.dataset.id));
  });
}

// -------------------------------------------------------------
// 終わり
// -------------------------------------------------------------
function finish(kind) {
  game.over = true;
  const titles = {
    win: ["デート確定！", `${game.turn}通で約束までたどり着きました。`],
    block: ["既読スルー…", "気持ちが冷めて、返信が来なくなりました。"],
    fade: ["自然消滅…", `${MAX_TURNS}通やりとりしても、約束まで進みませんでした。`],
  };
  const [title, sub] = titles[kind];
  $("end-title").textContent = title;
  $("end-sub").textContent = sub;
  $("end").dataset.kind = kind;

  // 振り返り: 送ったカードと結果、学び（同じカードは1回だけ）
  const seen = new Set();
  $("review").innerHTML = game.log.map((r, i) => {
    const card = CARDS.find((c) => c.id === r.cardId);
    const lesson = seen.has(card.id) ? "" : `<p>${escapeHtml(card.lesson)}</p>`;
    seen.add(card.id);
    return `<li><span class="r-${r.result}">${RESULT[r.result].label}</span> ${i + 1}通目「${card.label}」${lesson}</li>`;
  }).join("");

  render();
  $("hand").innerHTML = "";
  $("hand-head").hidden = true;
  $("end").hidden = false;
  $("end").scrollIntoView({ behavior: "smooth" });
}

// -------------------------------------------------------------
// 小さな道具
// -------------------------------------------------------------
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 文面を HTML として解釈させない（< や & をそのまま文字として出す）
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// -------------------------------------------------------------
// 操作をつなぐ
// -------------------------------------------------------------
$("peek").addEventListener("click", () => {
  if (game.peeks === 0 || game.peeking) return;
  game.peeks--;
  game.peeking = true;
  render();
});

// キーボードの 1〜4 でカードを送れる
document.addEventListener("keydown", (event) => {
  if ($("game").hidden || game.over) return;
  const index = ["1", "2", "3", "4"].indexOf(event.key);
  if (index !== -1 && game.hand[index]) send(game.hand[index].id);
});

$("again").addEventListener("click", () => start(game.partner.id));
$("choose").addEventListener("click", () => {
  $("game").hidden = true;
  $("select").hidden = false;
});

renderPartners();
