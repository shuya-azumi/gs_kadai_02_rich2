/* =====================================================
   グリコじゃんけんゲーム  script.js
   - シンプルな state + 関数構成
   - アニメーション完了は transitionend で待機
   ===================================================== */

// ---------- 定数 ----------
const HANDS = ['gu', 'choki', 'pa'];
const HAND_LABEL = { gu: 'グー', choki: 'チョキ', pa: 'パー' };
const HAND_ICON  = { gu: '✊',   choki: '✌️',     pa: '🖐️' };
const STEPS      = { gu: 1,      choki: 2,        pa: 3   };
const GOAL = 10;
const SPECIAL_TILE = 5; // 特殊マス位置（ちょうど止まると1回お休み）

const CHARS = [
  { id: 'player', name: 'プレイヤー' },
  { id: 'cpu1',   name: 'Sakura'    },
  { id: 'cpu2',   name: 'Yuri'      },
];

// 表彰台で表示するキャラ画像パス
const CHAR_IMG = {
  player: 'images/char-player.png',
  cpu1:   'images/char-sakura.png',
  cpu2:   'images/char-yuri.png',
};

// ============================================================
// 音声システム（Web Audio API で全部合成）
//   - 音声ファイル不要、ブラウザ内でチップチューン風の音を生成
//   - BGM: 画面ごとにループパターン再生
//   - SE:  オシレーター + エンベロープでゲーム的な効果音
// ============================================================

// AudioContext は初回ユーザー操作後に作成（autoplay制限対応）
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

const audioState = {
  muted: localStorage.getItem('glico-muted') === 'true',
  currentBgmName: null,
  bgmTimer: null,
};

