/* ============================================================
   TactIQ Studio (formerly CourtVision) — match-logic.js  (v4 · v6.2 point codes + court-map lanes)
   New in v4:
   - endPoint(match, who, how): one-tap point ending.
     who: 'A'|'B' (whose racquet ended the rally)
     how: 'winner' | 'forced' | 'unforced'
     Derives winner + four-cause taxonomy automatically:
       winner  -> that player wins, cause aggressive
                  (or 'serve' if they served and rally had 0 taps)
       forced  -> OPPONENT wins, cause aggressive (they forced it)
       unforced-> opponent wins, cause consistency
   - end_detail stored per point ('winner'|'forced_error'|
     'unforced_error'|'double_fault') for report splits.
   - Consistency % and shot-mix errors count UNFORCED errors only.
   Backward compatible with v2/v3 saved matches.
   ============================================================ */

const WIN_CAUSES = ['consistency', 'aggressive', 'serve', 'opp_double_fault'];
const LOSS_CAUSE_MAP = {
  consistency: 'unforced_error',
  aggressive: 'unreturnable',
  serve: 'unreturnable',
  opp_double_fault: 'double_fault',
};
const ZONES = ['net_play', 'middle_court', 'ahead_baseline', 'behind_baseline', 'deep'];
const LANDS = ['A', 'B', 'C', 'D'];          // v5: where the ball landed, left→right from the hitter's view
const DEPTHS = ['deep', 'mid', 'net'];        // v6.2: landing rows on the other side (deep = near their baseline)
const DEPTH_LABELS = { deep: 'Deep', mid: 'Mid', net: 'Net' };
const ZONE_SHORT = { net_play: 'Net', middle_court: 'Mid', ahead_baseline: 'Ahead', behind_baseline: 'Behind', deep: 'Deep' };
const MISSES = ['net', 'long', 'wide'];       // v5: where an error went
const WINGS = ['fh', 'bh'];
const SHOT_TYPES = ['drive', 'cross', 'dtl', 'angle', 'deep', 'slice', 'volley', 'drop', 'lob', 'smash', 'io', 'ii'];
// v6.3.1: inside-out for FH and BH, inside-in for FH only
const WING_SHOTS = { fh: SHOT_TYPES, bh: SHOT_TYPES.filter(x => x !== 'ii') };
const SHOT_LABELS = {
  drive: 'Drive', cross: 'Cross', angle: 'Angle', dtl: 'D.line', volley: 'Volley',
  slice: 'Slice', smash: 'Smash', drop: 'Drop', lob: 'Lob', deep: 'Deep', io: 'In-out', ii: 'In-in',
  cross_court: 'Cross', down_the_line: 'D.line', drop_shot: 'Drop', // legacy
};

function newMatch({ playerA, playerB, server = 'A', matchId = null,
                   source = 'live', videoName = null }) {
  return {
    id: matchId || 'match_' + Date.now(),
    createdAt: new Date().toISOString(),
    players: { A: playerA, B: playerB },
    firstServer: server,
    server,
    source,          // 'live' (courtside) | 'video' (studio)
    videoName,       // clip filename when source === 'video'
    points: [],
    current: freshPoint(),
  };
}
function freshPoint() { return { serve: null, serveFaults: 0, strokes: [] }; }

function normStroke(s) {
  if (s && typeof s === 'object') return { wing: s.wing || null, shot: s.shot || null };
  if (s === 'fh' || s === 'bh') return { wing: s, shot: null };
  if (s === 'sl') return { wing: null, shot: 'slice' };
  return { wing: null, shot: null };
}

// ---- during the point --------------------------------------------
function recordServe(match, result, placement = null) {
  const cur = match.current;
  if (result === 'in') {
    cur.serve = cur.serveFaults === 0 ? 'first_in' : 'second_in';
    cur.servePlacement = placement;
    return { done: false, doubleFault: false };
  }
  cur.serveFaults += 1;
  if (cur.serveFaults >= 2) {
    cur.serve = 'double_fault';
    cur.servePlacement = null;
    const winner = match.server === 'A' ? 'B' : 'A';
    savePoint(match, { winner, winCause: 'opp_double_fault', endDetail: 'double_fault' });
    return { done: true, doubleFault: true };
  }
  return { done: false, doubleFault: false };
}

