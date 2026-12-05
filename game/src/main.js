// WORDFORGE main: screen flow (title → select → forge → win), the three modes,
// save data in localStorage, achievements, the sprint clock, and ?shot= staging
// used to capture the entry screenshots from real renders of this page.
import {
  newPuzzleState, tryMove, undoMove, armHammer, useQuench, scoreFor, starsFor,
  puzzlesForTier, puzzleById, dailyPuzzle, dailyNumber, seededRng, currentWord,
  matchingLetters,
} from './engine.js';
import {
  headerHtml, titleHtml, selectHtml, playHtml, winHtml, giveUpHtml, sprintEndHtml, toastHtml,
} from './render.js';
import { attachKeyboard, attachPlayClicks } from './input.js';
import { setMuted, playClink, playHammer, playQuench, playError, playWin, playClick } from './audio.js';
import { applyShotStaging } from './shots.js';

const SAVE_KEY = 'wordforge-v1';
const SPRINT_SECONDS = 90;

function defaultSave() {
  return {
    solved: {}, // puzzleId -> { stars, best }
    achievements: [],
    streak: 0,
    hammerlessSolves: 0,
    bestSprint: 0,
    dailyDone: {}, // 'YYYY-MM-DD' -> score
    muted: false,
  };
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return { ...defaultSave(), ...JSON.parse(raw) };
  } catch {
    return defaultSave();
  }
}

function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}

const save = loadSave();
setMuted(save.muted);

const app = document.getElementById('app');
const statusEl = document.getElementById('status');

let screen = 'title'; // title | select | play | win | giveup | sprint-end
let mode = 'forge'; // forge | sprint | daily
let tierName = 'Ember';
let state = null; // engine puzzle state
let draft = [];
let selected = 0;
let feedback = { kind: 'info', text: '' };
let sprint = null; // { timeLeft, total, score, solvedCount, bestStreak, queue, timerId }
let toastTimer = null;

function todayText() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function announce(text) {
  statusEl.textContent = text;
}

function showToast(text) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  document.body.insertAdjacentHTML('beforeend', toastHtml(text));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => document.querySelector('.toast')?.remove(), 3600);
}

function unlock(id, label) {
  if (save.achievements.includes(id)) return;
  save.achievements.push(id);
  showToast(`🏆 Achievement unlocked: ${label}`);
}

function resetDraft() {
  draft = [...currentWord(state)];
  // Start selection on the first tile that does not yet match the target.
  const target = state.puzzle.target;
  const firstMiss = draft.findIndex((ch, i) => ch !== target[i]);
  selected = firstMiss === -1 ? 0 : firstMiss;
}

function startPuzzle(puzzle, nextMode) {
  mode = nextMode;
  state = newPuzzleState(puzzle);
  resetDraft();
  feedback = { kind: 'info', text: `Forge ${puzzle.start.toUpperCase()} into ${puzzle.target.toUpperCase()} — one letter at a time. Par ${puzzle.par}.` };
  screen = 'play';
  render();
}

function startSprint() {
  const rng = seededRng('sprint-' + Date.now());
  const queue = puzzlesForTier('Ember').slice();
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  sprint = { timeLeft: SPRINT_SECONDS, total: SPRINT_SECONDS, score: 0, solvedCount: 0, bestStreak: save.streak, queue, timerId: null };
  sprint.timerId = setInterval(() => {
    sprint.timeLeft -= 0.25;
    if (sprint.timeLeft <= 0) {
      sprint.timeLeft = 0;
      endSprint();
      return;
    }
    if (screen === 'play') renderSprintChrome();
  }, 250);
  startPuzzle(sprint.queue[0], 'sprint');
}

function endSprint() {
  clearInterval(sprint.timerId);
  if (sprint.score > save.bestSprint) save.bestSprint = sprint.score;
  persist();
  screen = 'sprint-end';
  render();
}

function stopSprintClock() {
  if (sprint?.timerId) clearInterval(sprint.timerId);
  sprint = null;
}