// ---------- ノート1つ再生（オシレーター + ADSR風エンベロープ） ----------
function playNote({ freq, startOffset = 0, duration, type = 'square', volume = 0.15 }) {
  const ctx = getAudioCtx();
  const start = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  // 短いアタック → 緩やかなリリース
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

// ---------- SE：ゲーム効果音パターン ----------
const SE_SYNTH = {
  button: () => playNote({ freq: 880, duration: 0.06, type: 'square', volume: 0.12 }),

  janken: () => playNote({ freq: 660, duration: 0.08, type: 'square', volume: 0.15 }),

  win: () => {
    // ピロリン♪ 上昇アルペジオ
    [523, 659, 784, 1047].forEach((f, i) =>
      playNote({ freq: f, startOffset: i * 0.07, duration: 0.12, type: 'square', volume: 0.15 })
    );
  },

  lose: () => {
    // 下降「がっかり」音
    [392, 330, 262].forEach((f, i) =>
      playNote({ freq: f, startOffset: i * 0.1, duration: 0.18, type: 'sawtooth', volume: 0.12 })
    );
  },

  aiko: () => {
    // 低めのブザー
    playNote({ freq: 180, duration: 0.18, type: 'square', volume: 0.15 });
    playNote({ freq: 180, startOffset: 0.22, duration: 0.18, type: 'square', volume: 0.15 });
  },

  goal: () => {
    // 派手なファンファーレ
    const notes = [
      { f: 523, t: 0.0 },
      { f: 659, t: 0.1 },
      { f: 784, t: 0.2 },
      { f: 1047, t: 0.3 },
      { f: 1319, t: 0.45 },
    ];
    notes.forEach(n =>
      playNote({ freq: n.f, startOffset: n.t, duration: 0.4, type: 'square', volume: 0.18 })
    );
  },

  skip: () => {
    // びっくり音（高→低）
    playNote({ freq: 1200, duration: 0.08, type: 'sawtooth', volume: 0.15 });
    playNote({ freq: 500,  startOffset: 0.08, duration: 0.2, type: 'sawtooth', volume: 0.15 });
  },
};

function playSe(name) {
  if (audioState.muted) return;
  const fn = SE_SYNTH[name];
  if (fn) fn();
}

// ---------- BGM：ループパターン ----------
// notes: [{ beat, freq, dur, type, volume }]
// beat: 拍の開始位置、dur: 拍数
const BGM_PATTERNS = {
  title: {
    bpm: 100,
    loopBeats: 16,
    notes: [
      // メロディ（軽快なペンタトニック C major）
      { beat: 0,  freq: 523, dur: 1, volume: 0.07 },  // C5
      { beat: 1,  freq: 659, dur: 1, volume: 0.07 },  // E5
      { beat: 2,  freq: 784, dur: 2, volume: 0.07 },  // G5
      { beat: 4,  freq: 659, dur: 1, volume: 0.07 },
      { beat: 5,  freq: 523, dur: 1, volume: 0.07 },
      { beat: 6,  freq: 587, dur: 2, volume: 0.07 },  // D5
      { beat: 8,  freq: 659, dur: 1, volume: 0.07 },
      { beat: 9,  freq: 784, dur: 1, volume: 0.07 },
      { beat: 10, freq: 880, dur: 2, volume: 0.07 },  // A5
      { beat: 12, freq: 784, dur: 1, volume: 0.07 },
      { beat: 13, freq: 659, dur: 1, volume: 0.07 },
      { beat: 14, freq: 523, dur: 2, volume: 0.07 },
      // ベース（三角波で柔らかく）
      { beat: 0,  freq: 131, dur: 0.5, type: 'triangle', volume: 0.10 }, // C3
      { beat: 4,  freq: 165, dur: 0.5, type: 'triangle', volume: 0.10 }, // E3
      { beat: 8,  freq: 175, dur: 0.5, type: 'triangle', volume: 0.10 }, // F3
      { beat: 12, freq: 196, dur: 0.5, type: 'triangle', volume: 0.10 }, // G3
    ],
  },

  game: {
    bpm: 144,
    loopBeats: 8,
    notes: [
      // 軽快な8ビート系メロディ
      { beat: 0,    freq: 523, dur: 0.4, volume: 0.06 },
      { beat: 0.5,  freq: 659, dur: 0.4, volume: 0.06 },
      { beat: 1,    freq: 784, dur: 0.4, volume: 0.06 },
      { beat: 1.5,  freq: 1047, dur: 0.4, volume: 0.06 },
      { beat: 2,    freq: 784, dur: 0.4, volume: 0.06 },
      { beat: 2.5,  freq: 659, dur: 0.4, volume: 0.06 },
      { beat: 3,    freq: 523, dur: 0.4, volume: 0.06 },
      { beat: 3.5,  freq: 659, dur: 0.4, volume: 0.06 },
      { beat: 4,    freq: 587, dur: 0.4, volume: 0.06 },
      { beat: 4.5,  freq: 698, dur: 0.4, volume: 0.06 },
      { beat: 5,    freq: 880, dur: 0.4, volume: 0.06 },
      { beat: 5.5,  freq: 1175, dur: 0.4, volume: 0.06 },
      { beat: 6,    freq: 880, dur: 0.4, volume: 0.06 },
      { beat: 6.5,  freq: 698, dur: 0.4, volume: 0.06 },
      { beat: 7,    freq: 587, dur: 0.4, volume: 0.06 },
      { beat: 7.5,  freq: 698, dur: 0.4, volume: 0.06 },
      // ベース（1拍ごと）
      { beat: 0, freq: 131, dur: 0.5, type: 'triangle', volume: 0.12 }, // C3
      { beat: 2, freq: 131, dur: 0.5, type: 'triangle', volume: 0.12 },
      { beat: 4, freq: 147, dur: 0.5, type: 'triangle', volume: 0.12 }, // D3
      { beat: 6, freq: 147, dur: 0.5, type: 'triangle', volume: 0.12 },
    ],
  },

  result: {
    bpm: 110,
    loopBeats: 8,
    notes: [
      // 華やかなファンファーレ風
      { beat: 0, freq: 523, dur: 1, volume: 0.09 },
      { beat: 1, freq: 659, dur: 1, volume: 0.09 },
      { beat: 2, freq: 784, dur: 2, volume: 0.09 },
      { beat: 4, freq: 1047, dur: 1, volume: 0.09 },
      { beat: 5, freq: 880, dur: 1, volume: 0.09 },
      { beat: 6, freq: 1047, dur: 2, volume: 0.09 },
      // ベース
      { beat: 0, freq: 131, dur: 0.5, type: 'triangle', volume: 0.12 },
      { beat: 2, freq: 165, dur: 0.5, type: 'triangle', volume: 0.12 },
      { beat: 4, freq: 175, dur: 0.5, type: 'triangle', volume: 0.12 },
      { beat: 6, freq: 196, dur: 0.5, type: 'triangle', volume: 0.12 },
    ],
  },
};

function stopBgm() {
  if (audioState.bgmTimer) {
    clearTimeout(audioState.bgmTimer);
    audioState.bgmTimer = null;
  }
  audioState.currentBgmName = null;
}

function playBgm(name) {
  // 同じBGMが鳴っているなら何もしない
  if (audioState.currentBgmName === name) return;
  stopBgm();
  audioState.currentBgmName = name;
  if (audioState.muted) return;
  const pattern = BGM_PATTERNS[name];
  if (!pattern) return;
  scheduleBgmLoop(name, pattern);
}

function scheduleBgmLoop(name, pattern) {
  // ミュートまたは切替が起きていたら中断
  if (audioState.muted || audioState.currentBgmName !== name) return;
  const beatSec = 60 / pattern.bpm;
  pattern.notes.forEach(n => {
    playNote({
      freq: n.freq,
      startOffset: n.beat * beatSec,
      duration: n.dur * beatSec * 0.95,
      type: n.type || 'square',
      volume: n.volume,
    });
  });
  const loopMs = pattern.loopBeats * beatSec * 1000;
  audioState.bgmTimer = setTimeout(() => scheduleBgmLoop(name, pattern), loopMs);
}

function toggleMute() {
  audioState.muted = !audioState.muted;
  localStorage.setItem('glico-muted', audioState.muted);
  updateMuteButton();
  if (audioState.muted) {
    stopBgm();
  } else {
    // 現在画面のBGMを再開
    const screenName = document.body.dataset.screen;
    if (screenName) {
      audioState.currentBgmName = null; // playBgmの「同じBGMはskip」を回避するため一旦null
      playBgm(screenName);
    }
  }
}

function updateMuteButton() {
  const btn = $('#btn-mute');
  if (audioState.muted) {
    btn.textContent = '🔇';
    btn.classList.add('muted');
    btn.setAttribute('aria-label', '音を出す');
  } else {
    btn.textContent = '🔊';
    btn.classList.remove('muted');
    btn.setAttribute('aria-label', '音を消す');
  }
}

// ---------- グローバル state ----------
const state = {
  round: 0,
  steps: { player: 0, cpu1: 0, cpu2: 0 },
  goalRound: { player: null, cpu1: null, cpu2: null }, // ゴール到達ラウンド
  skipNext: { player: false, cpu1: false, cpu2: false }, // 次ラウンドお休みフラグ
  busy: false, // アニメーション中フラグ
};

// ---------- DOM参照 ----------
const $ = (sel) => document.querySelector(sel);
const screens = {
  title:  $('#screen-title'),
  game:   $('#screen-game'),
  result: $('#screen-result'),
};

// ============================================================
// 画面遷移
// ============================================================
function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
  // 背景画像を画面に応じて切り替え
  document.body.dataset.screen = name;
  // BGMも画面に応じて切り替え
  playBgm(name);
}

