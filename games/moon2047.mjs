// Одинаковые правила в Telegram и при проверке партии в Worker.
export const expandAt = 9;
export const expandAgainAt = 11;
export const originalLimit = 11;
export const maxLevel = 36 + 3; // 36 клеток, самый высокий выпадающий уровень — третий.

export function spawnLevel(peak, roll, boosted = true) {
  if (boosted && peak >= 14) return roll < .30 ? 3 : 2;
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
  let empty = 0;
  for (const n of game.cells) if (!n) empty++;
  let slot = game.seed % empty;
  for (let i=0; i<game.cells.length; i++) {
    if (!game.cells[i] && slot-- === 0) {
      game.born=i;
      game.cells[i]=spawnLevel(game.peak,game.seed / 4294967296,game.boosted);
      return;
    }
  }
}

export function start(seed, legacy=false, threshold=expandAt, staged=false, boosted=false) {
  const game = { cells: Array(16).fill(0), size:4, legacy, threshold:legacy ? originalLimit : threshold, staged, boosted, seed, peak:1, moves:"", done:false };
  sow(game);
  sow(game);
  return game;
}

function lines(size) {
  return [0,1,2,3].map(dir => Array.from({length:size}, (_,r) =>
    Array.from({length:size}, (_,k) => {
      const p = dir < 2 ? k : size-1-k;
      return dir % 2 ? p*size+r : r*size+p;
    })));
}
const boards = {4:lines(4), 5:lines(5), 6:lines(6)};

export function replayRun(seed, moves, run) {
  const boosted=run.startsWith("v5:");
  const staged=boosted || run.startsWith("v4:");
  const legacy=!/^v[2345]:/.test(run);
  const threshold=staged||run.startsWith("v3:")?expandAt:originalLimit;
  return replay(seed,moves,legacy,threshold,staged,boosted);
}

// В старой партии "|" разделяет сохранённые ходы и ходы после обновления.
// Одна строка сохраняется атомарно и отправляется на проверку без отдельного запроса.
export function resumeRun(seed, saved, run) {
  const game=replayRun(seed,saved,run);
  if (game && !game.legacy && !game.boosted && !game.done) {
    game.boostFrom=game.moves.length;
    game.boosted=true;
  }
  return game;
}

export function recordedMoves(game) {
  const n=game.boostFrom;
  return n==null ? game.moves : game.moves.slice(0,n)+"|"+game.moves.slice(n);
}

// При проверке длинной записи не создаём объекты для анимации каждого хода.
function shift(game, dir, scratch) {
  const lines = boards[game.size][dir];
  if (game.done || !lines) return false;
  const a=game.cells, next=scratch || Array(a.length);
  next.fill(0);
  const step=scratch ? null : {travel:[],merged:[],beforeExpansion:null};
  let changed=false, peak=game.peak;
  for (const line of lines) {
    let j=0, pending=0;
    for (const from of line) {
      const n=a[from];
      if (!n) continue;
      const merge=pending===n;
      const to=merge ? line[j-1] : line[j++];
      next[to]=merge ? n+1 : n;
      pending=merge ? 0 : n;
      if (from!==to) changed=true;
      if (next[to]>peak) peak=next[to];
      if (step) {
        step.travel.push([from,to]);
        if (merge) step.merged.push(to);
      }
    }
  }
  if (!changed) return false;
  game.cells=next;
  game.peak=peak;
  game.born=-1;
  const oldSize=game.size;
  const nextSize=oldSize===4 && peak>=game.threshold ? (game.staged?5:6)
    : oldSize===5 && peak>=expandAgainAt ? 6 : oldSize;
  if (nextSize!==oldSize) {
    if (game.legacy) {
      game.done=true;
      return step || true;
    }
    const offset=nextSize===5?0:1;
    if(step){
      step.beforeExpansion=next;
      step.expansionOffset=offset;
    }
    game.size=nextSize;
    game.cells=Array(nextSize*nextSize).fill(0);
    next.forEach((n,i)=>{
      game.cells[(Math.floor(i/oldSize)+offset)*nextSize+i%oldSize+offset]=n;
    });
  }
  sow(game);
  const size=game.size;
  game.done=game.cells.every((n,i,cells)=>n && (i%size===size-1 || n!==cells[i+1]) && n!==cells[i+size]);
  return step || true;
}

export function move(game,dir) {
  const step=shift(game,dir,null);
  if (step) game.moves+=dir;
  return step;
}

export function replay(seed,moves,legacy=false,threshold=expandAt, staged=false, boosted=false) {
  if (typeof moves!=="string" || (legacy && moves.length>8192)) return null;
  const game=start(seed,legacy,threshold,staged,boosted);
  let scratch=Array(16);
  for (let i=0;i<moves.length;i++) {
    if (moves[i]==="|") {
      if (legacy || game.boosted || game.done) return null;
      game.boostFrom=i;
      game.boosted=true;
      continue;
    }
    const prev=game.cells;
    if (!shift(game,moves.charCodeAt(i)-48,scratch)) return null;
    scratch=prev.length===game.cells.length ? prev : Array(game.cells.length);
  }
  game.moves=moves.replace("|","");
  return game;
}