function onSolved() {
  const score = scoreFor(state, save.streak);
  const stars = starsFor(state);
  const prev = save.solved[state.puzzle.id];
  save.solved[state.puzzle.id] = {
    stars: Math.max(prev?.stars ?? 0, stars),
    best: Math.max(prev?.best ?? 0, score.total),
  };
  save.streak += 1;
  if (state.hammersUsed === 0) save.hammerlessSolves += 1;
  unlock('first-forge', 'First Forge');
  if (score.moves <= state.puzzle.par) unlock('perfect-path', 'Perfect Path');
  if (save.hammerlessSolves >= 5) unlock('hammerless', 'Hammerless ×5');
  if (save.streak >= 5) unlock('streak-5', 'Streak ×5');
  if (mode === 'daily') save.dailyDone[todayText()] = score.total;
  if (mode === 'sprint') {
    sprint.score += score.total;
    sprint.solvedCount += 1;
    sprint.bestStreak = Math.max(sprint.bestStreak, save.streak);
  }
  persist();
  playWin();
  announce(`Forged! ${score.total} points, ${stars} stars.`);
  if (mode === 'sprint') {
    sprint.queue.shift();
    if (sprint.queue.length === 0) sprint.queue = puzzlesForTier('Ember').slice();
    startPuzzle(sprint.queue[0], 'sprint');
    feedback = { kind: 'good', text: `Forged +${score.total}! Next: ${state.puzzle.start.toUpperCase()} → ${state.puzzle.target.toUpperCase()}.` };
    render();
    return;
  }
  screen = 'win';
  render();
}

function onGiveUp() {
  state.gaveUp = true;
  save.streak = 0;
  persist();
  playError();
  if (mode === 'sprint') {
    sprint.queue.shift();
    if (sprint.queue.length === 0) sprint.queue = puzzlesForTier('Ember').slice();
    startPuzzle(sprint.queue[0], 'sprint');
    feedback = { kind: 'bad', text: 'Skipped. The clock is still running!' };
    render();
    return;
  }
  screen = 'giveup';
  render();
}

// ---- play handlers ----
const handlers = {
  isPlayScreen: () => screen === 'play',
  typeLetter(letter) {
    if (screen !== 'play') return;
    draft[selected] = letter.toLowerCase();
    playClick();
    if (selected < draft.length - 1) selected++;
    render();
  },
  selectTile(index) {
    if (screen !== 'play') return;
    selected = index;
    playClick();
    render();
  },
  moveSelection(delta) {
    if (screen !== 'play') return;
    selected = Math.max(0, Math.min(draft.length - 1, selected + delta));
    render();
  },
  backspace() {
    if (screen !== 'play') return;
    draft[selected] = currentWord(state)[selected];
    if (selected > 0) selected--;
    render();
  },
  forge() {
    if (screen !== 'play') return;
    const wasHammer = state.hammerArmed;
    const result = tryMove(state, draft.join(''));
    if (!result.ok) {
      feedback = { kind: 'bad', text: result.reason };
      playError();
      render();
      shakeTiles();
      return;
    }
    if (wasHammer) playHammer(); else playClink(state.path.length);
    if (state.solved) { onSolved(); return; }
    const matched = matchingLetters(currentWord(state), state.puzzle.target);
    feedback = {
      kind: 'good',
      text: wasHammer
        ? `${currentWord(state).toUpperCase()} hammer-forged (−25). ${matched}/${state.puzzle.len} letters match ${state.puzzle.target.toUpperCase()}.`
        : `${currentWord(state).toUpperCase()} forged. ${matched}/${state.puzzle.len} letters match ${state.puzzle.target.toUpperCase()}.`,
    };
    resetDraft();
    render();
    popTiles();
  },
  hammer() {
    if (screen !== 'play') return;
    const result = armHammer(state);
    feedback = { kind: result.ok ? 'info' : 'bad', text: result.reason };
    if (result.ok) playClick(); else playError();
    render();
  },
  quench() {
    if (screen !== 'play') return;
    const result = useQuench(state);
    feedback = { kind: result.ok ? 'info' : 'bad', text: result.reason };
    if (result.ok) playQuench(); else playError();
    render();
  },
  undo() {
    if (screen !== 'play') return;
    if (undoMove(state)) {
      feedback = { kind: 'info', text: `Undone. Back at ${currentWord(state).toUpperCase()}.` };
      resetDraft();
      playClick();
    } else {
      feedback = { kind: 'bad', text: 'Nothing to undo.' };
      playError();
    }
    render();
  },
  giveUp() {
    if (screen !== 'play') return;
    onGiveUp();
  },
  back() {
    if (screen === 'play' || screen === 'win' || screen === 'giveup' || screen === 'sprint-end') {
      stopSprintClock();
      screen = mode === 'forge' && screen !== 'sprint-end' ? 'select' : 'title';
      if (screen === 'title') mode = 'forge';
      render();
      return;
    }
    if (screen === 'select') { screen = 'title'; render(); }
  },
};