// ============================================================
// じゃんけん判定
//   hands = { player: 'gu', cpu1: 'choki', cpu2: 'gu' }
//   戻り値: { winners: ['player', 'cpu2'], winnerHand: 'gu' }
//           winners が [] のときは あいこ
// ============================================================
function judge(hands) {
  // hands[id] が null のキャラはお休み中（じゃんけんに参加しない）
  const activeIds = CHARS.map(c => c.id).filter(id => hands[id] !== null);

  // 参加者が1人以下なら勝負不成立
  if (activeIds.length < 2) {
    return { winners: [], winnerHand: null };
  }

  const uniqueHands = [...new Set(activeIds.map(id => hands[id]))];

  // 全員同じ手 or 3種揃い → あいこ
  if (uniqueHands.length === 1 || uniqueHands.length === 3) {
    return { winners: [], winnerHand: null };
  }

  // 2種のみ → どちらが勝ちか判定
  const [a, b] = uniqueHands;
  const winnerHand = beats(a, b) ? a : b;
  const winners = activeIds.filter(id => hands[id] === winnerHand);
  return { winners, winnerHand };
}

// a が b に勝つか （gu>choki, choki>pa, pa>gu）
function beats(a, b) {
  return (a === 'gu'    && b === 'choki') ||
         (a === 'choki' && b === 'pa')    ||
         (a === 'pa'    && b === 'gu');
}

