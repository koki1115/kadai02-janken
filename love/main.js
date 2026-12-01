// =============================================================
// main.js — 恋愛シミュの画面を動かすファイル
// 送る文を選ぶ → engine.js で判定 → 相手の返事と心の中を出す
// 終わったら level.js でコミュニケーションレベルを出す
// =============================================================

const game = {
  gender: "f",     // 出会う相手 "f"=女性 / "m"=男性
  deckIndex: 0,    // さがす画面で今見ている相手（絞り込んだ中の番号）
  partner: null,
  stage: 0,        // 今の段階（STAGES の番号）
  heat: 50,        // 相手の熱量（0で既読スルー）。じゃんけんのバトルの体力にあたる
  turn: 0,
  mood: "normal",  // 相手のその日の様子
  hand: [],        // 配られているカード
  log: [],         // [{ cardId, result, score }]
  peeks: 3,        // 「心を読む」の残り回数
  peeking: false,
  clock: 20 * 60 + 30, // トークの時刻（分）。20:30 から始める
  busy: false,
  over: false,
};

const $ = (id) => document.getElementById(id);

// 選んだ性別の相手だけにする
function deck() {
  return PARTNERS.filter((p) => p.gender === game.gender);
}

// -------------------------------------------------------------
// さがす画面（プロフィールのカード）
// -------------------------------------------------------------
function renderDeck() {
  const list = deck();
  const p = list[game.deckIndex];
  const bars = list.map((_, i) => `<span class="${i === game.deckIndex ? "is-on" : ""}"></span>`).join("");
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
}

function nextProfile() {
  game.deckIndex = (game.deckIndex + 1) % deck().length;
  renderDeck();
}

function like() {
  const p = deck()[game.deckIndex];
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
    peeks: 3, peeking: false, clock: 20 * 60 + 30, busy: false, over: false,
  });
  $("match").hidden = true;
  $("discover").hidden = true;
  $("talk").hidden = false;
  $("end").hidden = true;
  $("composer").hidden = false;
  $("chat-avatar").src = partner.photo;
  $("chat-name").innerHTML = `${partner.name}<span class="mbti-s">${partner.type}</span>`;
  $("chat").innerHTML = `<p class="day">今日</p>`;
  addNote(`${partner.name}さんとマッチしました。最初の一通を送りましょう。`);
  nextTurn();
}

function nextTurn() {
  game.hand = dealHand(game.stage);
  game.peeking = false;
  render();
}