function recordStroke(match, wing, shot = null) {
  if (!WINGS.includes(wing)) throw new Error('wing must be fh|bh');
  if (shot && !SHOT_TYPES.includes(shot)) throw new Error('unknown shot: ' + shot);
  match.current.strokes.push({ wing, shot });
}
function undoStroke(match) { match.current.strokes.pop(); }
function lastStroke(match) {
  const s = match.current.strokes;
  return s.length ? normStroke(s[s.length - 1]) : null;
}
function suggestWing(match) { const l = lastStroke(match); return l ? l.wing : null; }

// v4.9: who hit the last shot of a saved point
function lastHitter(p) {
  const other = p.winner === 'A' ? 'B' : 'A';
  if (p.end_detail === 'winner') return p.winner;
  if (p.end_detail === 'forced_error' || p.end_detail === 'unforced_error') return other;
  if (p.win_cause === 'serve' || p.win_cause === 'opp_double_fault' || p.end_detail === 'double_fault') return p.server;
  return p.win_cause === 'consistency' ? other : p.winner;   // old records without end_detail
}

// ---- one-tap point ending (the 2x3 card) ---------------------------
/**
 * who: 'A'|'B' — whose racquet ended the rally
 * how: 'winner'|'forced'|'unforced'
 * Returns { winner, winCause, endDetail } (not yet saved) so the UI
 * can show the auto line and optionally collect shot detail first.
 */
function derivePointEnd(match, who, how) {
  const other = who === 'A' ? 'B' : 'A';
  // v4.1: serve-play points come exclusively from the Ace button.
  // Rally ended is groundstroke territory — a zero-tap Winner here
  // honestly means a return winner (aggressive), not a serve.
  if (how === 'winner') {
    return { winner: who, winCause: 'aggressive', endDetail: 'winner' };
  }
  if (how === 'forced') {
    return { winner: other, winCause: 'aggressive', endDetail: 'forced_error' };
  }
  // unforced
  return { winner: other, winCause: 'consistency', endDetail: 'unforced_error' };
}

// ---- ending the point ----------------------------------------------
function savePoint(match, { winner, winCause, endDetail = null, shotDetail = null, videoTime = null }) {
  if (!WIN_CAUSES.includes(winCause)) throw new Error('bad winCause');
  const cur = match.current;
  const record = {
    n: match.points.length + 1,
    winner,
    server: match.server,
    win_cause: winCause,
    loss_cause: LOSS_CAUSE_MAP[winCause],
    end_detail: endDetail,
    serve: cur.serve,
    serve_placement: cur.servePlacement ?? null,
    strokes: cur.strokes.slice(),
    shots_in_rally: cur.strokes.length || null,
    video_time: (videoTime != null) ? Math.round(videoTime * 100) / 100 : null,
    zone: shotDetail?.zone ?? null,
    zone_lane: shotDetail?.zoneLane ?? null,   // v6.2: hit-from lane A–D (5 × 4 map)
    wing: shotDetail?.wing ?? null,
    shot_type: shotDetail?.shotType ?? null,
    // v5: last shot extras + the shot that forced the error
    end_land: shotDetail?.land ?? null,        // winner: A–D
    land_depth: shotDetail?.landDepth ?? null, // v6.2: winner landed deep | mid | net (3 × 4 map)
    end_miss: shotDetail?.miss ?? null,        // error: net | long | wide
    forcing: shotDetail?.forcing ?? null,      // forced error: { wing, shot_type, zone, lane, land, depth }
    ts: new Date().toISOString(),
  };
  match.points.push(record);
  match.current = freshPoint();
  match.server = getScore(match).server;
  return record;
}
function toggleServer(match) { match.server = match.server === 'A' ? 'B' : 'A'; }

/**
 * v4.2 — remove the last saved point. Because getScore() replays the whole
 * log, the game/set score, server and change-ends all rewind automatically.
 * Returns the removed point record, or null if the log was empty.
 */
function undoLastPoint(match) {
  if (!match.points.length) return null;
  const removed = match.points.pop();
  match.current = freshPoint();
  match.server = getScore(match).server;
  return removed;
}