// ============================================================
// CPU の手をランダム選択
// ============================================================
function pickRandomHand() {
  return HANDS[Math.floor(Math.random() * HANDS.length)];
}

// ============================================================
// ユーティリティ：sleep
// ============================================================
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ============================================================
// 案A：「じゃん・けん・ぽん！」カウントダウン演出
//   + 案B：CPU側の手をスロットマシン風に切り替え
// ============================================================
async function runCountdown(finalHands) {
  const overlay = $('#countdown-overlay');
  const text = $('#countdown-text');
  overlay.classList.add('active');

  // 案B：CPU2体の手をスロットマシン的に切り替え（お休み中のキャラはスキップ）
  const slotInterval = setInterval(() => {
    ['cpu1', 'cpu2'].forEach(id => {
      if (finalHands[id] !== null) {
        $('#hand-' + id).textContent = HAND_ICON[pickRandomHand()];
      }
    });
  }, 80);

  // 「じゃん」「けん」「ぽん！」を順に表示
  const phrases = ['じゃん', 'けん', 'ぽん！'];
  for (const phrase of phrases) {
    text.textContent = phrase;
    text.classList.remove('pop');
    void text.offsetWidth; // 強制リフロー（アニメ再生のため）
    text.classList.add('pop');
    playSe('janken'); // 各フレーズと同時にSE再生
    await sleep(500);
  }

  // スロット停止 & 最終手を確定表示（バウンス付き）。お休み中なら 💤 表示。
  clearInterval(slotInterval);
  ['cpu1', 'cpu2'].forEach(id => {
    const el = $('#hand-' + id);
    if (finalHands[id] === null) {
      el.textContent = '💤';
    } else {
      el.textContent = HAND_ICON[finalHands[id]];
      el.classList.remove('pop-in');
      void el.offsetWidth;
      el.classList.add('pop-in');
    }
  });

  await sleep(400);
  overlay.classList.remove('active');
}

// ============================================================
// 案D：+N歩！ポップアップ
// ============================================================
function showStepPopup(charId, steps) {
  const slot = $('#hand-' + charId).parentElement;
  const popup = document.createElement('div');
  popup.className = 'step-popup';
  popup.textContent = `+${steps}歩！`;
  slot.appendChild(popup);
  setTimeout(() => popup.remove(), 1100);
}

