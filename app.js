// ============================================================
// イントロクイズ（1人モード）
// YouTube IFrame API で音だけ再生し、早押し→自由入力で回答する。
// オンライン対戦は未実装（スタート画面のボタンは disabled のまま）。
// ============================================================
"use strict";

const INTRO_SECONDS = 10;   // イントロ再生時間
const ANSWER_SECONDS = 20;  // 早押し後の回答制限時間
// 広告待ちの目安：本編は通常60秒以上のフル尺、広告は15秒前後が多い。
// getDuration() が本編らしい長さになるまで10秒タイマーを開始しない。
// ただし Shorts など短い本編もあるため、15秒経っても判定できなければ
// タイマーを開始する（フォールバック）。最大30秒待ってダメなら開始する。
const MAIN_MIN_DURATION = 45; // 秒。本編とみなす最小の動画長
// 広告が2本連続（アドポッド）で流れることがあるため、待ち時間は長めに取る。
// 1本15秒の広告が2本なら30秒、スキップ不可の長い広告が混ざっても60秒あれば
// たいてい本編にたどり着く。フォールバックも30秒に延ばした（15秒だと
// 2本目の広告の再生中にイントロタイマーが始まってしまうため）。
const AD_WAIT_FALLBACK_MS = 30000;
const AD_WAIT_MAX_MS = 60000;
// 最大待ち時間を過ぎても、直近に再生・読み込みの動きがあればエラーにしない。
// 広告1本目と2本目の合間は一瞬だけ再生状態でなくなるため、その瞬間だけを
// 見てエラーにすると、広告がまだ続いているのに止まってしまう。
// この時間だけ何の動きもなければ「本当に再生されていない」とみなす。
const AD_WAIT_IDLE_ERROR_MS = 10000;
const AD_WAIT_HARD_MAX_MS = 120000; // これ以上は待たない（再生中なら開始、そうでなければエラー）
const AD_WAIT_POLL_MS = 100; // 広告待ちの確認間隔。スキップ直後に本編の最初の画面が
// 操作バーに一瞬映らないよう、短めにしている。
const ERROR_AUTO_ADVANCE_MS = 3000; // 再生エラー時に自動で次の問題へ進むまでの時間
const PLAYBACK_WATCHDOG_MS = 8000;  // 再生開始を待つ時間。これを過ぎても再生状態にならなければエラーを出す
const PLAYBACK_WATCHDOG_RECHECK_MS = 5000; // ウォッチドッグの再確認間隔
const PLAYBACK_WATCHDOG_RECHECKS = 4; // 再確認の回数（8秒 + 5秒×4回 = 最大28秒まで様子を見る）
// YouTubeプレイヤーの読み込みを待つ時間。以前は5秒で、遅い回線・初回読み込みでは
// プレイヤーが間に合わず「読み込めませんでした」になって頻発していた。20秒まで待つ。
const PLAYER_READY_TIMEOUT_MS = 20000;
const API_LOAD_CHECK_MS = 10000;   // iframe_api の読み込み確認間隔
const API_LOAD_MAX_RETRIES = 2;    // iframe_api の再読み込み回数
const BASE_MAX = 1000;      // 早押し得点の最大（0秒で押したとき）
const BASE_MIN = 100;       // 早押し得点の最小（10秒ぎりぎりで押したとき）
const STREAK_BONUS_PER = 100; // 連続正解ボーナス（2連勝で+100、3連勝で+200…）

// ---------- 画面要素 ----------
const $ = (id) => document.getElementById(id);
const screens = { start: $("screen-start"), quiz: $("screen-quiz"), result: $("screen-result") };

// ---------- ゲーム状態 ----------
let player = null;          // YT.Player
let playerReady = false;
let playerErrorForCurrent = false;
let playerNotReadyError = false; // 直近のエラーが「プレイヤー未準備」によるものか（準備できたら自動復帰する）
let playerLoadGaveUp = false;    // iframe_api の再読み込みを諦めたか（スタートボタンは押せるようにする）
let apiLoadRetries = 0;          // iframe_api の再読み込み回数
let game = null;            // { songs, spares, index, score, streak, bestStreak, results, skipped, total }
let phase = "idle";         // idle | listen | answer | feedback | result | skipping
let timerId = null;
let waitId = null;          // 広告待ちのポーリング用
let questionToken = 0;      // 古いポーリングが別問題に影響しないための通し番号
let introStarted = false;   // 10秒タイマーが開始済みか
let adSeenShortDuration = false; // この問題で広告らしい短い動画長を見たか（本編の画面が
// 操作バーに映るのを防ぐための判定に使う）
let adStripHidden = false;  // この問題で操作バーの表示を早めに隠し済みか
let errorAdvanceId = null;  // 再生エラー時の自動送り用タイマー
let playbackWatchdogId = null; // 再生開始の監視用タイマー
let phaseEndAt = 0;
let phaseDurationMs = 0;
let buzzAtMs = 0;           // イントロ開始からの早押しまでの時間(ms)
let selectedCount = 10;
let selectedMode = "preset"; // preset | custom
let selectedPresetId = "jpop"; // jpop | gakumas

// 選択中のプリセット（PRESETS が無い古い playlists.js でも動くようフォールバックあり）
function getSelectedPreset() {
  if (typeof PRESETS !== "undefined" && Array.isArray(PRESETS)) {
    return PRESETS.find((p) => p.id === selectedPresetId) || PRESETS[0];
  }
  return { id: "jpop", name: "プリセット", description: "", songs: (typeof PRESET_PLAYLIST !== "undefined" ? PRESET_PLAYLIST : []) };
}

// ---------- 画面切り替え ----------
function showScreen(name) {
  Object.values(screens).forEach((el) => el.classList.add("hidden"));
  screens[name].classList.remove("hidden");
}

// ---------- 正規化（表記ゆれ判定） ----------
// ひらがな・カタカナ同一視、全角→半角、大文字→小文字、スペース・句読点除去
function normalizeTitle(text) {
  if (!text) return "";
  let s = text.normalize("NFKC"); // 全角英数字・全角スペースを半角に
  s = s.toLowerCase();
  // カタカナ → ひらがな（ァ〜ヶ、ヴ、ヵ・ヮ など）
  s = s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  // 長音「ー」は「う/お」への変換が曖昧なため、比較時は除去する
  // （例：「レモン」「レーモン」のような表記ゆれを吸収する。ただし
  //  「コー」と「コ」の区別がつかなくなる点は許容する）
  s = s.replace(/[ー‐―]/g, "");
  // スペース・句読点・記号類を除去
  s = s.replace(/[\s　・･.,、。，．!！?？'’"“”()（）\[\]{}「」『』\-－〜~:：;；\/\\|]/g, "");
  // 濁点・半濁点のついた仮名を分解して比較しやすくする
  s = s.normalize("NFD").replace(/[\u3099\u309A]/g, "");
  return s;
}

function isCorrect(answer, song) {
  const a = normalizeTitle(answer);
  if (a.length === 0) return false;
  // 曲名そのもの、ひらがな読み、別表記のいずれかと一致すれば正解
  const candidates = [song.title, song.reading].concat(song.aliases || []);
  return candidates.some((c) => c && normalizeTitle(c) === a);
}

// ---------- 得点 ----------
// 早押し得点 = 100 + round(900 × (1 − 早押しまでの秒数 / 10))
//   0.0秒で押す → 1000点、5.0秒 → 550点、10.0秒 → 100点
// 連続正解ボーナス = (連続正解数 − 1) × 100
//   2連勝 → +100、3連勝 → +200、4連勝 → +300…
function calcScore(buzzSeconds, newStreak) {
  const clamped = Math.max(0, Math.min(INTRO_SECONDS, buzzSeconds));
  const base = BASE_MIN + Math.round((BASE_MAX - BASE_MIN) * (1 - clamped / INTRO_SECONDS));
  const streakBonus = newStreak >= 2 ? (newStreak - 1) * STREAK_BONUS_PER : 0;
  return { base, streakBonus, total: base + streakBonus };
}

// ---------- ユーティリティ ----------
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function extractVideoId(text) {
  // youtu.be/ID / watch?v=ID / /embed/ID / /shorts/ID / 生のID
  const m = text.match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|watch\?[^ ]*v=)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(text.trim())) return text.trim();
  return null;
}

