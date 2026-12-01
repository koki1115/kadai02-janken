// =============================================================
// main.js — 恋愛シミュの画面を動かすファイル
// 初心者: カードを選ぶ → engine.js で判定
// 上級者: 自分で書く → analyze.js で近いカードに直す → engine.js で判定 → 添削
// 終わったら level.js でコミュニケーションレベルを出す
// =============================================================

const game = {
  mode: "easy",    // "easy"=初心者（選ぶ） / "hard"=上級者（自由に書く）
  deckIndex: 0,    // さがす画面で今見ている相手
  partner: null,
  stage: 0,        // 今の段階（STAGES の番号）
  heat: 50,        // 相手の熱量（0で既読スルー）。じゃんけんのバトルの体力にあたる
  turn: 0,
  mood: "normal",  // 相手のその日の様子
  hand: [],        // 初心者モードで配られているカード
  log: [],         // [{ cardId, result, score, text }]
  peeks: 3,        // 「心を読む」「ヒント」の残り回数
  peeking: false,
  clock: 21 * 60,  // トークの時刻（分）。21:00 から始める
  lastReplyLength: 0,
  busy: false,
  over: false,
};

const $ = (id) => document.getElementById(id);

const MODE_TEXT = {
  easy: "初心者モード: 4つの候補から送る文を選びます",
  hard: "上級者モード: 自分の言葉で書いて送ります。送るたびに添削が届きます",
};

// -------------------------------------------------------------
// さがす画面（プロフィールのカード）
// -------------------------------------------------------------
function renderDeck() {
  const p = PARTNERS[game.deckIndex];
  const bars = PARTNERS.map((_, i) => `<span class="${i === game.deckIndex ? "is-on" : ""}"></span>`).join("");
  $("deck").innerHTML = `
    <article class="profile" style="background:${p.color}">
      <div class="profile-count">${bars}</div>
      <img src="${p.photo}" alt="${p.name}さんのイラスト">
      <div class="profile-info">
        <p class="profile-name">${p.name}<small>${p.age}</small></p>
        <p class="profile-job">${p.job}</p>
        <p class="profile-text">${p.profile}</p>
        <div class="chips"><span class="mbti">${p.type}</span>${p.tags.map((t) => `<span>${t}</span>`).join("")}</div>
      </div>
    </article>`;
  $("mode-desc").textContent = MODE_TEXT[game.mode];
}

function nextProfile() {
  game.deckIndex = (game.deckIndex + 1) % PARTNERS.length;
  renderDeck();
}

function like() {
  const p = PARTNERS[game.deckIndex];
  $("match-photo").src = p.photo;
  $("match-sub").textContent = `${p.name}さんもあなたに「いいね」しています`;
  $("match").hidden = false;
}

// -------------------------------------------------------------
// ゲームを始める
// -------------------------------------------------------------
function start(partner) {
  Object.assign(game, {
    partner, stage: 0, heat: 50, turn: 0, mood: "normal", log: [],
    peeks: 3, peeking: false, clock: 21 * 60, lastReplyLength: 0, busy: false, over: false,
  });
  $("match").hidden = true;
  $("discover").hidden = true;
  $("talk").hidden = false;
  $("end").hidden = true;
  $("composer").hidden = false;
  $("talk").classList.toggle("is-hard", game.mode === "hard");
  $("chat-avatar").src = partner.photo;
  $("chat-name").innerHTML = `${partner.name}<span class="mbti-s">${partner.type}</span>`;
  $("mode-badge").textContent = game.mode === "hard" ? "上級者" : "初心者";
  $("chat").innerHTML = `<p class="day">今日</p>`;
  addNote(`${partner.name}さんとマッチしました。最初の一通を送りましょう。`);
  $("input").value = "";
  nextTurn();
}

function nextTurn() {
  game.hand = dealHand(game.stage);
  game.peeking = false;
  render();
  if (game.mode === "hard") $("input").focus();
}