// ---- scoring engine ---------------------------------------------------
function getScore(match) {
  const PTS = ['0', '15', '30', '40'];
  let sets = { A: 0, B: 0 };
  let setHistory = [];
  let games = { A: 0, B: 0 };
  let gp = { A: 0, B: 0 };
  let tiebreak = false;
  let server = match.firstServer;
  let tbFirstServer = null;
  let finished = false;
  let matchWinner = null;
  const other = s => (s === 'A' ? 'B' : 'A');

  const endGame = (winner) => {
    games[winner] += 1;
    gp = { A: 0, B: 0 };
    const w = games[winner], l = games[other(winner)];
    if ((w >= 6 && w - l >= 2) || w === 7) {
      sets[winner] += 1;
      setHistory.push({ A: games.A, B: games.B });
      games = { A: 0, B: 0 };
      if (sets[winner] === 2) { finished = true; matchWinner = winner; }
    }
    tiebreak = (games.A === 6 && games.B === 6);
    if (tiebreak) { tbFirstServer = other(server); server = tbFirstServer; }
    else server = other(server);
  };

  for (const p of match.points) {
    if (finished) break;
    gp[p.winner] += 1;
    if (tiebreak) {
      const played = gp.A + gp.B;
      if ((gp.A >= 7 || gp.B >= 7) && Math.abs(gp.A - gp.B) >= 2) {
        endGame(gp.A > gp.B ? 'A' : 'B');
      } else {
        const idx = played;
        server = (idx === 0) ? tbFirstServer
          : ((Math.floor((idx + 1) / 2) % 2 === 0) ? tbFirstServer : other(tbFirstServer));
      }
    } else {
      const a = gp.A, b = gp.B;
      if ((a >= 4 || b >= 4) && Math.abs(a - b) >= 2) endGame(a > b ? 'A' : 'B');
    }
  }

  let gameScore;
  if (tiebreak) gameScore = gp.A + '-' + gp.B + ' (TB)';
  else {
    const a = gp.A, b = gp.B;
    if (a >= 3 && b >= 3) gameScore = (a === b) ? 'Deuce' : 'Ad ' + (a > b ? 'A' : 'B');
    else gameScore = PTS[Math.min(a, 3)] + '-' + PTS[Math.min(b, 3)];
  }
  const changeEnds = tiebreak
    ? ((gp.A + gp.B) > 0 && (gp.A + gp.B) % 6 === 0)
    : ((games.A + games.B) % 2 === 1 && gp.A + gp.B === 0);

  return { sets, setHistory, games, gameScore, tiebreak, server, changeEnds, finished, matchWinner };
}

// v4.10: which side each point was served from ('deuce' | 'ad').
// An even number of points already played in the game (or tiebreak) = deuce side.
function pointSides(match) {
  const out = [];
  let games = { A: 0, B: 0 }, gp = { A: 0, B: 0 }, tb = false;
  for (const p of match.points) {
    out.push((gp.A + gp.B) % 2 === 0 ? 'deuce' : 'ad');
    gp[p.winner] += 1;
    const a = gp.A, b = gp.B;
    const done = tb ? ((a >= 7 || b >= 7) && Math.abs(a - b) >= 2)
                    : ((a >= 4 || b >= 4) && Math.abs(a - b) >= 2);
    if (done) {
      const w = a > b ? 'A' : 'B';
      games[w] += 1; gp = { A: 0, B: 0 };
      const gw = games[w], gl = games[w === 'A' ? 'B' : 'A'];
      if ((gw >= 6 && gw - gl >= 2) || gw === 7) games = { A: 0, B: 0 };
      tb = (games.A === 6 && games.B === 6);
    }
  }
  return out;
}

// v6.5: after an edit changes who won a point, later games may be served by the other player.
// Replays the score and rewrites p.server + p.n for every point from `from` on.
function reflowPoints(match, from = 0) {
  const pts = match.points;
  for (let i = from; i < pts.length; i++) {
    pts[i].n = i + 1;
    pts[i].server = getScore({ points: pts.slice(0, i), firstServer: match.firstServer }).server;
  }
  match.server = getScore(match).server;
}