// ---------- カスタムプレイリスト（URLだけの行もOK。タイトルはoEmbedで取得） ----------
// タイトル取得のキャッシュ：videoId -> { title, artist, aliases }
const customTitleCache = new Map();
let customResolveTimer = null;

function customEntries(rawText) {
  const entries = [];
  rawText.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const parts = trimmed.split(/\s+/);
    const videoId = extractVideoId(parts[0]);
    if (!videoId) return;
    const titleOverride = parts.slice(1).join(" ").trim() || null;
    entries.push({ videoId, titleOverride });
  });
  return entries;
}

// oEmbedのタイトルは「アーティスト - 曲名【OFFICIAL MUSIC VIDEO】」のような
// 形が多いので、曲名だけを抜き出す（ヒューリスティック）。
// 例：
//   'YOASOBI「夜に駆ける」 Official Music Video' → '夜に駆ける'
//   '米津玄師  Kenshi Yonezu  - Lemon' → 'Lemon'
//   'Official髭男dism - Pretender［Official Video］' → 'Pretender'
//   'LiSA 『紅蓮華』 -MUSiC CLiP YouTube EDIT ver.-' → '紅蓮華'
function cleanOEmbedTitle(rawTitle) {
  if (!rawTitle) return "";
  let t = String(rawTitle).trim();
  // 「」『」で囲まれた部分があれば、それが曲名のことが多い
  const quoted = t.match(/「([^」]+)」|『([^』]+)』/);
  if (quoted) return (quoted[1] || quoted[2]).trim();
  // "曲名 / アーティスト" の形なら前半が曲名
  if (t.includes(" / ")) t = t.split(" / ")[0].trim();
  // "アーティスト - 曲名" の形なら区切りの後ろが曲名
  if (t.includes(" - ")) t = t.split(" - ").slice(1).join(" - ").trim();
  if (t.includes(" – ")) t = t.split(" – ").slice(1).join(" – ").trim();
  if (t.includes(" — ")) t = t.split(" — ").slice(1).join(" — ").trim();
  // 末尾の 【...】［...］(...) や " -MUSiC CLiP..."「： MUSIC VIDEO」などを除去
  t = t.replace(/\s*[【［\[][^】］\]]*[】］\]]\s*$/g, "");
  t = t.replace(/\s*\([^)]*\)\s*$/g, "");
  t = t.replace(/\s*[-–—:：]\s*(MUSiC CLiP|MUSIC VIDEO|Official Video|Official Music Video|YouTube EDIT ver\.?).*$/i, "");
  t = t.replace(/\s*(MUSiC CLiP|MUSIC VIDEO|Official Video|Official Music Video)\s*$/i, "");
  return t.trim();
}

async function fetchOEmbedTitle(videoId) {
  try {
    const url = "https://www.youtube.com/oembed?url=" +
      encodeURIComponent("https://www.youtube.com/watch?v=" + videoId) + "&format=json";
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.title) return null;
    const title = cleanOEmbedTitle(data.title);
    return { title: title || data.title, artist: data.author_name || "—", rawTitle: data.title };
  } catch (_) {
    return null;
  }
}

// 曲名のないカスタム曲のタイトルを、YouTube oEmbed（APIキー不要）で取得する。
// 取得できなければ仮タイトルで出題できるようにしておく。
async function resolveCustomTitles() {
  const entries = customEntries($("custom-input").value);
  const pending = entries.filter((e) => !e.titleOverride && !customTitleCache.has(e.videoId));
  if (pending.length === 0) return;
  const results = await Promise.all(pending.map(async (e) => {
    const info = await fetchOEmbedTitle(e.videoId);
    return { videoId: e.videoId, info };
  }));
  results.forEach(({ videoId, info }) => {
    if (info) {
      // 生のタイトルも別表記として残し、フルタイトルでの回答も正解にする
      customTitleCache.set(videoId, { title: info.title, artist: info.artist, aliases: [info.rawTitle] });
    } else {
      customTitleCache.set(videoId, { title: `YouTube動画（${videoId}）`, artist: "—", aliases: [] });
    }
  });
  updateStartInfo();
}

function scheduleCustomTitleResolve() {
  if (customResolveTimer !== null) clearTimeout(customResolveTimer);
  customResolveTimer = setTimeout(() => { resolveCustomTitles(); }, 600);
}

// ---------- YouTubeプレイリストURLの読み込み（IFrame API のみ・APIキー不要） ----------
// プレイリストURLから list= ID を抜き出し、player.cuePlaylist() で
// プレイリストを読み込ませてから player.getPlaylist() で動画ID一覧を取る。
// cuePlaylist は再生せずに読み込むだけなので、広告や音は流れない。
// タイトルは oEmbed で取得する（既存のカスタム曲と同じ仕組み・キャッシュ共有）。
let playlistVideoIds = [];      // 読み込んだプレイリストの動画ID一覧（重複なし）
let playlistLoadedId = "";      // 読み込み済みのプレイリストID
let playlistLoadingId = "";     // 読み込み中のプレイリストID
let playlistLoadError = "";     // 読み込み失敗時のメッセージ
let playlistLoadToken = 0;      // 途中で別のURLに変わった読み込みを無効化する通し番号
let playlistLoadTimer = null;   // 入力時のデバウンス用
let playlistLoading = false;

function extractPlaylistId(text) {
  if (!text) return null;
  const t = text.trim();
  const m = t.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  // youtube.com/playlist/PLxxxx のような形や、IDそのもの
  const m2 = t.match(/playlist\/([A-Za-z0-9_-]+)/);
  if (m2) return m2[1];
  if (/^(PL|OL|UU|RD|FL)[A-Za-z0-9_-]{10,}$/.test(t)) return t;
  return null;
}

// 指定した動画IDのタイトルを、最大5件ずつ並行してoEmbedで取得してキャッシュする。
// 取得できなかったものは、ゲーム開始時に仮タイトルで出題する（ここでは失敗を無視する）。
async function resolvePlaylistTitles(videoIds, onProgress) {
  const missing = videoIds.filter((id) => !customTitleCache.has(id));
  for (let i = 0; i < missing.length; i += 5) {
    const batch = missing.slice(i, i + 5);
    await Promise.all(batch.map(async (videoId) => {
      const info = await fetchOEmbedTitle(videoId);
      if (info) {
        customTitleCache.set(videoId, { title: info.title, artist: info.artist, aliases: [info.rawTitle] });
      }
    }));
    if (onProgress) onProgress(Math.min(i + 5, missing.length), missing.length);
  }
}

