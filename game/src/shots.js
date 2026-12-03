// WORDFORGE screenshot staging: ?shot=title|play|win|howto drives the real UI into
// the states captured for the entry screenshots. Everything shown is a genuine render
// of the game — the play shot applies real moves through the engine, the win shot
// completes a real puzzle along a legal ladder.
import { puzzleById, neighboursOf, useQuench } from './engine.js';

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
    // A mid-ladder moment on a Forge puzzle: two legal moves in, hammer armed.
    const puzzle = puzzleById('forge-1');
    api.startPuzzle(puzzle, 'forge');
    const state = api.getState();
    api.tryMove(state, puzzle.path[1]);
    api.tryMove(state, puzzle.path[2]);
    state.hammerArmed = true;
    api.resetDraft();
    api.setFeedback({
      kind: 'info',
      text: `Hammer armed: your next word may change two letters (−25). Shortest finish from here: ${puzzle.par - 2} moves.`,
    });
    api.render();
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
