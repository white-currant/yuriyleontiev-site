// Одинаковые правила в Telegram и при проверке партии в Worker.
// Уровень n даёт 2^n − 1. После хода появляется одно растение.
export const goal = 11;
export const value = n => 2 ** n - 1;

export function spawnLevel(peak, roll) {
  if (peak >= 6 && roll < .05) return 3;
  if (peak >= 3 && roll < (peak >= 6 ? .20 : .10)) return 2;
  return 1;
}

function sow(game) {
  let x = game.seed;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  game.seed = x >>> 0;
  const slots = [];
  game.cells.forEach((n,i) => { if (!n) slots.push(i); });
  game.born = slots[game.seed % slots.length];
  game.cells[game.born] = spawnLevel(game.peak, game.seed / 4294967296);
}

export function start(seed) {
  const game = { cells: Array(16).fill(0), seed, peak: 1, moves: "", done: false };
  sow(game);
  sow(game);
  return game;
}

const lines = [0,1,2,3].map(dir => Array.from({length:4}, (_,r) =>
  Array.from({length:4}, (_,k) => {
    const p = dir < 2 ? k : 3-k;
    return dir % 2 ? p*4+r : r*4+p;
  }))); // влево, вверх, вправо, вниз

export function move(game, dir) {
  if (game.done || !lines[dir]) return false;
  const a = game.cells, next = Array(16).fill(0), travel = [], merged = [];
  for (const line of lines[dir]) {
    let j = 0;
    const src = line.filter(i => a[i]);
    for (let k=0; k<src.length; k++) {
      const from = src[k], to = line[j++];
      next[to] = a[from];
      travel.push([from,to]);
      if (a[from] === a[src[k+1]]) {
        next[to]++;
        travel.push([src[++k],to]);
        merged.push(to);
      }
    }
  }
  if (a.every((n,i) => n === next[i])) return false;
  game.cells = next;
  game.moves += dir;
  game.peak = Math.max(...next);
  game.born = -1;
  if (game.peak < goal) sow(game);
  game.done = game.peak === goal || next.every((n,i) =>
    n && (i%4 === 3 || n !== next[i+1]) && n !== next[i+4]);
  return { travel, merged };
}

export function replay(seed, moves) {
  // При 1024 единицах и отсутствии 11-го уровня игра ещё возможна,
  // но ёмкость поля без победы не превышает 16 × 512.
  if (typeof moves !== "string" || moves.length > 8192 || /[^0-3]/.test(moves)) return null;
  const game = start(seed);
  for (const dir of moves) if (!move(game, Number(dir))) return null;
  return game;
}