// oEmbedで取得済みのタイトルを曲に反映する（未取得なら何もしない）。
function applyCachedTitle(song) {
  if (!song || !song.needsTitle) return;
  const cached = customTitleCache.get(song.videoId);
  if (cached) {
    song.title = cached.title;
    song.artist = cached.artist;
    song.aliases = cached.aliases || [];
    song.needsTitle = false;
  }
}

function buildPlaylistSongs(videoIds) {
  return videoIds.map((videoId) => {
    const cached = customTitleCache.get(videoId);
    return {
      title: cached ? cached.title : `YouTube動画（${videoId}）`,
      artist: cached ? cached.artist : "—",
      videoId,
      aliases: cached ? cached.aliases : [],
      needsTitle: !cached,
    };
  });
}

// 動画URLを1つずつ貼った曲と、プレイリストURLから読んだ曲を合わせた
// カスタムモードの出題候補。重複する動画IDは、曲名を指定した
// 「URL 曲名」の方を優先する。
function getCustomPool() {
  const manual = parseCustomList($("custom-input").value).songs;
  const seen = new Set(manual.map((s) => s.videoId));
  const fromPlaylist = buildPlaylistSongs(playlistVideoIds).filter((s) => !seen.has(s.videoId));
  return manual.concat(fromPlaylist);
}

function updatePlaylistLoadStatus(progressText) {
  const el = $("playlist-load-status");
  if (!el) return;
  if (progressText) { el.textContent = progressText; return; }
  if (playlistLoadError) { el.textContent = "⚠️ " + playlistLoadError; return; }
  if (playlistLoading) { el.textContent = "プレイリストを読み込んでいます…"; return; }
  if (playlistVideoIds.length > 0) {
    el.textContent = `プレイリスト：${playlistVideoIds.length}曲 読み取れました。`;
    return;
  }
  el.textContent = "";
}

async function loadPlaylistById(playlistId) {
  const token = ++playlistLoadToken;
  playlistLoading = true;
  playlistLoadingId = playlistId;
  playlistLoadError = "";
  updatePlaylistLoadStatus("プレイリストを読み込んでいます…");
  updateStartInfo();
  // プレイヤーの準備を待つ（cuePlaylist / getPlaylist に必要）
  const ready = await waitForPlayerReady();
  if (token !== playlistLoadToken) return;
  if (!ready) {
    playlistLoading = false;
    playlistLoadingId = "";
    playlistLoadError = "YouTubeプレイヤーの読み込みに時間がかかっています。少し待ってから「プレイリストを読み込む」を押してください。";
    updatePlaylistLoadStatus();
    updateStartInfo();
    return;
  }
  try {
    // 再生せずに読み込むだけ（広告・音は流れない）
    player.cuePlaylist({ listType: "playlist", list: playlistId });
  } catch (_) {
    playlistLoading = false;
    playlistLoadingId = "";
    playlistLoadError = "プレイリストを読み込めませんでした。URL・IDを確認してください。";
    updatePlaylistLoadStatus();
    updateStartInfo();
    return;
  }
  // getPlaylist() が動画ID一覧を返すまで待つ
  const ids = await new Promise((resolve) => {
    const start = Date.now();
    const iv = setInterval(() => {
      let list = null;
      try { list = player.getPlaylist(); } catch (_) { list = null; }
      if (Array.isArray(list) && list.length > 0) { clearInterval(iv); resolve(list); }
      else if (Date.now() - start > 10000) { clearInterval(iv); resolve(null); }
    }, 300);
  });
  if (token !== playlistLoadToken) return;
  const unique = Array.isArray(ids)
    ? [...new Set(ids.filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id)))]
    : [];
  if (unique.length === 0) {
    playlistLoading = false;
    playlistLoadingId = "";
    playlistLoadError = "プレイリストを読み込めませんでした。非公開・削除されたプレイリストか、URL・IDを確認してください。";
    updatePlaylistLoadStatus();
    updateStartInfo();
    return;
  }
  playlistVideoIds = unique;
  playlistLoadedId = playlistId;
  playlistLoading = false;
  playlistLoadingId = "";
  updatePlaylistLoadStatus();
  updateStartInfo();
  // 先頭30曲のタイトルを裏で取得しておく（開始時の待ち時間を短くするため）
  resolvePlaylistTitles(unique.slice(0, 30)).then(() => {
    if (token === playlistLoadToken) updateStartInfo();
  });
}

function schedulePlaylistLoad() {
  if (playlistLoadTimer !== null) clearTimeout(playlistLoadTimer);
  playlistLoadTimer = setTimeout(() => {
    const id = extractPlaylistId($("playlist-url").value);
    if (!id) {
      // URLが消されたら読み込み済みプレイリストも破棄する
      if ($("playlist-url").value.trim() === "") {
        playlistVideoIds = [];
        playlistLoadedId = "";
        playlistLoadError = "";
        playlistLoadToken += 1;
        updatePlaylistLoadStatus();
        updateStartInfo();
      }
      return;
    }
    if (id === playlistLoadedId || (playlistLoading && id === playlistLoadingId)) return;
    loadPlaylistById(id);
  }, 800);
}

function parseCustomList(rawText) {
  // 1行 = "URL" または "URL 曲名"。URLだけの行も出題する。
  // 曲名がない行は、oEmbedで取得したタイトル（未取得なら仮タイトル）を使う。
  const songs = [];
  const skipped = [];
  rawText.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const parts = trimmed.split(/\s+/);
    const videoId = extractVideoId(parts[0]);
    if (!videoId) { skipped.push(trimmed); return; }
    const title = parts.slice(1).join(" ").trim();
    if (title) {
      // ユーザーが書いた曲名が最優先
      songs.push({ title, artist: "—", videoId });
    } else {
      const cached = customTitleCache.get(videoId);
      songs.push({
        title: cached ? cached.title : `YouTube動画（${videoId}）`,
        artist: cached ? cached.artist : "—",
        videoId,
        aliases: cached ? cached.aliases : [],
        needsTitle: !cached,
      });
    }
  });
  return { songs, skipped };
}

// ---------- スタート画面の状態表示 ----------
// プリセット選択ボタンの表示を選択状態と一致させる。
// （ボタン側の aria-pressed と selectedPresetId がずれたままにならないようにする）
function syncPresetButtons() {
  document.querySelectorAll(".preset-btn").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.preset === selectedPresetId));
  });
}