// -------------------------------------------------------------
// 1通送る
// -------------------------------------------------------------
async function send(card) {
  if (game.busy || game.over) return;
  game.busy = true;
  $("talk").classList.add("is-sending");

  const p = game.partner;
  const { score, parts } = evaluate(card, p, game);
  const result = judgeMessage(score);
  const stageBefore = game.stage;

  game.clock += 1;
  addBubble("me", card.text(p));

  // 返事までの時間は、熱量が高いほど短い
  const waitMinutes = game.heat >= 70 ? 2 : game.heat >= 40 ? 8 : 25;
  if (result !== "stop") addTyping();
  await wait(result === "stop" ? 1000 : 800);
  removeTyping();

  // 結果を状態に反映する
  game.turn++;
  game.log.push({ cardId: card.id, result, score });
  game.heat = Math.max(0, Math.min(100, game.heat + RESULT[result].heat));
  if (result === "advance") game.stage++;
  game.mood = rollMood();
  markRead();

  if (result === "stop") {
    // 止まったときは、既読のまましばらく返事が来ない
    game.clock += 90;
    addNote(`既読のまま、返事が来ない…（${timeText()}）`, "unread");
  } else {
    game.clock += waitMinutes;
  }
  const reply = replyText(card, result, stageBefore);
  if (reply) addBubble("them", reply);
  addThought(card, result, score, parts);

  // その日の様子は、別の吹き出しでぽろっと出る（読めると次の一通で有利）
  if (game.stage < 4 && result !== "stop" && MOOD_LINES[game.mood]) {
    addBubble("them", MOOD_LINES[game.mood]);
  }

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
  return list[game.turn % list.length]; // null なら返事なし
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

function addNote(text, extraClass = "") {
  $("chat").insertAdjacentHTML("beforeend", `<p class="note ${extraClass}">${escapeHtml(text)}</p>`);
  scrollChat();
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

// 相手の心の中。点数の内訳は「なぜ？」を開いたときだけ出す
// （発表のフィードバック「相手の思考を読めると面白い」から）
function addThought(card, result, score, parts) {
  const rows = parts
    .filter((x) => x.value !== 0 || x.why.includes("段階"))
    .map((x) => `<li><span class="pt ${x.value > 0 ? "plus" : x.value < 0 ? "minus" : ""}">${x.value > 0 ? "+" : ""}${x.value}</span>${escapeHtml(x.why)}</li>`)
    .join("");
  $("chat").insertAdjacentHTML("beforeend", `
    <div class="thought">
      <p class="thought-body"><span class="thought-who">${game.partner.name}の心の中</span>${escapeHtml(innerVoice(card, result, parts))}</p>
      <details class="why">
        <summary><span class="r-${result}">${RESULT[result].label}</span>（${score}点）</summary>
        <div class="why-box">
          <ul>${rows}</ul>
          <p class="lesson">${escapeHtml(card.lesson)}</p>
        </div>
      </details>
    </div>`);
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
    win: ["デート確定！", `${game.turn}通で約束できました。`],
    block: ["既読スルー…", "熱量が0になり、返事が来なくなりました。"],
    fade: ["自然消滅…", `${MAX_TURNS}通やりとりしても、約束まで進みませんでした。`],
  };
  const [title, sub] = titles[kind];
  const level = computeLevel(game.log, kind === "win");

  $("end").dataset.kind = kind;
  $("end-title").textContent = title;
  $("end-sub").textContent = sub;
  $("rank").textContent = level.rank;
  $("rank-title").textContent = level.title;
  $("rank-score").textContent = `${level.score}点・前進した一通 ${Math.round(level.advanceRate * 100)}%`;
  $("skills").innerHTML = Object.entries(level.skills).map(([name, v]) => `
    <div class="skill"><span class="skill-name">${name}</span>
    <span class="skill-track"><span class="skill-fill" style="width:${v}%"></span></span>
    <span class="skill-num">${v}</span></div>`).join("");
  $("tip").textContent = `次に伸ばすなら「${level.weakest}」。${level.tip}`;

  // 振り返り（同じカードのポイントは1回だけ）
  const seen = new Set();
  $("review").innerHTML = game.log.map((r) => {
    const card = CARDS.find((c) => c.id === r.cardId);
    const lesson = seen.has(card.id) ? "" : `<p>${escapeHtml(card.lesson)}</p>`;
    seen.add(card.id);
    return `<li><span class="r-${r.result}">${RESULT[r.result].label}</span> ${card.label}${lesson}</li>`;
  }).join("");

  $("composer").hidden = true;
  setTimeout(() => { $("end").hidden = false; $("end").scrollTop = 0; }, 1200);
}

// -------------------------------------------------------------
// 小さな道具
// -------------------------------------------------------------
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 文面を HTML として解釈させない（< や & をそのまま文字として出す）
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
    game.gender = button.dataset.gender;
    game.deckIndex = 0;
    renderDeck();
  });
});
$("skip").addEventListener("click", nextProfile);
$("like").addEventListener("click", like);
$("go-chat").addEventListener("click", () => start(deck()[game.deckIndex]));

$("peek").addEventListener("click", () => {
  if (game.peeks === 0 || game.peeking) return;
  game.peeks--;
  game.peeking = true;
  render();
});

// キーボードの 1〜4 でカードを送れる
document.addEventListener("keydown", (event) => {
  if ($("talk").hidden || game.over) return;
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