// v6.6: which end of the court player A is on for every point ('near' | 'far' = near / far from the camera).
// start = A's end at the first point. Players change ends after odd games of a set (1, 3, 5 …),
// after a set with an odd number of games, and every 6 points of a tie-break.
function aSides(match, start) {
  start = start || match.aStart || 'near';
  const flip = x => (x === 'near' ? 'far' : 'near');
  const out = [];
  let side = start, games = { A: 0, B: 0 }, gp = { A: 0, B: 0 }, tb = false;
  for (const p of match.points) {
    out.push(side);
    gp[p.winner] += 1;
    const a = gp.A, b = gp.B;
    if (tb) {
      if ((a >= 7 || b >= 7) && Math.abs(a - b) >= 2) {           // tie-break over: set ends 7-6 (13 games, odd)
        side = flip(side); games = { A: 0, B: 0 }; gp = { A: 0, B: 0 }; tb = false;
      } else if ((a + b) % 6 === 0) side = flip(side);
      continue;
    }
    if ((a >= 4 || b >= 4) && Math.abs(a - b) >= 2) {
      const w = a > b ? 'A' : 'B';
      games[w] += 1; gp = { A: 0, B: 0 };
      if ((games.A + games.B) % 2 === 1) side = flip(side);        // odd game total (also when a set ends odd)
      const gw = games[w], gl = games[w === 'A' ? 'B' : 'A'];
      if ((gw >= 6 && gw - gl >= 2) || gw === 7) games = { A: 0, B: 0 };
      tb = (games.A === 6 && games.B === 6);
    }
  }
  out.push(side);                                                   // the point being tagged now
  return out;
}

// ---- stats -----------------------------------------------------------
function getStats(match) {
  const pts = match.points;
  const won = pts.filter(p => p.winner === 'A');
  const lost = pts.filter(p => p.winner === 'B');
  const countBy = (arr, key) =>
    arr.reduce((m, p) => ((m[p[key]] = (m[p[key]] || 0) + 1), m), {});
  const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);

  const winCauses = countBy(won, 'win_cause');
  const oppCauses = countBy(lost, 'win_cause');

  const aServes = pts.filter(p => p.server === 'A' && p.serve);
  const firstIn = aServes.filter(p => p.serve === 'first_in').length;
  const dfs = aServes.filter(p => p.serve === 'double_fault').length;
  const secondAttempts = aServes.length - firstIn;
  const secondIn = aServes.filter(p => p.serve === 'second_in').length;

  // Wing totals + shot mix. Errors = UNFORCED only.
  // A point is A's unforced error when winner==='B' && cause consistency
  // AND (no end_detail  OR end_detail === 'unforced_error')  [v2/v3 compat]
  let fhTotal = 0, bhTotal = 0, fhErr = 0, bhErr = 0;
  const mix = {};
  // aggressive-win split for reports
  let cleanWinners = 0, forcedWins = 0;
  for (const p of pts) {
    const strokes = (p.strokes || []).map(normStroke);
    for (const st of strokes) {
      if (st.wing === 'fh') fhTotal++;
      if (st.wing === 'bh') bhTotal++;
      if (st.wing && st.shot) {
        const k = st.wing + ':' + st.shot;
        mix[k] = mix[k] || { n: 0, errors: 0 };
        mix[k].n++;
      }
    }
    const isUE = p.winner === 'B' && p.win_cause === 'consistency' &&
      (!p.end_detail || p.end_detail === 'unforced_error');
    if (isUE && strokes.length) {
      const last = strokes[strokes.length - 1];
      if (last.wing === 'fh') fhErr++;
      if (last.wing === 'bh') bhErr++;
      if (last.wing && last.shot) mix[last.wing + ':' + last.shot].errors++;
    }
    if (p.winner === 'A' && p.win_cause === 'aggressive') {
      if (p.end_detail === 'forced_error') forcedWins++;
      else cleanWinners++;
    }
  }
  const shot_mix = Object.entries(mix)
    .map(([k, v]) => {
      const [wing, shot] = k.split(':');
      return { wing, shot, n: v.n, errors: v.errors, in_play_pct: pct(v.n - v.errors, v.n) };
    })
    .sort((a, b) => b.n - a.n);

  const mk = (n, d) => ({ n: n || 0, pct: pct(n || 0, d) });
  return {
    total: pts.length,
    win_points: won.length,
    lost_points: lost.length,
    balance_point: won.length - lost.length,
    how_you_won: {
      consistency: mk(winCauses.consistency, won.length),
      aggressive: mk(winCauses.aggressive, won.length),
      serve: mk(winCauses.serve, won.length),
      opp_double_faults: mk(winCauses.opp_double_fault, won.length),
    },
    aggressive_split: { clean_winners: cleanWinners, forced_errors: forcedWins },
    how_you_lost: {
      your_unforced_errors: mk(oppCauses.consistency, lost.length),
      opp_aggressive: mk(oppCauses.aggressive, lost.length),
      opp_serve: mk(oppCauses.serve, lost.length),
      your_double_faults: mk(oppCauses.opp_double_fault, lost.length),
    },
    serve: {
      service_points: aServes.length,
      first_serve_pct: pct(firstIn, aServes.length),
      second_serve_pct: pct(secondIn, secondAttempts),
      double_faults: dfs,
    },
    consistency: {
      fh: { strokes: fhTotal, errors: fhErr, pct: pct(fhTotal - fhErr, fhTotal) },
      bh: { strokes: bhTotal, errors: bhErr, pct: pct(bhTotal - bhErr, bhTotal) },
    },
    shot_mix,
    // v4.9: the shot detail is the LAST SHOT of whoever ended the point (not the point winner).
    // shot_map = your player's last shots only; opp_shot_map = the opponent's.
    shot_map: pts.filter(p => (p.zone || p.wing) && lastHitter(p) === 'A').map(p => ({
      outcome: p.winner === 'A' ? 'aggressive_win' : 'unforced_error',
      zone: p.zone, wing: p.wing, shot_type: p.shot_type, end: p.end_detail || null,
    })),
    opp_shot_map: pts.filter(p => (p.zone || p.wing) && lastHitter(p) === 'B').map(p => ({
      outcome: p.winner === 'B' ? 'aggressive_win' : 'unforced_error',
      zone: p.zone, wing: p.wing, shot_type: p.shot_type, end: p.end_detail || null,
    })),
  };
}