function updateStartInfo() {
  syncPresetButtons();
  const preset = getSelectedPreset();
  const presetCount = preset.songs.length;
  $("preset-summary").innerHTML =
    `${escapeHtml(preset.name)}：<strong>${presetCount}曲</strong> です${preset.description ? `（${escapeHtml(preset.description)}）` : ""}。`;
  const custom = parseCustomList($("custom-input").value);
  const customSongs = getCustomPool();
  const pendingTitles = customSongs.filter((s) => s.needsTitle).length;
  let customMsg = customSongs.length > 0
    ? `自分で作るリスト：<strong>${customSongs.length}曲</strong> 読み取れました。`
    : "自分で作るリスト：まだ曲がありません。プレイリストのURLを貼るか、上の欄に動画URLを貼ってください。";
  if (pendingTitles > 0) {
    customMsg += `（タイトル取得中：${pendingTitles}曲。しばらくすると曲名が表示されます）`;
  }
  if (custom.skipped.length > 0) {
    customMsg += `<br>読み取れなかった行：${custom.skipped.length}件（URLか曲名を確認してください）。`;
  }
  if (playlistVideoIds.length > 0) {
    customMsg += `<br>プレイリスト：<strong>${playlistVideoIds.length}曲</strong> 読み取れました。`;
  }
  if (playlistLoadError) {
    customMsg += `<br>⚠️ ${playlistLoadError}`;
  }
  $("custom-summary").innerHTML = customMsg;

  const pool = selectedMode === "preset" ? presetCount : customSongs.length;
  const actual = Math.min(selectedCount, pool);
  let note = pool === 0
    ? "曲が0曲のため、まだスタートできません。"
    : actual < selectedCount
      ? `曲が${pool}曲しかないため、今回は${actual}問になります。`
      : `${actual}問で遊びます。`;
  if (!playerReady && !playerLoadGaveUp) {
    note += "（YouTubeプレイヤーを読み込み中です。準備ができたらスタートできます）";
  }
  $("count-note").textContent = note;
  // プレイヤーがまだ準備できていない間はスタートできないようにする。
  // （準備前に始めると、1問目で読み込み待ちのエラーになりやすい）
  // 読み込みの再試行を諦めた場合は、押せるようにする（押した先で読み込み待ち＋エラー表示になる）。
  $("start-btn").disabled = pool === 0 || (!playerReady && !playerLoadGaveUp);
  $("start-btn").textContent = (playerReady || playerLoadGaveUp) ? "▶ ゲームスタート" : "準備中…";
}

// ---------- YouTubeプレイヤー ----------
// プレイヤーが準備できるまで待つ。準備できれば true、タイムアウトすれば false。
function waitForPlayerReady() {
  return new Promise((resolve) => {
    if (player && playerReady) return resolve(true);
    const start = Date.now();
    const iv = setInterval(() => {
      if (player && playerReady) { clearInterval(iv); resolve(true); }
      else if (Date.now() - start > PLAYER_READY_TIMEOUT_MS) { clearInterval(iv); resolve(false); }
    }, 200);
  });
}

// iframe_api の読み込み失敗（ネットワークの一時的な問題など）に備える。
// YT が使えないまま一定時間経ったら、スクリプトを再読み込みする（最大2回）。
// 再読み込みしてもダメなら諦めて、スタートボタンは押せるようにする。
function ensureApiLoaded() {
  if (player || (typeof YT !== "undefined" && YT.Player)) return;
  if (apiLoadRetries >= API_LOAD_MAX_RETRIES) {
    playerLoadGaveUp = true;
    updateStartInfo();
    return;
  }
  apiLoadRetries += 1;
  const s = document.createElement("script");
  s.src = "https://www.youtube.com/iframe_api";
  s.async = true;
  document.head.appendChild(s);
  setTimeout(ensureApiLoaded, API_LOAD_CHECK_MS);
}
setTimeout(ensureApiLoaded, API_LOAD_CHECK_MS);

function onYouTubeIframeAPIReady() {
  // APIスクリプトの再読み込みなどでコールバックが2回呼ばれることがある。
  // プレイヤーは1つだけ作る。
  if (player) return;
  // プレイヤーは 640x360 で作る。YouTubeの仕様で、埋め込みプレイヤーは
  // 200px × 200px 以上のビューポートが必須で、1x1 では再生エラーになる。
  // 画面には出さない（CSSで画面外に置く）。controls:1 にしないと操作バー
  // と広告の「スキップ」ボタン自体が存在しないので、広告待ちの間だけ
  // 下の操作バー部分を切り取って表示する。
  player = new YT.Player("yt-player", {
    width: 640,
    height: 360,
    playerVars: { playsinline: 1, rel: 0, controls: 1, disablekb: 1, fs: 0, modestbranding: 1 },
    events: {
      onReady: () => {
        playerReady = true;
        playerLoadGaveUp = false;
        try { player.unMute(); player.setVolume(100); } catch (_) { /* ignore */ }
        updateStartInfo(); // スタートボタンを有効にする
        // 「プレイヤーが読み込めない」エラーで止まっていたら、準備できたので自動で再開する。
        // （エラー表示のまま放置しなくてよいようにする）
        if (phase === "error" && playerNotReadyError && game) {
          playerNotReadyError = false;
          $("player-error").classList.add("hidden");
          startQuestion();
        }
      },
      onStateChange: (e) => {
        // 再生が始まらない・エラー状態の検出は onError とタイマー側で行う
        if (e.data === YT.PlayerState.ENDED && phase === "listen") {
          // 動画が10秒未満で終わってしまった場合などは、残り時間を待たずに不正解扱いにはしない。
          // タイマーが10秒で切れるまで待つ。
        }
        // 広告をスキップした直後など、状態が変わったタイミングでも操作バーを隠す。
        // 本編の読み込みが始まる（BUFFERING / CUED）と同時に隠すことで、
        // 本編の最初の画面が操作バーに一瞬映るのを防ぐ。
        // ※ maybeHideStripForMain() はこの問題で広告を一度でも見た場合に
        // だけ隠す（前の問題の長い動画長が残っている状態では隠さない）。
        if ((e.data === YT.PlayerState.BUFFERING || e.data === YT.PlayerState.CUED)
          && phase === "listen" && !introStarted) {
          maybeHideStripForMain();
        }
      },
      onError: (e) => {
        // 埋め込み禁止・削除・非公開などの動画。広告待ちのポーリングを止め、
        // エラーを出して自動で次の問題へ進む（ゲームが止まったままにならないようにする）。
        if (phase === "listen" || phase === "answer") {
          playerErrorForCurrent = true;
          handlePlayerError(e && e.data);
        }
      },
    },
  });
}
// index.html の iframe_api より先に定義したコールバックが既に呼ばれていた
// （APIの読み込みが app.js より先に終わった場合）か、YT が既に使える場合は、
// コールバックを待たずにすぐプレイヤーを作る。そうでなければコールバックに登録する。
if (window.__ytApiReadyFired || (typeof YT !== "undefined" && YT.Player)) {
  onYouTubeIframeAPIReady();
} else {
  window.onYouTubeIframeAPIReady = onYouTubeIframeAPIReady;
}

function stopPlayback() {
  try { if (player && playerReady) player.pauseVideo(); } catch (_) { /* ignore */ }
}

function clearErrorAdvance() {
  if (errorAdvanceId !== null) { clearTimeout(errorAdvanceId); errorAdvanceId = null; }
}

function clearPlaybackWatchdog() {
  if (playbackWatchdogId !== null) { clearTimeout(playbackWatchdogId); playbackWatchdogId = null; }
}

// 再生できない状態をユーザーに伝え、ゲームが止まったままにならないようにする。
// onError（確定的な失敗）のときは数秒後に自動で次の問題へ進む。
// ウォッチドッグ（再生が始まらない）のときは自動では進まず、
// 「もう一度再生する」か「スキップ」をユーザーに選んでもらう。
function showPlaybackError(message, { autoAdvance = false } = {}) {
  clearErrorAdvance();
  clearPlaybackWatchdog();
  questionToken += 1; // 広告待ちのポーリングを無効化する（古いcheckが動かないようにする）
  stopTimer();
  clearAdWait();
  stopPlayback();
  phase = "error";
  $("player-error-detail").textContent = message;
  $("player-error").classList.remove("hidden");
  $("phase-listen").classList.add("hidden");
  $("phase-answer").classList.add("hidden");
  $("timer-label").textContent = "再生できませんでした";
  $("timer-sec").textContent = "—";
  $("timer-fill").style.width = "0%";
  if (autoAdvance) {
    let remain = Math.ceil(ERROR_AUTO_ADVANCE_MS / 1000);
    const cd = $("player-error-countdown");
    cd.textContent = `${remain}秒後に次の問題へ進みます。`;
    const tick = () => {
      remain -= 1;
      if (remain <= 0) { clearErrorAdvance(); skipCurrentQuestion(); return; }
      cd.textContent = `${remain}秒後に次の問題へ進みます。`;
      errorAdvanceId = setTimeout(tick, 1000);
    };
    errorAdvanceId = setTimeout(tick, 1000);
  } else {
    $("player-error-countdown").textContent = "";
  }
}

