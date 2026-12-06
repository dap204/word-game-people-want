// WORDFORGE screenshot staging: ?shot=title|play|win|sprint|howto drives the real UI
// into the states captured for the entry screenshots. Everything shown is a genuine
// render of the game — the play shot applies real moves through the engine (including
// a real hammer leap), the win shot completes a real puzzle along a legal ladder,
// and the sprint shot forges through the real sprint flow.
import { puzzleById, puzzlesForTier, neighboursOf, useQuench, armHammer, matchingLetters, SCORE_HAMMER } from './engine.js';

// Seed a mid-journey save so every staged screen shows the game as a returning
// player sees it: 23 of 60 puzzles forged (all Ember, three Forge), a live
// streak, three achievements earned, a sprint best and today's daily done.
// The render is still the game's own — only the save data is staged, exactly
// as the sprint clock is frozen below.
function seedProgress(save) {
  const solved = {};
  const book = [...puzzlesForTier('Ember'), ...puzzlesForTier('Forge').slice(0, 3)];
  book.forEach((p, i) => {
    solved[p.id] = { stars: i % 4 === 3 ? 2 : 3, best: i % 4 === 3 ? 82 : 100 };
  });
  save.solved = solved;
  save.streak = 4;
  save.hammerlessSolves = 6;
  save.bestSprint = 340;
  save.achievements = ['first-forge', 'perfect-path', 'hammerless'];
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  save.dailyDone[`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`] = 92;
}

// Shortest path from `from` to `to` that never steps on a banned word
// (the engine forbids repeating a word already in the ladder).
function pathAvoiding(from, to, banned) {
  const parent = new Map();
  const seen = new Set([from]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === to) break;
    for (const nb of neighboursOf(cur)) {
      if (!seen.has(nb) && !banned.has(nb)) {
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

export function applyShotStaging(shot, api) {
  seedProgress(api.save);
  if (shot === 'title') {
    api.setScreen('title');
    return;
  }
  if (shot === 'howto') {
    api.setScreen('title');
    document.getElementById('howto')?.scrollIntoView();
    return;
  }
  if (shot === 'play') {
    // A mid-ladder moment on an Anvil puzzle (BEASTS → HORSED, par 7): two
    // one-letter moves, then a real hammer leap ROASTS → ROUSES that changes
    // two letters at once — both changed tiles glow in the ladder.
    const puzzle = puzzleById('anvil-15');
    api.startPuzzle(puzzle, 'forge');
    const state = api.getState();
    api.tryMove(state, puzzle.path[1]); // beasts -> boasts
    api.tryMove(state, puzzle.path[2]); // boasts -> roasts
    armHammer(state);
    api.tryMove(state, 'rouses'); // hammer leap: roasts -> rouses
    useQuench(state); // the quench hint line shows the next word on the shortest finish
    api.resetDraft();
    const matched = matchingLetters('rouses', puzzle.target);
    api.setFeedback({
      kind: 'good',
      text: `ROUSES hammer-forged (−${SCORE_HAMMER}). ${matched}/${puzzle.len} letters match ${puzzle.target.toUpperCase()}.`,
    });
    api.render();
    return;
  }
  if (shot === 'sprint') {
    // Sprint mid-run: forge the first Ember puzzle through the real sprint
    // flow, step into the next one, and freeze the clock at 47 seconds so
    // the timer bar, score and solved count all show a run in progress.
    api.startSprint();
    const first = api.getState().puzzle;
    for (let i = 1; i < first.path.length; i++) api.forgeWord(first.path[i]);
    const next = api.getState().puzzle;
    api.forgeWord(next.path[1]);
    api.setSprintTimeLeft(47);
    return;
  }
  if (shot === 'win') {
    // A completed ladder with one honest detour and one quench, so the score
    // breakdown and the path comparison both tell a story.
    const puzzle = puzzleById('ember-1');
    api.startPuzzle(puzzle, 'forge');
    const state = api.getState();
    useQuench(state);
    api.tryMove(state, puzzle.path[1]);
    const banned = new Set([puzzle.path[0], puzzle.path[1]]);
    let rest = null;
    let bestTotal = Infinity;
    for (const detour of neighboursOf(puzzle.path[1])) {
      if (banned.has(detour) || detour === puzzle.target) continue;
      const candidate = pathAvoiding(detour, puzzle.target, banned);
      if (!candidate) continue;
      const total = 1 + candidate.length; // move to path[1], detour, then candidate's steps
      if (total > puzzle.par && total < bestTotal) {
        bestTotal = total;
        rest = candidate;
      }
    }
    if (rest) {
      api.tryMove(state, rest[0]);
      for (let i = 1; i < rest.length; i++) api.tryMove(state, rest[i]);
    }
    if (!rest) {
      for (let i = 2; i < puzzle.path.length; i++) api.tryMove(state, puzzle.path[i]);
    }
    state.solved = true;
    api.onSolvedVisual();
    return;
  }
  api.setScreen('title');
}