function shakeTiles() {
  document.querySelectorAll('.tile').forEach((el) => {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  });
}

function popTiles() {
  document.querySelectorAll('.tile').forEach((el) => el.classList.add('pop'));
}

// Re-render only the timer bar + HUD during sprint ticks (keeps tile focus stable).
function renderSprintChrome() {
  const fill = document.querySelector('.timer-fill');
  if (fill && sprint) fill.style.width = `${Math.max(0, (sprint.timeLeft / sprint.total) * 100)}%`;
  const chip = document.querySelector('.panel .chip');
  if (chip && sprint && screen === 'play') {
    chip.textContent = `SPRINT · ${Math.ceil(sprint.timeLeft)}s · ${sprint.score} PTS · SOLVED ${sprint.solvedCount}`;
  }
}

function render() {
  const dateText = todayText();
  const daily = { dateText, number: dailyNumber(dateText), puzzle: dailyPuzzle(dateText) };
  let body = '';
  if (screen === 'title') body = titleHtml(save, daily);
  else if (screen === 'select') body = selectHtml(save, tierName, puzzlesForTier(tierName));
  else if (screen === 'play') {
    body = playHtml({ state, draft, selected, feedback, mode, sprint, dailyNumber: daily.number });
  } else if (screen === 'win') {
    body = winHtml({ state, score: scoreFor(state, Math.max(0, save.streak - 1)), stars: starsFor(state), mode });
  } else if (screen === 'giveup') body = giveUpHtml({ state });
  else if (screen === 'sprint-end') body = sprintEndHtml(sprint, save);
  app.innerHTML = headerHtml(save) + body;
  bindScreenEvents(daily);
}

function bindScreenEvents(daily) {
  const muteBtn = document.getElementById('mute-btn');
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      save.muted = !save.muted;
      setMuted(save.muted);
      persist();
      render();
    });
  }
  if (screen === 'title') {
    document.getElementById('mode-forge')?.addEventListener('click', () => { playClick(); screen = 'select'; render(); });
    document.getElementById('mode-sprint')?.addEventListener('click', () => { playClick(); startSprint(); });
    document.getElementById('mode-daily')?.addEventListener('click', () => { playClick(); startPuzzle(daily.puzzle, 'daily'); });
  }
  if (screen === 'select') {
    document.querySelectorAll('[data-tier]').forEach((el) =>
      el.addEventListener('click', () => { tierName = el.dataset.tier; playClick(); render(); }));
    document.querySelectorAll('[data-puzzle]').forEach((el) =>
      el.addEventListener('click', () => { playClick(); startPuzzle(puzzleById(el.dataset.puzzle), 'forge'); }));
    document.getElementById('back-btn')?.addEventListener('click', handlers.back);
  }
  if (screen === 'play') attachPlayClicks(app, handlers);
  if (screen === 'win' || screen === 'giveup') {
    document.getElementById('back-btn')?.addEventListener('click', handlers.back);
    document.getElementById('replay-btn')?.addEventListener('click', () => startPuzzle(state.puzzle, mode));
    document.getElementById('next-btn')?.addEventListener('click', () => {
      const list = puzzlesForTier(state.puzzle.tier);
      const idx = list.findIndex((p) => p.id === state.puzzle.id);
      startPuzzle(list[(idx + 1) % list.length], 'forge');
    });
  }
  if (screen === 'sprint-end') {
    document.getElementById('back-btn')?.addEventListener('click', handlers.back);
    document.getElementById('sprint-again-btn')?.addEventListener('click', startSprint);
  }
}

attachKeyboard(handlers);

// Screenshot staging (?shot=title|play|win|sprint|howto) drives the real UI into
// the states captured for the entry; normal play never passes a shot parameter.
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  applyShotStaging(shot, {
    save,
    startPuzzle,
    startSprint,
    forgeWord(word) {
      // Type the word into the draft and forge it, exactly as Enter would.
      draft = [...word.toLowerCase()];
      handlers.forge();
    },
    getSprint: () => sprint,
    setSprintTimeLeft(seconds) {
      if (sprint) { sprint.timeLeft = seconds; render(); }
    },
    setScreen(next) { screen = next; render(); },
    getState: () => state,
    setFeedback(next) { feedback = next; },
    render,
    resetDraft,
    tryMove,
    currentWord,
    scoreFor,
    starsFor,
    onSolvedVisual() {
      // Show the win screen without touching saved progress.
      screen = 'win';
      render();
    },
  });
} else {
  render();
}