function handlePlayerError(code) {
  const messages = {
    2: "動画IDが正しくありません。",
    5: "HTML5プレイヤーで再生できませんでした。",
    100: "動画が見つかりません（削除・非公開の可能性があります）。",
    101: "この動画は埋め込み再生が許可されていません。",
    150: "この動画は埋め込み再生が許可されていません。",
    153: "プレイヤーを読み込めませんでした。",
  };
  const detail = messages[code] || "この動画を再生できませんでした。";
  showPlaybackError(detail + "次の問題へ進みます。", { autoAdvance: true });
}

function clearAdWait() {
  if (waitId !== null) { clearInterval(waitId); waitId = null; }
  // 広告待ちが終わる（本編開始 / 早押し / スキップ / エラー）ときは、
  // 操作バーの切り取り表示も必ずやめて、プレイヤーを画面外の隠し状態に戻す。
  setAdControlsVisible(false);
}

// 広告待ちの間だけ、プレイヤーの下の操作バー部分を切り取って表示する。
// あくまで表示の切り替えだけで、iframe の中身には触らない。
// プログラムから広告の「スキップ」ボタンを押す機能はない（API がない）ため、
// ユーザーが自分で YouTube のスキップボタンを押すための表示である。
function setAdControlsVisible(visible) {
  const wrap = $("player-wrap");
  if (wrap) wrap.classList.toggle("show-ad-controls", visible);
}

// 現在の動画の長さ（秒）。広告再生中は広告の長さ、本編の読み込みが始まると
// 本編の長さを返す。読み込めていないときは 0 を返す。
function getVideoDuration() {
  try {
    if (!player || !playerReady) return 0;
    const d = player.getDuration();
    return typeof d === "number" && isFinite(d) ? d : 0;
  } catch (_) {
    return 0;
  }
}

// 広告が終わって本編の読み込みが始まったら、操作バーの表示をすぐに隠す。
// 10秒タイマーの開始（再生開始の確認）は別で、ここでは表示だけを隠す。
// スキップを押した直後はプレイヤーが BUFFERING になり、本編が PLAYING になる
// まで少し間がある。その間に操作バーが表示されたままだと本編の最初の画面が
// 一瞬映って曲が分かってしまうため、動画の長さが本編らしい長さになった
// 時点（＝本編の読み込みが始まった時点）で隠す。
// 【重要】この問題で広告らしい短い動画長を一度でも見た場合だけ隠す。
// 問題の開始直後は getDuration() が前の問題（またはプリロードで cue した
// 次の曲）の長い動画長を返し続けることがあり、長い動画長だけを見て隠すと
// 広告の再生中にストリップが消えてスキップボタンが押せなくなる（v9 の
// 回帰バグ）。そのため force のような迂回は設けない。広告が流れない問題
// ではこの関数は何もせず、ストリップはイントロ開始時の clearAdWait() で
// 従来通り隠れる。
function maybeHideStripForMain() {
  if (adStripHidden || !adSeenShortDuration) return;
  if (getVideoDuration() >= MAIN_MIN_DURATION) {
    adStripHidden = true;
    setAdControlsVisible(false);
  }
}

// 本編が流れているかの目安：再生中で、動画の長さが本編らしい長さであること。
// 広告再生中は getDuration() が広告の長さ（多くは15秒以下）を返すため、
// 本編（プリセットは全曲フル尺）と区別できる。ただし YouTube 側の仕様に
// 依存する目安であり、100%の保証はない。
function isMainContentPlaying() {
  try {
    if (!player || !playerReady) return false;
    if (player.getPlayerState() !== YT.PlayerState.PLAYING) return false;
    const duration = player.getDuration();
    return typeof duration === "number" && duration >= MAIN_MIN_DURATION;
  } catch (_) {
    return false;
  }
}

// 広告が終わって本編が始まるのを待ってから、10秒タイマーを開始する。
// フォールバック：30秒経っても本編と判定できなければ開始する
// （短い本編・Shorts などへの配慮。2本目の広告の再生中に始まらないよう
// 30秒に延ばしてある）。最大60秒まで待つが、広告が2本続く場合など
// 再生・読み込みの動きがある間はエラーにせず、動きが10秒以上止まった
// ときだけ「再生が始まりませんでした」とする。
function waitForMainContent(onReady) {
  clearAdWait();
  const token = questionToken;
  const startedAt = Date.now();
  let lastActiveAt = Date.now(); // 最後に PLAYING / BUFFERING を確認した時刻
  adSeenShortDuration = false;
  adStripHidden = false;
  $("ad-wait").classList.remove("hidden");
  // 広告待ちの間だけ、プレイヤーの下の操作バーを切り取って表示する。
  // ユーザーが YouTube の「スキップ」ボタンを自分で押せるようにするため。
  // 本編の読み込みが始まったら maybeHideStripForMain() で先に隠す。
  // 本編が始まったら clearAdWait() で隠し状態に戻る。
  setAdControlsVisible(true);
  $("buzzer-btn").disabled = true;
  $("timer-label").textContent = "広告が流れています…";
  $("timer-sec").textContent = "待機中";
  $("timer-fill").style.width = "100%";
  const check = () => {
    if (token !== questionToken || phase !== "listen") { clearAdWait(); return; }
    const elapsed = Date.now() - startedAt;
    let playing = false;
    let state = null;
    try {
      state = player && playerReady ? player.getPlayerState() : null;
      playing = state === YT.PlayerState.PLAYING;
    } catch (_) { /* ignore */ }
    // 再生中・読み込み中なら「まだ何かが動いている」とみなす。
    // 広告1本目と2本目の合間は一瞬だけ再生状態でなくなるが、その間も
    // lastActiveAt は直近のままなので、すぐエラーにはならない。
    if (playing || state === YT.PlayerState.BUFFERING) lastActiveAt = Date.now();
    // 広告らしい短い動画長を見たか記録する（操作バーを早めに隠す判定用）。
    const duration = getVideoDuration();
    if (duration > 0 && duration < MAIN_MIN_DURATION) adSeenShortDuration = true;
    // 本編の読み込みが始まったら、再生開始を待たずに操作バーだけ先に隠す。
    // （スキップ直後に本編の最初の画面が一瞬映るのを防ぐ）
    // ※広告を一度でも見た場合だけ隠す（maybeHideStripForMain 内で判定）。
    // 問題開始直後は前の問題の長い動画長が残っているため、長い動画長だけ
    // では隠さない（広告中にストリップが消える v9 の回帰バグの原因）。
    maybeHideStripForMain();
    // 本編と判定できた、またはフォールバック時間まで再生が続いた
    if (isMainContentPlaying() || (elapsed >= AD_WAIT_FALLBACK_MS && playing)) {
      clearAdWait();
      $("ad-wait").classList.add("hidden");
      onReady();
    } else if (elapsed >= AD_WAIT_MAX_MS) {
      // 最大待ち時間を過ぎた。再生中なら（長い広告や短い本編として）開始する。
      // 再生が始まっていない場合も、直近に動きがあれば広告がまだ続いている
      // 可能性があるので、動きが止まってから10秒以上経つまでは待ち続ける。
      // それでも動きがなければ、黙ってイントロタイマーを始めずエラーを出す。
      if (playing) {
        clearAdWait();
        $("ad-wait").classList.add("hidden");
        onReady();
      } else if (elapsed >= AD_WAIT_HARD_MAX_MS || Date.now() - lastActiveAt >= AD_WAIT_IDLE_ERROR_MS) {
        clearAdWait();
        $("ad-wait").classList.add("hidden");
        showPlaybackError("再生が始まりませんでした。ネットワーク接続を確認するか、もう一度お試しください。", { autoAdvance: false });
      }
      // （上記のどれにも当てはまらなければ、何もせずポーリングを続ける）
    }
  };
  // すぐに1回確認し、以降100msごとに確認する（スキップ直後の映り込みを短くするため）
  check();
  if (phase === "listen" && !introStarted) {
    waitId = setInterval(check, AD_WAIT_POLL_MS);
  }
}