// ---- v6.2: point code (one line per point, chess-style) ----------------
// Tokens carry who hit them so the UI can colour them. Rally taps (card 1) are
// your player's (A) strokes only. Card 2's last shot replaces A's last rally tap.
const SERVE_L = { t: 'T', body: 'Body', angle: 'Wide' };
const wingShot = (wing, shot) =>
  (wing ? (wing === 'fh' ? 'f' : 'b') : '') + (shot ? (SHOT_LABELS[shot] || shot) : (wing ? (wing === 'fh' ? 'FH' : 'BH') : ''));
const fromTxt = (zone, lane) => zone ? '@' + (ZONE_SHORT[zone] || zone) + (lane ? '·' + lane : '') : (lane ? '@' + lane : '');
const landTxt = (land, depth) => land ? '→' + land + (depth ? '·' + (DEPTH_LABELS[depth] || depth) : '') : '';

function pointCode(p, match) {
  const P = (match && match.players) || { A: 'A', B: 'B' };
  const out = [];
  const tok = (t, who, kind) => { if (t) out.push({ t, who, kind }); };
  const srv = p.server;
  if (p.serve === 'double_fault' || p.end_detail === 'double_fault') {
    tok(P[srv] + ' DF', srv, 'err'); return out;
  }
  const pl = p.serve_placement ? SERVE_L[p.serve_placement] || p.serve_placement : '';
  if (p.win_cause === 'serve') { tok('Ace' + (pl ? '·' + pl : ''), srv, 'end'); return out; }
  if (p.serve === 'first_in' || p.serve === 'second_in') tok((p.serve === 'first_in' ? '1st' : '2nd') + (pl ? '·' + pl : ''), srv, 'serve');
  else if (p.serveFaults) tok('Fault', srv, 'fault');
  const ender = p.end_detail ? lastHitter(p) : null;
  let strokes = (p.strokes || []).map(normStroke);
  const aLastInCard2 = (ender === 'A' && p.wing) ||
    (p.end_detail === 'forced_error' && p.winner === 'A' && p.forcing && p.forcing.wing);   // A's forcing shot
  if (aLastInCard2 && strokes.length) strokes = strokes.slice(0, -1);   // card 2 confirms/replaces A's last tap
  strokes.forEach(st => tok(wingShot(st.wing, st.shot), 'A', 'rally'));
  if (!(p.strokes || []).length && p.ai_shots != null && p.end_detail) tok('··' + p.ai_shots + (p.ai_shots === 1 ? ' shot··' : ' shots··'), null, 'gap');   // quick tag: serve → card 2
  if (!p.end_detail) return out;
  if (p.end_detail === 'forced_error' && p.forcing) {
    const f = p.forcing;
    tok([wingShot(f.wing, f.shot_type), fromTxt(f.zone, f.lane), landTxt(f.land, f.depth)].filter(Boolean).join(' '), p.winner, 'force');
  }
  const sym = { winner: '#', forced_error: '!', unforced_error: '?' }[p.end_detail] || '';
  const miss = p.end_miss ? p.end_miss.charAt(0).toUpperCase() + p.end_miss.slice(1) : '';
  tok([P[ender], sym, wingShot(p.wing, p.shot_type), fromTxt(p.zone, p.zone_lane), landTxt(p.end_land, p.land_depth), miss]
    .filter(Boolean).join(' '), ender, p.end_detail === 'winner' ? 'end' : 'err');
  return out;
}
const pointCodeText = (p, match) => pointCode(p, match).map(x => x.t).join('  ');