// ============================================================
// 1ラウンド進行（演出付き）
//   playerHand: 'gu'|'choki'|'pa'  プレイヤーがお休み中はnull
// ============================================================
async function playRound(playerHand) {
  if (state.busy) return;
  state.busy = true;
  disableHandButtons(true);
  hideSkipArea();

  state.round++;
  $('#round-number').textContent = state.round;

  // 前ラウンドの演出をクリア
  document.querySelectorAll('.hand-icon').forEach(el => {
    el.classList.remove('win-glow', 'pop-in');
  });
  const area = $('#result-area');
  area.classList.remove('show', 'win', 'lose', 'aiko');
  area.textContent = '';

  // お休み状態を取得（このラウンドで「消化」する）
  const skipping = { ...state.skipNext };
  state.skipNext = { player: false, cpu1: false, cpu2: false };

  // 各キャラの手を決定（お休み中は null）
  const hands = {
    player: skipping.player ? null : playerHand,
    cpu1:   skipping.cpu1   ? null : pickRandomHand(),
    cpu2:   skipping.cpu2   ? null : pickRandomHand(),
  };

  // プレイヤーの手を即座に表示（お休み中なら 💤）
  const playerHandEl = $('#hand-player');
  if (hands.player === null) {
    playerHandEl.textContent = '💤';
  } else {
    playerHandEl.textContent = HAND_ICON[playerHand];
    playerHandEl.classList.remove('pop-in');
    void playerHandEl.offsetWidth;
    playerHandEl.classList.add('pop-in');
  }

  // マーカーのお休みバッジ表示を更新
  updateSkipBadges();

  // カウントダウン演出
  await runCountdown(hands);

  // 判定
  const { winners, winnerHand } = judge(hands);

  // 結果処理
  if (skipping.player || skipping.cpu1 || skipping.cpu2) {
    // 誰かが休み中だった旨を結果に反映
    const sleepers = CHARS.filter(c => skipping[c.id]).map(c => c.name).join('・');
    if (winners.length === 0) {
      showResult(`${sleepers}はお休み中。あいこ！`, 'aiko');
      playSe('aiko');
      await sleep(800);
    } else {
      const advance = STEPS[winnerHand];
      winners.forEach(id => {
        $('#hand-' + id).classList.add('win-glow');
        showStepPopup(id, advance);
        state.steps[id] += advance;
      });
      const winNames = winners.map(id => CHARS.find(c => c.id === id).name).join('・');
      const msg = `${sleepers}はお休み。${winNames}が${HAND_LABEL[winnerHand]}で+${advance}歩！`;
      showResult(msg, winners.includes('player') ? 'win' : 'lose');
      playSe(winners.includes('player') ? 'win' : 'lose');
      await sleep(500);
      await moveMarkers(winners);
    }
  } else if (winners.length === 0) {
    showResult('あいこ！誰も進まない', 'aiko');
    playSe('aiko');
    await sleep(800);
  } else {
    const advance = STEPS[winnerHand];
    winners.forEach(id => {
      $('#hand-' + id).classList.add('win-glow');
      showStepPopup(id, advance);
      state.steps[id] += advance;
    });

    let msg;
    if (winners.includes('player')) {
      msg = `あなたの勝利！ ${HAND_LABEL[winnerHand]}で +${advance}歩前進`;
      showResult(msg, 'win');
      playSe('win');
    } else {
      const names = winners.map(id => CHARS.find(c => c.id === id).name).join('・');
      msg = `${names}の勝利！ ${HAND_LABEL[winnerHand]}で +${advance}歩前進`;
      showResult(msg, 'lose');
      playSe('lose');
    }
    await sleep(500);
    await moveMarkers(winners);
  }

  // 特殊マス判定：このラウンドで「動いて」「ちょうど5マス目に着地」したキャラだけお休み付与
  //   winners に含まれるキャラ＝今回前進したキャラ
  let landedOnSpecial = false;
  if (winners && winners.length > 0) {
    winners.forEach(id => {
      if (state.steps[id] === SPECIAL_TILE) {
        state.skipNext[id] = true;
        landedOnSpecial = true;
      }
    });
  }
  if (landedOnSpecial) playSe('skip');
  updateSkipBadges();

  // ゴール判定
  const goalReached = CHARS.filter(c => state.steps[c.id] >= GOAL);
  if (goalReached.length > 0) {
    goalReached.forEach(c => {
      if (state.goalRound[c.id] === null) {
        state.goalRound[c.id] = state.round;
      }
      $('#marker-' + c.id).classList.add('goal');
    });
    playSe('goal');
    setTimeout(showResultScreen, 1800);
    return;
  }

  // 次ラウンドへ
  state.busy = false;
  if (state.skipNext.player) {
    // プレイヤーがお休み → ボタン非表示・「次へ」表示
    showSkipArea();
  } else {
    disableHandButtons(false);
  }
}