// 次の問題の曲を、答え合わせの間に裏で読み込んでおく。
// cueVideoById は再生せずに読み込むだけなので、広告が流れ始めることはない。
// これで次の問題の開始時の読み込み待ちが短くなる。
function preloadNextSong() {
  // 答え合わせの間だけ。cueVideoById は再生せずに読み込むだけなので、
  // 広告が流れ始めることはない。次の問題の開始時の読み込み待ちが短くなる。
  // cue しただけでは次の問題の loadVideoById / playVideo は妨げない。
  // （cue 中にエラーが出ても、feedback フェーズでは無視され、
  // 次の問題の再生時に改めてエラー処理される）
  try {
    if (!game || !player || !playerReady || phase !== "feedback") return;
    const nextIndex = game.index + 1;
    if (nextIndex >= game.total) return;
    const next = game.songs[nextIndex];
    if (next) player.cueVideoById({ videoId: next.videoId, startSeconds: 0 });
  } catch (_) { /* プリロード失敗は無視する（次の問題で loadVideoById が動く） */ }
}

// ---------- タイマー ----------
function startTimer(durationMs, label, onTimeout) {
  stopTimer();
  phaseDurationMs = durationMs;
  phaseEndAt = Date.now() + durationMs;
  const fill = $("timer-fill");
  const secEl = $("timer-sec");
  $("timer-label").textContent = label;
  const tick = () => {
    const remainMs = Math.max(0, phaseEndAt - Date.now());
    const remainSec = remainMs / 1000;
    secEl.textContent = remainSec.toFixed(1) + "秒";
    fill.style.width = (remainMs / phaseDurationMs * 100) + "%";
    fill.classList.toggle("low", remainSec <= 3);
    if (remainMs <= 0) {
      stopTimer();
      onTimeout();
    }
  };
  tick();
  timerId = setInterval(tick, 100);
}

function stopTimer() {
  if (timerId !== null) { clearInterval(timerId); timerId = null; }
}

// ---------- ゲーム進行 ----------
// カスタムモードでは、開始前にタイトル取得を最大6秒だけ待つ。
// （遅い回線でも開始が止まらないようにする。取得できなかった曲は仮タイトルで出題する）
// 広告待ち・プリロード・再生エラー処理は、プリセットとカスタムで共通の
// startQuestion / waitForMainContent / handlePlayerError を使うため、
// プレイリストURLから読んだ曲にもそのまま適用される。
async function startGame() {
  let shuffled;
  if (selectedMode === "preset") {
    // プリセットの全曲を1回だけシャッフルし、先頭から出題、残りを予備にする。
    shuffled = shuffle(getSelectedPreset().songs.slice());
  } else {
    // プレイリストURLが入力されていて、まだ読み込んでいなければ先に読む。
    // 読み込み中の場合は、完了（またはタイムアウト）まで最大12秒待つ。
    const pid = extractPlaylistId($("playlist-url").value);
    if (pid && pid !== playlistLoadedId) {
      if (playlistLoading) {
        await new Promise((resolve) => {
          const iv = setInterval(() => {
            if (!playlistLoading || playlistLoadedId === pid) { clearInterval(iv); resolve(); }
          }, 200);
          setTimeout(() => { clearInterval(iv); resolve(); }, 12000);
        });
      } else {
        await loadPlaylistById(pid);
      }
    }
    await Promise.race([
      resolveCustomTitles(),
      new Promise((resolve) => setTimeout(resolve, 6000)),
    ]);
    const combined = getCustomPool();
    if (combined.length === 0) { alert("曲がありません。プレイリストを確認してください。"); return; }
    // カスタムの全曲を1回だけシャッフルし、先頭から出題、残りを予備にする。
    // （出題曲と予備が重ならないよう、ここで一度だけ分ける）
    shuffled = shuffle(combined);
    const total0 = Math.min(selectedCount, shuffled.length);
    // 出題する曲だけタイトル取得を待つ
    // （プレイリスト全体のタイトル取得を待つと、曲数が多いときに遅くなるため）
    const preselected = shuffled.slice(0, total0);
    const need = [...new Set(preselected.filter((s) => s.needsTitle).map((s) => s.videoId))];
    if (need.length > 0) {
      await Promise.race([
        resolvePlaylistTitles(need),
        new Promise((resolve) => setTimeout(resolve, 6000)),
      ]);
      preselected.forEach((s) => applyCachedTitle(s));
    }
    // 予備の曲のタイトルも裏で取得しておく（開始は待たない）。
    // スキップで予備を出すときにタイトルがまだ無ければ、その場で短時間だけ待つ。
    const spareNeed = [...new Set(shuffled.slice(total0).filter((s) => s.needsTitle).map((s) => s.videoId))];
    if (spareNeed.length > 0) {
      resolvePlaylistTitles(spareNeed).then(() => {
        if (game && game.spares) game.spares.forEach((s) => applyCachedTitle(s));
      });
    }
  }
  if (shuffled.length === 0) { alert("曲がありません。プレイリストを確認してください。"); return; }
  const total = Math.min(selectedCount, shuffled.length);
  game = {
    // 出題曲と予備は1回のシャッフルで分けたので重ならない。
    // スキップした曲は捨てるだけで、予備から次を出す（同じ曲は二度出ない）。
    songs: shuffled.slice(0, total),
    spares: shuffled.slice(total),
    index: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    results: [],
    skipped: 0, // ノーカンで飛ばした問題数（不正解にもならず、連続正解も切れない）
    total,
  };
  showScreen("quiz");
  startQuestion();
}