// -------------------------------------------------------------
// 1通送る（初心者・上級者で共通）
// card: 判定に使うカード / analysis: 上級者のときだけ、文を読んだ結果
// -------------------------------------------------------------
async function send(card, analysis = null) {
  if (game.busy || game.over) return;
  game.busy = true;
  $("talk").classList.add("is-sending");

  const p = game.partner;
  const text = card.text(p);
  const { score, parts } = evaluate(card, p, game);
  const result = judgeMessage(score);
  const stageBefore = game.stage;

  game.clock += 1;
  addBubble("me", text);
  addTyping();
  await wait(result === "stop" ? 1200 : 800);
  removeTyping();

  // 結果を状態に反映する
  game.turn++;
  game.log.push({ cardId: card.id, result, score, text });
  game.heat = Math.max(0, Math.min(100, game.heat + RESULT[result].heat));
  if (result === "advance") game.stage++;

  // 返事。熱量が高いほど早く返ってくる（時刻が進む）
  game.mood = rollMood();
  game.clock += game.heat >= 70 ? 2 : game.heat >= 40 ? 35 : 180;
  markRead();
  const reply = replyText(card, result, stageBefore)
    + (result === "stop" || game.stage >= 4 ? "" : MOODS[game.mood].line);
  game.lastReplyLength = reply.length;
  addBubble("them", reply);

  // 心の声（と、上級者なら添削）
  const tips = analysis ? adviceFor(text, analysis, p, game, stageBefore, result) : [];
  addCoach(card, result, score, parts, analysis, tips);

  // 勝ち負け
  if (game.stage >= 4) finish("win");
  else if (game.heat <= 0) finish("block");
  else if (game.turn >= MAX_TURNS) finish("fade");
  else nextTurn();

  $("talk").classList.remove("is-sending");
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
function timeText() {
  const m = game.clock % (24 * 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

function addBubble(who, text) {
  const avatar = who === "them" ? `<img class="avatar" src="${game.partner.photo}" alt="">` : "";
  const meta = who === "me"
    ? `<span class="meta"><span class="read"></span><br>${timeText()}</span>`
    : `<span class="meta">${timeText()}</span>`;
  $("chat").insertAdjacentHTML("beforeend", `
    <div class="row ${who}">${avatar}<div class="bubble">${escapeHtml(text)}</div>${meta}</div>`);
  scrollChat();
}

// 直前の自分の吹き出しに「既読」を付ける
function markRead() {
  const reads = $("chat").querySelectorAll(".row.me .read");
  if (reads.length) reads[reads.length - 1].textContent = "既読";
}

function addNote(text) {
  $("chat").insertAdjacentHTML("beforeend", `<p class="note">${escapeHtml(text)}</p>`);
}

function addTyping() {
  $("chat").insertAdjacentHTML("beforeend", `
    <div class="row them typing" id="typing"><img class="avatar" src="${game.partner.photo}" alt="">
    <div class="bubble"><span class="dots"><span></span><span></span><span></span></span></div></div>`);
  scrollChat();
}
function removeTyping() {
  const t = $("typing");
  if (t) t.remove();
}

// 相手の心の声: 点数の内訳をそのまま見せる（発表のフィードバック「思考を読めると面白い」）
function addCoach(card, result, score, parts, analysis, tips) {
  const rows = parts
    .filter((x) => x.value !== 0 || x.reason.includes("段階"))
    .map((x) => `<li><span class="pt ${x.value > 0 ? "plus" : x.value < 0 ? "minus" : ""}">${x.value > 0 ? "+" : ""}${x.value}</span>${escapeHtml(x.reason)}</li>`)
    .join("");
  const found = analysis
    ? `<p class="found">読み取ったこと: ${analysis.found.map(escapeHtml).join("／")}。「${escapeHtml(analysis.matchedLabel)}」に近い一通として判定</p>`
    : "";
  const tipsHtml = tips.length
    ? `<div class="tips"><p>添削</p><ul>${tips.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul></div>`
    : "";
  $("chat").insertAdjacentHTML("beforeend", `
    <details class="coach" ${game.mode === "hard" || result !== "advance" ? "open" : ""}>
      <summary>${game.partner.name}さんの心の声 → <span class="r-${result}">${RESULT[result].label}</span>（${score}点）</summary>
      ${found}
      <ul>${rows}</ul>
      <p class="lesson">${escapeHtml(card.lesson)}</p>
      ${tipsHtml}
    </details>`);
  scrollChat();
}

// 上級者のヒント: 今の相手・段階でいちばん点が高いカードを教える
function addHint() {
  const p = game.partner;
  const best = CARDS
    .filter((c) => c.base[game.stage] >= 2)
    .map((c) => ({ c, s: evaluate(c, p, game).score }))
    .sort((a, b) => b.s - a.s)[0].c;
  $("chat").insertAdjacentHTML("beforeend", `
    <details class="coach hint" open>
      <summary>ヒント（${STAGES[game.stage]}）</summary>
      <p>${escapeHtml(p.name)}さん（${p.type}）には、いまは「${escapeHtml(best.label)}」が効きそう。</p>
      <p class="found">例: ${escapeHtml(best.text(p))}</p>
      <p class="lesson">${escapeHtml(best.lesson)}</p>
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
  $("chat-status").textContent = game.turn === 0 ? "オンライン" : replySignal(game.heat);
  const short = ["一通目", "話題", "誘う", "日程", "デート確定"]; // 画面が狭いので短い名前で
  $("stages").innerHTML = short.map((s, i) =>
    `<li class="${i < game.stage ? "done" : i === game.stage ? "now" : ""}">${s}</li>`).join("");
  $("heat-fill").style.width = `${game.heat}%`;
  $("heat-num").textContent = game.heat;
  $("turn").textContent = `${game.turn}/${MAX_TURNS}通`;
  $("peek").textContent = `心を読む（あと${game.peeks}回）`;
  $("peek").disabled = game.peeks === 0 || game.peeking;
  $("hint").textContent = `ヒント（あと${game.peeks}回）`;
  $("hint").disabled = game.peeks === 0 || game.peeking;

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
    button.addEventListener("click", () => send(CARDS.find((c) => c.id === button.dataset.id)));
  });
}

// -------------------------------------------------------------
// 終わり: コミュニケーションレベル
// -------------------------------------------------------------
function finish(kind) {
  game.over = true;
  render();
  const titles = {
    win: ["デート確定！", `${game.turn}通で約束までたどり着きました。`],
    block: ["既読スルー…", "熱量が0になり、返信が来なくなりました。"],
    fade: ["自然消滅…", `${MAX_TURNS}通やりとりしても、約束まで進みませんでした。`],
  };
  const [title, sub] = titles[kind];
  const level = computeLevel(game.log, kind === "win");

  $("end").dataset.kind = kind;
  $("end-title").textContent = title;
  $("end-sub").textContent = sub;
  $("rank").textContent = level.rank;
  $("rank-title").textContent = level.title;
  $("rank-score").textContent =
    `${level.score}点・前進率 ${Math.round(level.advanceRate * 100)}%・${game.mode === "hard" ? "上級者モード" : "初心者モード"}`;
  $("skills").innerHTML = Object.entries(level.skills).map(([name, v]) => `
    <div class="skill"><span class="skill-name">${name}</span>
    <span class="skill-track"><span class="skill-fill" style="width:${v}%"></span></span>
    <span class="skill-num">${v}</span></div>`).join("");
  $("tip").textContent = `伸ばすなら「${level.weakest}」: ${level.tip}`;

  // 振り返り（同じカードの学びは1回だけ）
  const seen = new Set();
  $("review").innerHTML = game.log.map((r) => {
    const card = CARDS.find((c) => c.id === r.cardId);
    const lesson = seen.has(card.id) ? "" : `<p>${escapeHtml(card.lesson)}</p>`;
    seen.add(card.id);
    const label = game.mode === "hard"
      ? `「${escapeHtml(r.text.slice(0, 24))}${r.text.length > 24 ? "…" : ""}」`
      : `「${card.label}」`;
    return `<li><span class="r-${r.result}">${RESULT[r.result].label}</span> ${label}${lesson}</li>`;
  }).join("");

  $("composer").hidden = true;
  setTimeout(() => { $("end").hidden = false; $("end").scrollTop = 0; }, 900);
}

// -------------------------------------------------------------
// 小さな道具
// -------------------------------------------------------------
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 文面を HTML として解釈させない（< や & をそのまま文字として出す）
// 上級者モードでは利用者が自由に書くので、これがないと危ない
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// -------------------------------------------------------------
// 操作をつなぐ
// -------------------------------------------------------------
document.querySelectorAll(".seg button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".seg button").forEach((b) => b.classList.remove("is-on"));
    button.classList.add("is-on");
    game.mode = button.dataset.mode;
    renderDeck();
  });
});
$("skip").addEventListener("click", nextProfile);
$("like").addEventListener("click", like);
$("go-chat").addEventListener("click", () => start(PARTNERS[game.deckIndex]));

$("peek").addEventListener("click", () => {
  if (game.peeks === 0 || game.peeking) return;
  game.peeks--;
  game.peeking = true;
  render();
});
$("hint").addEventListener("click", () => {
  if (game.peeks === 0 || game.peeking) return;
  game.peeks--;
  game.peeking = true;
  addHint();
  render();
});

// 上級者: 書いた文を送る
$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("input").value.trim();
  if (!text || game.busy || game.over) return;
  $("input").value = "";
  const analysis = analyzeText(text, game.partner, game);
  send(analysis.card, analysis);
});
$("input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) $("form").requestSubmit();
});

// 初心者: キーボードの 1〜4 でカードを送れる
document.addEventListener("keydown", (event) => {
  if ($("talk").hidden || game.over || game.mode !== "easy") return;
  const index = ["1", "2", "3", "4"].indexOf(event.key);
  if (index !== -1 && game.hand[index]) send(game.hand[index]);
});

$("back").addEventListener("click", () => {
  $("talk").hidden = true;
  $("discover").hidden = false;
});
$("again").addEventListener("click", () => start(game.partner));
$("choose").addEventListener("click", () => {
  $("talk").hidden = true;
  $("discover").hidden = false;
  renderDeck();
});

renderDeck();