// ---- v6.3: clip window for a saved point (video review) -----------------
// start = AI point start, else the previous point's save time; end = this point's save time.
// 2 s of lead-in / lead-out, plus any per-point nudge (p.clip_adj = { s, e }).
function clipWindow(match, i, pad = 2) {
  const pts = match.points, p = pts[i];
  if (!p) return null;
  const end0 = p.video_time != null ? p.video_time : (p.ai_end_s != null ? p.ai_end_s : null);
  if (end0 == null) return null;
  let start0 = p.ai_start != null ? p.ai_start : (i > 0 && pts[i - 1].video_time != null ? pts[i - 1].video_time : end0 - 12);
  if (start0 >= end0) start0 = end0 - 10;
  if (end0 - start0 > 60) start0 = end0 - 60;          // long breaks between points without AI times
  const adj = p.clip_adj || { s: 0, e: 0 };
  const start = Math.max(0, start0 - pad + (adj.s || 0));
  const end = Math.max(start + 1, end0 + pad + (adj.e || 0));
  return { start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100 };
}

// ---- persistence ------------------------------------------------------
const STORE_PREFIX = 'courtvision_match_';
function saveMatch(match) {
  try { localStorage.setItem(STORE_PREFIX + match.id, JSON.stringify(match)); }
  catch (e) { console.error('save failed', e); }
}
function loadMatch(matchId) {
  try {
    const raw = localStorage.getItem(STORE_PREFIX + matchId);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { console.error('load failed', e); return null; }
}
function deleteMatch(matchId) {
  try { localStorage.removeItem(STORE_PREFIX + matchId); } catch (e) { console.error(e); }
}

function listMatches() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(STORE_PREFIX)) {
      const m = JSON.parse(localStorage.getItem(k));
      out.push({ id: m.id, createdAt: m.createdAt, players: m.players,
                 points: m.points.length, source: m.source || 'live',
                 videoName: m.videoName || null });
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const CourtVisionMatch = {
  newMatch, recordServe, recordStroke, undoStroke, suggestWing, lastStroke,
  derivePointEnd, savePoint, undoLastPoint, toggleServer, getStats, getScore, lastHitter, pointSides, reflowPoints, normStroke, aSides,
  saveMatch, loadMatch, listMatches, deleteMatch, pointCode, pointCodeText, clipWindow,
  WIN_CAUSES, LOSS_CAUSE_MAP, ZONES, WINGS, SHOT_TYPES, WING_SHOTS, SHOT_LABELS, LANDS, MISSES, DEPTHS, DEPTH_LABELS, ZONE_SHORT,
};
if (typeof window !== 'undefined') window.CourtVisionMatch = CourtVisionMatch;
if (typeof module !== 'undefined') module.exports = CourtVisionMatch;