// ============================================================
// お休み関連UI
// ============================================================
function updateSkipBadges() {
  CHARS.forEach(c => {
    const marker = $('#marker-' + c.id);
    if (state.skipNext[c.id]) {
      marker.classList.add('skipping');
    } else {
      marker.classList.remove('skipping');
    }
  });
}

function showSkipArea() {
  $('#input-area').style.display = 'none';
  $('#skip-area').style.display = 'block';
}

function hideSkipArea() {
  $('#input-area').style.display = '';
  $('#skip-area').style.display = 'none';
}

// ============================================================
// マーカー移動アニメ
//   transitionend を Promise でラップして完了を待つ
// ============================================================
function moveMarkers(movedIds) {
  // 全マーカーの位置を反映（移動していないものも念のため更新）
  CHARS.forEach(c => {
    const marker = $('#marker-' + c.id);
    const percent = Math.min(state.steps[c.id], GOAL) / GOAL * 100;
    marker.style.left = `calc(${percent}% - 12px)`;
    $('#step-' + c.id).textContent = state.steps[c.id];
  });

  // 実際に動いたマーカーの transitionend を待つ
  if (movedIds.length === 0) return Promise.resolve();

  const promises = movedIds.map(id => {
    const marker = $('#marker-' + id);
    return new Promise(resolve => {
      const handler = (e) => {
        if (e.propertyName !== 'left') return;
        marker.removeEventListener('transitionend', handler);
        resolve();
      };
      marker.addEventListener('transitionend', handler);
      // 念のためフォールバック（イベント発火しなかった場合）
      setTimeout(() => {
        marker.removeEventListener('transitionend', handler);
        resolve();
      }, 1000);
    });
  });

  return Promise.all(promises);
}

// ============================================================
// 結果テキスト表示（フェードイン）
// ============================================================
function showResult(text, type) {
  const area = $('#result-area');
  area.textContent = text;
  area.className = 'result-area';
  // 一旦リセットしてから show
  area.classList.remove('show');
  // 強制リフロー
  void area.offsetWidth;
  area.classList.add('show', type);
}

// ============================================================
// ボタン有効/無効
// ============================================================
function disableHandButtons(disabled) {
  document.querySelectorAll('.hand-btn').forEach(btn => {
    btn.disabled = disabled;
  });
}

