// WORDFORGE engine: the word graph, shortest-path search, puzzle state and scoring.
// A move changes exactly one letter (or two with a hammer) and must land on a real word
// from the forge book (words.js). Par is the BFS shortest path, precomputed per puzzle.
import { WORDS4, WORDS5, WORDS6 } from './words.js';
import { PUZZLES } from './puzzles.js';

export const PUZZLE_COUNT = PUZZLES.length; // 60 puzzles: 20 per tier (Ember, Forge, Anvil)
export const HAMMERS_PER_PUZZLE = 3;
export const QUENCHES_PER_PUZZLE = 2;
export const SCORE_BASE = 100;
export const SCORE_OVER_PAR = 8;
export const SCORE_HAMMER = 25;
export const SCORE_QUENCH = 10;
export const SCORE_MINIMUM = 10;

const WORD_SETS = {
  4: new Set(WORDS4.split(' ')),
  5: new Set(WORDS5.split(' ')),
  6: new Set(WORDS6.split(' ')),
};
const WORD_LISTS = { 4: [...WORD_SETS[4]], 5: [...WORD_SETS[5]], 6: [...WORD_SETS[6]] };

// The forge book: every real word a ladder step may land on, across all tiers.
export const WORD_BOOK_SIZE = WORD_LISTS[4].length + WORD_LISTS[5].length + WORD_LISTS[6].length; // 5,222 words

export function isForgeWord(word) {
  const set = WORD_SETS[word.length];
  return set !== undefined && set.has(word);
}

export function wordCount(len) {
  return WORD_SETS[len].size;
}

// Wildcard-bucket adjacency: two words are neighbours when they differ in one letter.
const graphCache = new Map();
function graphFor(len) {
  if (graphCache.has(len)) return graphCache.get(len);
  const buckets = new Map();
  for (const w of WORD_LISTS[len]) {
    for (let i = 0; i < len; i++) {
      const key = w.slice(0, i) + '*' + w.slice(i + 1);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(w);
    }
  }
  const adj = new Map();
  for (const w of WORD_LISTS[len]) {
    const ns = new Set();
    for (let i = 0; i < len; i++) {
      const key = w.slice(0, i) + '*' + w.slice(i + 1);
      for (const other of buckets.get(key)) if (other !== w) ns.add(other);
    }
    adj.set(w, [...ns]);
  }
  graphCache.set(len, adj);
  return adj;
}

export function neighboursOf(word) {
  return graphFor(word.length).get(word) ?? [];
}

// BFS shortest distance (in moves) from `from` to `to`; Infinity when unreachable.
export function shortestDistance(from, to) {
  if (from === to) return 0;
  const adj = graphFor(from.length);
  const dist = new Map([[from, 0]]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d = dist.get(cur);
    for (const nb of adj.get(cur) ?? []) {
      if (!dist.has(nb)) {
        if (nb === to) return d + 1;
        dist.set(nb, d + 1);
        queue.push(nb);
      }
    }
  }
  return Infinity;
}

// One shortest path from `from` to `to` (used to reveal the answer on give-up).
export function shortestPath(from, to) {
  const adj = graphFor(from.length);
  const parent = new Map();
  const seen = new Set([from]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === to) break;
    for (const nb of adj.get(cur) ?? []) {
      if (!seen.has(nb)) {
        seen.add(nb);
        parent.set(nb, cur);
        queue.push(nb);
      }
    }
  }
  if (!seen.has(to)) return null;
  const path = [to];
  let cur = to;
  while (parent.has(cur)) {
    cur = parent.get(cur);
    path.unshift(cur);
  }
  return path;
}

export function letterDiff(a, b) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  return diff;
}

export function matchingLetters(word, target) {
  let n = 0;
  for (let i = 0; i < word.length; i++) if (word[i] === target[i]) n++;
  return n;
}

// ---- Puzzle state ----
// state: { puzzle, path: [startWord, ...], hammersLeft, hammersUsed, quenchesLeft,
//          quenchesUsed, hammerArmed, quenchHint, quenchDistance, solved, gaveUp }
export function newPuzzleState(puzzle) {
  return {
    puzzle,
    path: [puzzle.start],
    hammersLeft: HAMMERS_PER_PUZZLE,
    hammersUsed: 0,
    quenchesLeft: QUENCHES_PER_PUZZLE,
    quenchesUsed: 0,
    hammerArmed: false,
    quenchHint: null, // next word on a shortest finish, set by useQuench
    quenchDistance: null,
    solved: false,
    gaveUp: false,
  };
}

export function currentWord(state) {
  return state.path[state.path.length - 1];
}

export function movesMade(state) {
  return state.path.length - 1;
}

