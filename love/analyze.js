// =============================================================
// analyze.js — 上級者モード: 自由に書いた文を読んで判定にかける
// AI は使っていない。文の特徴（長さ・質問の数・言葉）を正規表現で拾い、
// 「どのカードに近いか」を決めて、初心者モードと同じ evaluate にかける。
// だから、なぜその判定になったかを1つずつ説明できる。
// =============================================================

// 文に含まれていたら、その性質があるとみなす言葉の型（正規表現）
const PATTERNS = {
  line: /LINE|ライン|インスタ|連絡先|電話番号/i,
  dislike: /苦手/,
  likeask: /何(が|か)?(食べ|たべ)たい|好きな(食べ物|料理|お店)/,
  inviteWord: /行きませんか|行きましょう|行こう|ご飯|ごはん|ご一緒|飲みに|飲み行|お茶|会いませんか|会えませんか/,
  vagueWhen: /いつ(が|なら)?(空|あ)い|都合のいい日|空いてる日|いつがいい/,
  dateWord: /[月火水木金土日]曜|[月火水木金土日](?=[・、,と]|の夜|の昼)|\d{1,2}\/\d{1,2}|\d{1,2}日|今週末|来週|再来週/g,
  fixWord: /予約|\d{1,2}時|\d{1,2}:\d{2}/,
  hypo: /もしかして|ひょっとして|ですよね[？?]|じゃないですか[？?]|では[？?]/,
  material: /どのあたり|どの辺|どこで(飲|食)|よく行く|休みの日|空いてる曜日|最寄り|エリア/,
  flattery: /タイプ|運命|天使|かわいすぎ|可愛すぎ|美人|最高すぎ|一目惚れ|！！|!!/,
  praise: /すごい|素敵|すてき|いいですね|いいな|尊敬|かっこいい/,
  joke: /笑|（笑）|w$|ｗ|草|優勝/,
  empathy: /わかります|分かります|たしかに|確かに|そうなんですね|いいですね|ですよね/,
  greeting: /はじめまして|初めまして|よろしくお願いします|こんにちは|こんばんは|よろしく/,
};

// -------------------------------------------------------------
// 文 → { card: 判定に使うカード, found: 見つけた特徴の一覧 }
// -------------------------------------------------------------
function analyzeText(text, partner, game) {
  const t = text.trim();
  const found = [];          // 画面に出す「読み取ったこと」
  const extra = [];          // 追加の加点・減点

  const questions = (t.match(/[？?]/g) || []).length;
  const dates = (t.match(PATTERNS.dateWord) || []).length;
  const mentionsProfile = partner.keywords.some((k) => t.includes(k));
  const goodGuess = partner.guessWords.some((k) => t.includes(k));
  const has = (key) => PATTERNS[key].test(t);

  found.push(`${t.length}文字・質問${questions}つ`);
  if (mentionsProfile) found.push("相手のプロフの言葉に触れている");
  if (dates >= 2) found.push(`日にちの候補が${dates}つ`);

  // どのカードに近いかを、上から順に決める（先に当てはまったものを採る）
  let id;
  if (has("line")) id = "line";
  else if (has("fixWord") && game.stage >= 2) id = "fix";
  else if (has("inviteWord") && dates >= 2) id = "planinvite";
  else if (has("inviteWord") || has("vagueWhen")) id = dates >= 2 ? "planinvite" : "vagueinvite";
  else if (has("dislike")) id = "dislike";
  else if (has("likeask")) id = "likeask";
  else if (questions >= 3) id = "triple";
  else if (t.length > 120 && questions === 0) id = "longself";
  else if (has("flattery")) id = "flattery";
  else if (has("hypo")) id = "hypo";
  else if (has("material")) id = "material";
  else if (mentionsProfile && questions >= 1) id = "profile";
  else if (mentionsProfile && has("praise")) id = "factpraise";
  else if (has("joke")) id = "joke";
  else if (has("empathy") && questions === 0) id = "empathy";
  else if (has("greeting")) id = "greeting";
  else if (questions >= 1) id = "material";  // ふつうの質問は「材料を聞く」寄りとして扱う
  else id = "empathy";                        // 何も聞いていない短い返事は相づち扱い

  const base = CARDS.find((c) => c.id === id);

  // カードの判定に加えて、文そのものの良し悪しを足し引きする
  if (id === "hypo" && goodGuess) extra.push({ value: 1, reason: "仮説が当たっていて、ちゃんと見てくれていると感じた" });
  if (id === "hypo" && !goodGuess) found.push("仮説は外れ（でも聞き方は好印象）");
  if (t.length > 100 && id !== "longself") extra.push({ value: -1, reason: "文が長くて、返すのが少し重い" });
  if (game.lastReplyLength && t.length > game.lastReplyLength * 3 && t.length > 60) {
    extra.push({ value: -1, reason: "相手の文の長さと熱量に合っていない" });
  }
  if (game.stage === 0 && mentionsProfile && id !== "profile") {
    extra.push({ value: 1, reason: "プロフをちゃんと読んでくれている" });
  }

  const card = {
    ...base,
    tags: t.length > 100 ? [...base.tags, "long"] : base.tags,
    text: () => t,
    extra,
    free: true,
  };
  return { card, found, matchedLabel: base.label };
}

// -------------------------------------------------------------
// 添削: 次はこうするとよい、を最大3つ
// -------------------------------------------------------------
function adviceFor(text, analysis, partner, game, stageBefore, result) {
  const t = text.trim();
  const tips = [];
  const id = analysis.card.id;
  const questions = (t.match(/[？?]/g) || []).length;

  if (t.length > 100) tips.push("短くして、相手が答えやすい問いを1つだけにする");
  if (questions >= 3) tips.push("質問は1通に1つ。並べると面接のようになる");
  if (id === "flattery") tips.push("ほめるなら、相手がしていることの事実に触れる");
  if (id === "vagueinvite") tips.push("「いつ空いてる？」ではなく、近い日の候補を2〜3つと場所の案を出す");
  if (id === "likeask") tips.push("「何が食べたい？」より「苦手なものある？」のほうが、こちらが提案できる");
  if (id === "line") tips.push("連絡先は、日時と場所が決まってから");
  if (id === "empathy") tips.push("共感のあとに、会うための材料（よく行く場所・空く曜日など）を1つ聞く");
  if (stageBefore === 0 && !partner.keywords.some((k) => t.includes(k))) {
    tips.push(`最初の一通は、プロフの具体に触れる（例: 「${partner.hook}」の話を聞く）`);
  }

  // この段階でいちばん効くカードを、お手本として出す
  const best = CARDS
    .filter((c) => c.base[stageBefore] >= 2)
    .sort((a, b) => b.base[stageBefore] - a.base[stageBefore])[0];
  if (best && best.id !== id && result !== "advance") tips.push(`この段階のお手本「${best.label}」: ${best.text(partner)}`);

  return tips.slice(0, 3);
}