function startQuestion() {
  const song = game.songs[game.index];
  const myToken = ++questionToken; // この問題の通し番号。古い待ち処理が別問題に影響しないようにする
  phase = "listen";
  playerErrorForCurrent = false;
  playerNotReadyError = false;
  // 広告判定のフラグもこの問題の最初にリセットする（waitForMainContent でも
  // リセットするが、再生開始と広告待ち開始の間に来る onStateChange が前の
  // 問題のフラグを見ないようにするため）。
  adSeenShortDuration = false;
  adStripHidden = false;
  $("player-error").classList.add("hidden");
  $("phase-listen").classList.remove("hidden");
  $("phase-answer").classList.add("hidden");
  $("phase-feedback").classList.add("hidden");
  // 広告待ちの間は早押しできない。本編が始まったら有効になる。
  $("buzzer-btn").disabled = true;
  $("answer-input").value = "";
  $("q-num").textContent = game.index + 1;
  $("q-total").textContent = game.total;
  $("score").textContent = game.score;
  $("streak").textContent = game.streak;
  // プレイヤー待ちの間は、エラーではなく「読み込み中」だと分かるようにする
  $("timer-label").textContent = "YouTubeプレイヤーを読み込み中…";
  $("timer-sec").textContent = "—";
  $("timer-fill").style.width = "0%";

  // 広告が流れている間はタイマーを進めない。本編が始まってから10秒を測る。
  // （プレイヤーの準備ができて再生を始めてから呼ぶ）
  const startAdWait = () => {
    if (myToken !== questionToken || phase !== "listen") return;
    introStarted = false;
    waitForMainContent(() => {
      if (phase !== "listen") return;
      introStarted = true;
      clearPlaybackWatchdog(); // イントロが始まったので監視は不要
      $("buzzer-btn").disabled = false;
      const introStartAt = Date.now();
      buzzAtMs = introStartAt;
      startTimer(INTRO_SECONDS * 1000, "イントロ再生中…", () => {
        // 10秒以内に早押しできなかった → 不正解
        if (phase !== "listen") return;
        stopPlayback();
        finishQuestion({ correct: false, points: 0, base: 0, streakBonus: 0, answer: "", reason: "timeup" });
      });
    });
  };

  // 動画を最初から再生（start=0 は loadVideoById の startSeconds で指定）
  // 再生は「ゲームスタート」「次の問題へ」などのクリックをきっかけに始める。
  const play = () => {
    try {
      player.loadVideoById({ videoId: song.videoId, startSeconds: 0 });
      // ミュート解除と音量を明示する（ミュート状態のまま再生されるのを防ぐ）
      player.unMute();
      player.setVolume(100);
      player.playVideo();
    } catch (_) {
      showPlaybackError("再生を開始できませんでした。", { autoAdvance: false });
      return;
    }
    // 再生ウォッチドッグ：数秒経っても再生状態にならなければ、
    // 黙って待ち続けずエラーを出す（自動再生がブロックされた場合など）。
    // ただし広告が2本続く場合、1本目と2本目の合間は一瞬だけ再生状態でなく
    // なるため、1回の確認だけでエラーにしない。数秒後に再確認し、
    // それでも再生・読み込みの動きがなければ初めてエラーを出す。
    // イントロが始まったら（広告が終わって本編が流れたら）監視は不要。
    clearPlaybackWatchdog();
    const armWatchdog = (remainingRechecks, delayMs) => {
      clearPlaybackWatchdog();
      playbackWatchdogId = setTimeout(() => {
        if (phase !== "listen" || introStarted) return;
        let state = null;
        try { state = player && playerReady ? player.getPlayerState() : null; } catch (_) { /* ignore */ }
        if (state === YT.PlayerState.PLAYING || state === YT.PlayerState.BUFFERING) return;
        if (remainingRechecks > 0) {
          armWatchdog(remainingRechecks - 1, PLAYBACK_WATCHDOG_RECHECK_MS);
        } else {
          showPlaybackError("音声が再生できませんでした。ネットワーク接続を確認するか、もう一度お試しください。", { autoAdvance: false });
        }
      }, delayMs);
    };
    armWatchdog(PLAYBACK_WATCHDOG_RECHECKS, PLAYBACK_WATCHDOG_MS);
    startAdWait();
  };
  if (player && playerReady) {
    play();
  } else {
    // APIの読み込み待ち。20秒まで待つ（以前は5秒で、遅い回線だと間に合わず
    // エラーになっていた）。待っている間は「読み込み中」と表示する。
    // 20秒経っても準備できなければエラーを出すが、プレイヤーが後から準備
    // できたら onReady 側で自動的にこの問題を再開する。
    waitForPlayerReady().then((ready) => {
      if (myToken !== questionToken || phase !== "listen") return;
      if (ready) {
        play();
      } else {
        playerNotReadyError = true;
        showPlaybackError("YouTubeプレイヤーを読み込めませんでした。ネットワーク接続を確認してください。", { autoAdvance: false });
      }
    });
  }
}

function onBuzz() {
  if (phase !== "listen" || !introStarted) return;
  clearAdWait();
  clearPlaybackWatchdog();
  const buzzSeconds = (Date.now() - buzzAtMs) / 1000;
  stopTimer();
  stopPlayback();
  phase = "answer";
  $("phase-listen").classList.add("hidden");
  $("phase-answer").classList.remove("hidden");
  $("answer-input").focus();
  startTimer(ANSWER_SECONDS * 1000, "回答時間", () => {
    // 回答時間切れ → 不正解（入力があっても時間切れは不正解）
    if (phase !== "answer") return;
    submitAnswer(buzzSeconds, true);
  });
  // 回答ボタンのために buzzSeconds を保持
  $("submit-btn").dataset.buzzSeconds = String(buzzSeconds);
}

function submitAnswer(buzzSeconds, timedOut) {
  if (phase !== "answer") return;
  const answer = $("answer-input").value.trim();
  const song = game.songs[game.index];
  const correct = !timedOut && isCorrect(answer, song);
  if (correct) {
    const newStreak = game.streak + 1;
    const { base, streakBonus, total } = calcScore(buzzSeconds, newStreak);
    game.streak = newStreak;
    game.bestStreak = Math.max(game.bestStreak, newStreak);
    game.score += total;
    finishQuestion({ correct: true, points: total, base, streakBonus, answer, reason: "answered" });
  } else {
    game.streak = 0;
    finishQuestion({ correct: false, points: 0, base: 0, streakBonus: 0, answer, reason: timedOut ? "answer-timeup" : "wrong" });
  }
}

function finishQuestion({ correct, points, base, streakBonus, answer, reason }) {
  stopTimer();
  clearAdWait();
  clearPlaybackWatchdog();
  stopPlayback();
  phase = "feedback";
  // 答え合わせの間に次の曲を裏で読み込んでおく（広告対策）
  preloadNextSong();
  const song = game.songs[game.index];
  $("phase-listen").classList.add("hidden");
  $("phase-answer").classList.add("hidden");
  $("phase-feedback").classList.remove("hidden");

  const mark = $("feedback-mark");
  mark.textContent = correct ? "⭕ 正解！" : "❌ 不正解";
  mark.className = "mark " + (correct ? "ok" : "ng");
  $("feedback-song").textContent = "「" + song.title + "」";
  $("feedback-artist").textContent = song.artist && song.artist !== "—" ? song.artist : "";
  const reasonText = reason === "timeup"
    ? "10秒以内に早押しできませんでした。"
    : reason === "answer-timeup"
      ? "回答時間が切れました。"
      : "";
  $("feedback-your-answer").textContent =
    (answer ? "あなたの回答：「" + answer + "」" : "あなたの回答：（未入力）") +
    (reasonText ? " " + reasonText : "");
  $("feedback-points").innerHTML = correct
    ? `＋<strong>${points}</strong>点（早押し ${base}点${streakBonus > 0 ? ` ＋ 連続正解ボーナス ${streakBonus}点` : ""}）`
    : "＋0点";
  $("score").textContent = game.score;
  $("streak").textContent = game.streak;
  $("next-btn").textContent = game.index + 1 >= game.total ? "結果を見る →" : "次の問題へ →";

  game.results.push({ song, correct, points, answer, q: game.index + 1 });
}