// Try to forge `next` as the next word. Returns { ok, reason } and mutates state on success.
export function tryMove(state, next) {
  const cur = currentWord(state);
  const word = next.toLowerCase();
  if (state.solved || state.gaveUp) return { ok: false, reason: 'This puzzle is finished.' };
  if (word.length !== cur.length) return { ok: false, reason: 'Use the same number of letters.' };
  if (word === cur) return { ok: false, reason: 'That is the same word — change a letter.' };
  const diff = letterDiff(cur, word);
  if (diff === 2 && !state.hammerArmed) {
    return { ok: false, reason: 'Two letters changed — arm a hammer (Alt+H) for a two-letter strike.' };
  }
  if (diff > 2 || (diff === 2 && state.hammersLeft <= 0)) {
    return { ok: false, reason: 'Change exactly one letter (two with a hammer).' };
  }
  if (!isForgeWord(word)) {
    return { ok: false, reason: `"${word.toUpperCase()}" is not in the forge book.` };
  }
  if (state.path.includes(word)) {
    return { ok: false, reason: 'That word is already in your ladder.' };
  }
  if (diff === 2) {
    state.hammersLeft--;
    state.hammersUsed++;
    state.hammerArmed = false;
  }
  state.quenchHint = null; // a forged move spends the hint; the finish may have changed
  state.quenchDistance = null;
  state.path.push(word);
  if (word === state.puzzle.target) state.solved = true;
  return { ok: true, reason: state.solved ? 'Forged!' : 'Forged.' };
}

export function undoMove(state) {
  if (state.path.length <= 1 || state.solved || state.gaveUp) return false;
  state.path.pop();
  state.quenchHint = null;
  state.quenchDistance = null;
  return true;
}

export function armHammer(state) {
  if (state.hammersLeft <= 0) return { ok: false, reason: 'No hammers left.' };
  state.hammerArmed = !state.hammerArmed;
  return { ok: true, reason: state.hammerArmed ? 'Hammer armed: your next word may change two letters (−25).' : 'Hammer lowered.' };
}

// Quench: reveal the next word on a shortest finish from the current word, and
// how many moves that finish takes. The hint stays on screen until the next move.
export function useQuench(state) {
  if (state.quenchesLeft <= 0) return { ok: false, reason: 'No quenches left.' };
  const finish = shortestPath(currentWord(state), state.puzzle.target);
  if (!finish || finish.length < 2) return { ok: false, reason: 'No finish to reveal.' };
  const d = finish.length - 1;
  state.quenchesLeft--;
  state.quenchesUsed++;
  state.quenchHint = finish[1];
  state.quenchDistance = d;
  return {
    ok: true,
    distance: d,
    nextWord: finish[1],
    reason: `Quenched: shortest finish is ${d} move${d === 1 ? '' : 's'} — forge ${finish[1].toUpperCase()} next (−10).`,
  };
}

export function scoreFor(state, streak) {
  const moves = movesMade(state);
  const overPar = Math.max(0, moves - state.puzzle.par);
  const streakBonus = Math.min(streak, 5) * 5;
  const total = Math.max(
    SCORE_MINIMUM,
    SCORE_BASE - overPar * SCORE_OVER_PAR - state.hammersUsed * SCORE_HAMMER - state.quenchesUsed * SCORE_QUENCH + streakBonus,
  );
  return {
    base: SCORE_BASE,
    moves,
    par: state.puzzle.par,
    overPar,
    overParPenalty: overPar * SCORE_OVER_PAR,
    hammersUsed: state.hammersUsed,
    hammerPenalty: state.hammersUsed * SCORE_HAMMER,
    quenchesUsed: state.quenchesUsed,
    quenchPenalty: state.quenchesUsed * SCORE_QUENCH,
    streakBonus,
    total,
  };
}

export function starsFor(state) {
  const moves = movesMade(state);
  if (moves <= state.puzzle.par) return 3;
  if (moves <= state.puzzle.par + 2) return 2;
  return 1;
}

export function puzzlesForTier(tierName) {
  return PUZZLES.filter((p) => p.tier === tierName);
}

export function puzzleById(id) {
  return PUZZLES.find((p) => p.id === id);
}

export const TIERS = [
  { name: 'Ember', len: 4, blurb: '4-letter words. Short ladders, quick wins.' },
  { name: 'Forge', len: 5, blurb: '5-letter words. The classic forge.' },
  { name: 'Anvil', len: 6, blurb: '6-letter words. Long, heavy ladders.' },
];

// Deterministic RNG for Daily mode and Sprint shuffles.
export function seededRng(seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return function () {
    h |= 0; h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The Daily puzzle: same for everyone on the same local date.
export function dailyPuzzle(dateText) {
  const rng = seededRng('wordforge-daily-' + dateText);
  const index = Math.floor(rng() * PUZZLES.length);
  return PUZZLES[index];
}

export function dailyNumber(dateText) {
  const start = Date.UTC(2026, 0, 1);
  const [y, m, d] = dateText.split('-').map(Number);
  return Math.floor((Date.UTC(y, m - 1, d) - start) / 86400000) + 1;
}
