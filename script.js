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

const CHARS = [
  { id: 'player', name: 'プレイヤー' },
  { id: 'cpu1',   name: 'Sakura'    },
  { id: 'cpu2',   name: 'Yuri'      },
];

// ---------- グローバル state ----------
const state = {
  round: 0,
  steps: { player: 0, cpu1: 0, cpu2: 0 },
  goalRound: { player: null, cpu1: null, cpu2: null }, // ゴール到達ラウンド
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
}

// ============================================================
// じゃんけん判定
//   hands = { player: 'gu', cpu1: 'choki', cpu2: 'gu' }
//   戻り値: { winners: ['player', 'cpu2'], winnerHand: 'gu' }
//           winners が [] のときは あいこ
// ============================================================
function judge(hands) {
  const ids = CHARS.map(c => c.id);
  const uniqueHands = [...new Set(ids.map(id => hands[id]))];

  // 全員同じ手 or 3種揃い → あいこ
  if (uniqueHands.length === 1 || uniqueHands.length === 3) {
    return { winners: [], winnerHand: null };
  }

  // 2種のみ → どちらが勝ちか判定
  const [a, b] = uniqueHands;
  const winnerHand = beats(a, b) ? a : b;
  const winners = ids.filter(id => hands[id] === winnerHand);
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

  // 案B：CPU2体の手をスロットマシン的に切り替え
  const slotInterval = setInterval(() => {
    $('#hand-cpu1').textContent = HAND_ICON[pickRandomHand()];
    $('#hand-cpu2').textContent = HAND_ICON[pickRandomHand()];
  }, 80);

  // 「じゃん」「けん」「ぽん！」を順に表示
  const phrases = ['じゃん', 'けん', 'ぽん！'];
  for (const phrase of phrases) {
    text.textContent = phrase;
    text.classList.remove('pop');
    void text.offsetWidth; // 強制リフロー（アニメ再生のため）
    text.classList.add('pop');
    await sleep(500);
  }

  // スロット停止 & 最終手を確定表示（バウンス付き）
  clearInterval(slotInterval);
  ['cpu1', 'cpu2'].forEach(id => {
    const el = $('#hand-' + id);
    el.textContent = HAND_ICON[finalHands[id]];
    el.classList.remove('pop-in');
    void el.offsetWidth;
    el.classList.add('pop-in');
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
// ============================================================
async function playRound(playerHand) {
  if (state.busy) return;
  state.busy = true;
  disableHandButtons(true);

  state.round++;
  $('#round-number').textContent = state.round;

  // 前ラウンドの演出をクリア
  document.querySelectorAll('.hand-icon').forEach(el => {
    el.classList.remove('win-glow', 'pop-in');
  });
  const area = $('#result-area');
  area.classList.remove('show', 'win', 'lose', 'aiko');
  area.textContent = '';

  // 各キャラの手を決定（CPUは内部で確定済み）
  const hands = {
    player: playerHand,
    cpu1: pickRandomHand(),
    cpu2: pickRandomHand(),
  };

  // プレイヤーの手は即座にバウンス表示
  const playerHandEl = $('#hand-player');
  playerHandEl.textContent = HAND_ICON[playerHand];
  playerHandEl.classList.remove('pop-in');
  void playerHandEl.offsetWidth;
  playerHandEl.classList.add('pop-in');

  // 案A + 案B：カウントダウン演出
  await runCountdown(hands);

  // 判定
  const { winners, winnerHand } = judge(hands);

  // 結果処理
  if (winners.length === 0) {
    showResult('あいこ！誰も進まない', 'aiko');
    await sleep(800);
  } else {
    const advance = STEPS[winnerHand];

    // 案D：勝者の手をゴールド光らせ + ポップアップ
    winners.forEach(id => {
      $('#hand-' + id).classList.add('win-glow');
      showStepPopup(id, advance);
      state.steps[id] += advance;
    });

    // 結果テキスト（案G：ドン！表示）
    let msg;
    if (winners.includes('player')) {
      msg = `あなたの勝利！ ${HAND_LABEL[winnerHand]}で +${advance}歩前進`;
      showResult(msg, 'win');
    } else {
      const names = winners.map(id => CHARS.find(c => c.id === id).name).join('・');
      msg = `${names}の勝利！ ${HAND_LABEL[winnerHand]}で +${advance}歩前進`;
      showResult(msg, 'lose');
    }

    // ポップアップを見せる時間を確保
    await sleep(500);

    // マーカー移動アニメーション → 完了を待つ
    await moveMarkers(winners);
  }

  // ゴール判定
  const goalReached = CHARS.filter(c => state.steps[c.id] >= GOAL);
  if (goalReached.length > 0) {
    goalReached.forEach(c => {
      if (state.goalRound[c.id] === null) {
        state.goalRound[c.id] = state.round;
      }
      $('#marker-' + c.id).classList.add('goal');
    });
    setTimeout(showResultScreen, 1800);
    return;
  }

  // 次ラウンドへ
  state.busy = false;
  disableHandButtons(false);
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
  // ソート: 歩数降順、同歩数は同順位（タイブレーカーなし）
  const sorted = [...CHARS].sort((a, b) => state.steps[b.id] - state.steps[a.id]);

  const rankingEl = $('#ranking');
  rankingEl.innerHTML = '';

  let currentRank = 0;
  let prevSteps = -1;
  let displayRank = 0;

  sorted.forEach((c, idx) => {
    const s = state.steps[c.id];
    if (s !== prevSteps) {
      displayRank = idx + 1;
      prevSteps = s;
    }
    currentRank = displayRank;

    const li = document.createElement('li');
    if (currentRank === 1) li.classList.add('first');

    const goalR = state.goalRound[c.id];
    const detail = goalR
      ? `${s}歩 / ${goalR}ラウンド目にゴール`
      : `${s}歩`;

    li.innerHTML = `
      <span class="rank-num">${currentRank}位</span>
      <div class="rank-info">
        <div class="rank-name">${c.name}</div>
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
  state.busy = false;

  $('#round-number').textContent = '1';
  CHARS.forEach(c => {
    const marker = $('#marker-' + c.id);
    marker.classList.remove('goal');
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
}

// ============================================================
// イベント登録
// ============================================================
$('#btn-start').addEventListener('click', () => {
  resetGame();
  showScreen('game');
});

$('#btn-restart').addEventListener('click', () => {
  resetGame();
  showScreen('title');
});

document.querySelectorAll('.hand-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const hand = btn.dataset.hand;
    playRound(hand);
  });
});

// 初期背景＆マーカー位置
window.addEventListener('load', () => {
  document.body.dataset.screen = 'title';
  CHARS.forEach(c => {
    const marker = $('#marker-' + c.id);
    marker.style.transition = 'none';
    marker.style.left = 'calc(0% - 12px)';
    void marker.offsetWidth;
    marker.style.transition = '';
  });
});