function nextQuestion() {
  game.index += 1;
  if (game.index >= game.total) {
    showResult();
  } else {
    startQuestion();
  }
}

async function skipCurrentQuestion() {
  // スキップはノーカン：不正解として記録せず、連続正解も切らない。
  // 再生エラー時の自動送りも同じ扱い（壊れた動画で損をしないため）。
  // 曲名は表示せず、予備の曲があれば同じ第X問として代わりの曲を出す
  // （スキップした曲は捨て、二度と出ない）。予備がなければ従来通り
  // そのまま次へ進む（数えた問題数は減る）。
  if (phase !== "listen" && phase !== "answer" && phase !== "error") return;
  // タイトル取得待ちの間に二重にスキップされないよう、遷移中の状態にする。
  // startQuestion() が phase を "listen" に戻す。
  phase = "skipping";
  clearErrorAdvance();
  clearPlaybackWatchdog();
  stopTimer();
  clearAdWait();
  stopPlayback();
  $("player-error").classList.add("hidden");
  game.skipped += 1;
  if (game.spares.length > 0) {
    const spare = game.spares.shift();
    if (spare.needsTitle) {
      // タイトルがまだ取得できていなければ短時間だけ待つ（最大3秒）。
      // 取得できなくても仮タイトルで出題する（従来のカスタム曲と同じ扱い）。
      await Promise.race([
        resolvePlaylistTitles([spare.videoId]),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
      applyCachedTitle(spare);
    }
    // 同じ index のまま差し替えるので「第X/10問」の番号は変わらない。
    game.songs[game.index] = spare;
    startQuestion();
    return;
  }
  game.index += 1;
  if (game.index >= game.total) showResult(); else startQuestion();
}

function showResult() {
  phase = "result";
  clearErrorAdvance();
  clearPlaybackWatchdog();
  stopTimer();
  stopPlayback();
  showScreen("result");
  const correctCount = game.results.filter((r) => r.correct).length;
  const counted = game.results.length; // スキップした問題は数えない
  $("final-score").textContent = game.score;
  $("final-correct").textContent = correctCount;
  $("final-total").textContent = counted;
  $("final-best-streak").textContent = game.bestStreak;
  const skippedEl = $("final-skipped");
  const skippedPill = $("final-skipped-pill");
  skippedEl.textContent = game.skipped;
  skippedPill.classList.toggle("hidden", game.skipped === 0);
  $("result-list").innerHTML = counted === 0
    ? '<li><span class="t">カウントされた問題がありませんでした（全問スキップ）。</span></li>'
    : game.results.map((r) => {
    const badge = r.correct
      ? '<span class="badge-ok">⭕</span>'
      : '<span class="badge-ng">❌</span>';
    return `<li><span class="q">第${r.q}問</span><span class="t">${badge} 「${escapeHtml(r.song.title)}」${r.song.artist && r.song.artist !== "—" ? " / " + escapeHtml(r.song.artist) : ""}</span><span class="p">＋${r.points}点</span></li>`;
  }).join("");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- スタート画面のイベント ----------
$("mode-preset").addEventListener("click", () => {
  selectedMode = "preset";
  $("mode-preset").setAttribute("aria-pressed", "true");
  $("mode-custom").setAttribute("aria-pressed", "false");
  $("custom-area").classList.add("hidden");
  $("preset-area").classList.remove("hidden");
  updateStartInfo();
});
$("mode-custom").addEventListener("click", () => {
  selectedMode = "custom";
  $("mode-custom").setAttribute("aria-pressed", "true");
  $("mode-preset").setAttribute("aria-pressed", "false");
  $("custom-area").classList.remove("hidden");
  $("preset-area").classList.add("hidden");
  updateStartInfo();
  scheduleCustomTitleResolve();
  schedulePlaylistLoad();
});
function selectPreset(presetId) {
  if (!presetId) return;
  selectedPresetId = presetId;
  updateStartInfo();
}
document.querySelectorAll(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => selectPreset(btn.dataset.preset));
});
// 予備の委譲ハンドラ：直接のリスナーが何らかの理由で登録されなかった場合でも
// プリセット選択が動くようにする（selectPreset は冪等なので二重実行しても同じ結果になる）。
document.addEventListener("click", (e) => {
  const btn = e.target && e.target.closest ? e.target.closest(".preset-btn") : null;
  if (btn) selectPreset(btn.dataset.preset);
});
document.querySelectorAll(".count-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedCount = Number(btn.dataset.count);
    document.querySelectorAll(".count-btn").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    updateStartInfo();
  });
});
$("custom-input").addEventListener("input", () => {
  updateStartInfo();
  scheduleCustomTitleResolve();
});
$("playlist-url").addEventListener("input", () => {
  updateStartInfo();
  schedulePlaylistLoad();
});
$("playlist-load-btn").addEventListener("click", () => {
  const id = extractPlaylistId($("playlist-url").value);
  if (!id) {
    playlistLoadError = "プレイリストのURLかIDを入力してください。";
    updatePlaylistLoadStatus();
    updateStartInfo();
    return;
  }
  loadPlaylistById(id);
});
$("start-btn").addEventListener("click", startGame);
$("online-btn").addEventListener("click", (e) => {
  e.preventDefault();
  alert("オンライン対戦は今後のアップデートで追加予定です。");
});

// ---------- クイズ画面のイベント ----------
$("buzzer-btn").addEventListener("click", onBuzz);
$("submit-btn").addEventListener("click", () => {
  const buzzSeconds = Number($("submit-btn").dataset.buzzSeconds || "0");
  submitAnswer(buzzSeconds, false);
});
$("answer-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const buzzSeconds = Number($("submit-btn").dataset.buzzSeconds || "0");
    submitAnswer(buzzSeconds, false);
  }
});
$("next-btn").addEventListener("click", nextQuestion);
$("skip-btn").addEventListener("click", skipCurrentQuestion);
$("ad-skip-btn").addEventListener("click", skipCurrentQuestion);
$("retry-btn").addEventListener("click", () => {
  // 同じ曲でもう一度再生を試みる（自動送りは取り消す）
  clearErrorAdvance();
  clearPlaybackWatchdog();
  $("player-error").classList.add("hidden");
  playerNotReadyError = false;
  if (player && playerReady) { startQuestion(); return; }
  // プレイヤーがまだ準備できていない場合は、準備ができるまで待ってから再開する。
  // （準備できていないのに startQuestion だけ呼ぶと、すぐまた同じエラーになる）
  const myToken = questionToken;
  $("timer-label").textContent = "YouTubeプレイヤーを読み込み中…";
  $("timer-sec").textContent = "—";
  waitForPlayerReady().then((ready) => {
    // 待っている間にスキップなどで別の問題に移っていたら、何もしない
    if (myToken !== questionToken || phase !== "error" || !game) return;
    if (ready) {
      startQuestion();
    } else {
      playerNotReadyError = true;
      showPlaybackError("YouTubeプレイヤーを読み込めませんでした。ネットワーク接続を確認してください。", { autoAdvance: false });
    }
  });
});

// ---------- 結果画面のイベント ----------
$("again-btn").addEventListener("click", startGame);
$("back-btn").addEventListener("click", () => {
  phase = "idle";
  showScreen("start");
  updateStartInfo();
});

// 初期表示
updateStartInfo();