// ============================================================
// リザルト画面
// ============================================================
function showResultScreen() {
  // ソート: 歩数降順、同歩数は同順位
  const sorted = [...CHARS].sort((a, b) => state.steps[b.id] - state.steps[a.id]);

  // 各キャラに順位を割り当て（同歩数は同順位）
  let displayRank = 0;
  let prevSteps = -1;
  const ranked = sorted.map((c, idx) => {
    const s = state.steps[c.id];
    if (s !== prevSteps) {
      displayRank = idx + 1;
      prevSteps = s;
    }
    return { ...c, steps: s, rank: displayRank };
  });

  // === 表彰台描画 ===
  // 1〜3位の枠を初期化
  [1, 2, 3].forEach(r => {
    const slot = document.getElementById('podium-' + r);
    slot.querySelector('.podium-character').innerHTML = '';
    slot.classList.remove('empty');
  });

  // 順位ごとにキャラを振り分け（同順位は複数キャラ同居）
  const byRank = { 1: [], 2: [], 3: [] };
  ranked.forEach(r => {
    if (byRank[r.rank]) byRank[r.rank].push(r);
  });

  [1, 2, 3].forEach(rank => {
    const slot = document.getElementById('podium-' + rank);
    const chars = byRank[rank];
    if (chars.length === 0) {
      // 同順位タイで誰もいない枠は非表示
      slot.classList.add('empty');
      return;
    }
    const charsEl = slot.querySelector('.podium-character');
    charsEl.innerHTML = chars.map(c => `
      <div class="podium-char-card">
        <img class="podium-char-img" src="${CHAR_IMG[c.id]}" alt="${c.name}">
        <div class="podium-name">${c.name}</div>
        <div class="podium-steps">${c.steps}歩</div>
      </div>
    `).join('');
  });

  // === ランキングリスト（詳細情報用） ===
  const rankingEl = $('#ranking');
  rankingEl.innerHTML = '';

  ranked.forEach(r => {
    const li = document.createElement('li');
    if (r.rank === 1) li.classList.add('first');

    const goalR = state.goalRound[r.id];
    const detail = goalR
      ? `${r.steps}歩 / ${goalR}ラウンド目にゴール`
      : `${r.steps}歩`;

    li.innerHTML = `
      <span class="rank-num">${r.rank}位</span>
      <div class="rank-info">
        <div class="rank-name">${r.name}</div>
        <div class="rank-detail">${detail}</div>
      </div>
    `;
    rankingEl.appendChild(li);
  });

  showScreen('result');
}

// ============================================================
// ゲームリセット
// ============================================================
function resetGame() {
  state.round = 0;
  state.steps = { player: 0, cpu1: 0, cpu2: 0 };
  state.goalRound = { player: null, cpu1: null, cpu2: null };
  state.skipNext = { player: false, cpu1: false, cpu2: false };
  state.busy = false;

  $('#round-number').textContent = '1';
  CHARS.forEach(c => {
    const marker = $('#marker-' + c.id);
    marker.classList.remove('goal', 'skipping');
    // アニメーション無しで初期位置に戻す
    marker.style.transition = 'none';
    marker.style.left = 'calc(0% - 12px)';
    void marker.offsetWidth;
    marker.style.transition = '';

    $('#step-' + c.id).textContent = '0';
    const handEl = $('#hand-' + c.id);
    handEl.textContent = '？';
    handEl.classList.remove('win-glow', 'pop-in');
  });
  // 残ったポップアップを除去
  document.querySelectorAll('.step-popup').forEach(el => el.remove());

  const area = $('#result-area');
  area.textContent = '';
  area.className = 'result-area';

  disableHandButtons(false);
  hideSkipArea();
}

// ============================================================
// イベント登録
// ============================================================
$('#btn-start').addEventListener('click', () => {
  playSe('button');
  resetGame();
  showScreen('game');
});

$('#btn-restart').addEventListener('click', () => {
  playSe('button');
  resetGame();
  showScreen('title');
});

document.querySelectorAll('.hand-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    playSe('button');
    const hand = btn.dataset.hand;
    playRound(hand);
  });
});

// 「次のラウンドへ」ボタン（プレイヤーお休み時用）
$('#btn-next').addEventListener('click', () => {
  playSe('button');
  playRound(null);
});

// ミュートボタン
$('#btn-mute').addEventListener('click', toggleMute);

// 初期マーカー位置 & ミュートボタン表示反映
//   data-screen は HTML 側で初期値設定済み
window.addEventListener('load', () => {
  updateMuteButton();
  CHARS.forEach(c => {
    const marker = $('#marker-' + c.id);
    marker.style.transition = 'none';
    marker.style.left = 'calc(0% - 12px)';
    void marker.offsetWidth;
    marker.style.transition = '';
  });
});

// 注：タイトルBGMは初回起動時には鳴らない（ブラウザのautoplay制限のため）。
//     ユーザーがゲームスタートボタンを押した時点で AudioContext が解放され、
//     以降の画面遷移（リザルト→もう一度でタイトルに戻った時など）からBGMが鳴る。
//     ミュートボタンを押した場合も BGM が起動する。
