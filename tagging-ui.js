/* ============================================================
   TactIQ Studio (formerly CourtVision) — tagging-ui.js  (v4.4 · v6.5)
   v6.5: ✏️ edit any saved point (insert / remove rally shots, fix serve, ending, court map),
         pattern search with " → " + stats + coach note (⚠ under 8 points), Deuce / Ad on every point.
   v6.3: log search + ▶ clip per point + ▶ Play all playlist (needs opts.playClips from video review).
   v6.2: point code box on card 1 + card 2 (one line per point, coloured by hitter),
         card 2 court map (hit from 5 × 4, landed 3 × 4 — still two taps),
         ☰ log screen (every point on one line, filters, ▶ jump to video, copy as text),
         AI tally (who/how vs what you tagged) stored on each point.
   v4.4: AI hints from TactIQ. tagger.setHint({who:'A'|'B', how, text, serveNo})
         outlines the suggested button (end card, Ace or Fault) — the tagger
         still decides. opts.onPointSaved(match) fires after each saved point.
   The tagger is now a FACTORY, so it can live in two places:
     • floating panel  → courtside live tagging (source: 'live')
     • inline in REVIEW → studio tagging from video (source: 'video')
   Both share one engine (match-logic.js) and one look.
   Also new: the MATCHES tab becomes a real match picker —
   every saved match, live or video, selectable.

   API:
     CourtVisionTagger.create({ mount, source, getVideoTime, videoName })
       → { setMatch, newFromVideo, refresh, el }
     CourtVisionTagger.renderBreakdown(container, match)
     CourtVisionTagger.renderMatchesTab(container)
   Requires match-logic.js (v4.3) and charts.js first.
   ============================================================ */
(function () {
  const M = window.CourtVisionMatch;
  if (!M) { console.error('tagging-ui: load match-logic.js first'); return; }

  // ---- one stylesheet for every instance -------------------------------
  const css = `
  .cvt-fab{position:fixed;bottom:84px;right:16px;z-index:9998;background:#d9f64b;color:#0b1e33;
    border:none;border-radius:999px;padding:12px 18px;font-weight:600;font-size:14px;
    box-shadow:0 4px 14px rgba(0,0,0,.4);cursor:pointer;font-family:inherit}
  .cvt-panel{font-family:inherit;color:#f0f7ec}
  .cvt-panel.float{position:fixed;inset:auto 0 0 0;max-height:86vh;overflow-y:auto;z-index:9999;
    background:#12293f;border-radius:20px 20px 0 0;padding:18px 16px 28px;
    box-shadow:0 -6px 30px rgba(0,0,0,.5);display:none}
  .cvt-panel.float.open{display:block}
  .cvt-panel.inline{display:block;background:transparent;padding:0}
  .cvt-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
  .cvt-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;flex-wrap:wrap}
  .cvt-label{font-size:11px;letter-spacing:1.5px;color:#8fa9c4;text-transform:uppercase}
  .cvt-q{font-size:15px;font-weight:600;margin:6px 0 8px}
  .cvt-btn{background:#1a3550;border:1px solid #2a4a6b;color:#f0f7ec;border-radius:10px;
    padding:10px 12px;font-size:13px;cursor:pointer;font-family:inherit}
  .cvt-btn.sel{background:#d9f64b;color:#0b1e33;border-color:#d9f64b;font-weight:600}
  .cvt-grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}
  .cvt-auto{display:flex;align-items:center;gap:8px;background:#1e3a52;border:1.5px solid #d9f64b;
    border-radius:10px;padding:8px 12px;font-size:12px;color:#d9f64b;margin-bottom:12px}
  .cvt-pill{border-radius:999px}
  .cvt-save{display:block;margin:8px auto 0;background:#d9f64b;color:#0b1e33;border:none;
    border-radius:10px;padding:11px 30px;font-size:14px;font-weight:600;cursor:pointer;font-family:inherit}
  .cvt-x{background:none;border:none;color:#8fa9c4;font-size:13px;cursor:pointer;font-family:inherit}
  .cvt-sec{display:none;border-top:1px solid #2a4a6b;padding-top:12px;margin-top:4px}
  .cvt-sec.show{display:block}
  .cvt-zone{border:1.5px solid #3d5f80;border-radius:12px;overflow:hidden;width:100%;max-width:280px;margin:0 auto}
  .cvt-zone button{display:block;width:100%;background:#1a3550;border:none;border-bottom:1px dashed #3d5f80;
    color:#f0f7ec;font-size:12px;padding:13px 4px;cursor:pointer;font-family:inherit}
  .cvt-zone button:last-child{border-bottom:none}
  .cvt-zone button.sel{background:#d9f64b;color:#0b1e33;font-weight:600}
  .cvt-stat{display:flex;justify-content:space-between;font-size:12px;color:#cfdbe8;margin:8px 0 3px}
  .cvt-bar{background:#1a3550;border-radius:4px;height:10px}
  .cvt-fill{border-radius:4px;height:10px;background:#d9f64b;width:0%}
  .cvt-fill.loss{background:#D2693C}
  .cvt-cards{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px}
  .cvt-card{background:#1a3550;border-radius:10px;padding:10px}
  .cvt-card b{font-size:20px;color:#d9f64b;display:block}
  .cvt-card span{font-size:11px;color:#9fb3c8}
  .cvt-card.hl{background:#d9f64b}.cvt-card.hl b{color:#0b1e33}.cvt-card.hl span{color:#1e3a52}
  .cvt-score{background:#1a3550;border-radius:12px;padding:10px 14px;margin-bottom:12px}
  .cvt-ends{display:none;background:#D2693C;color:#0b1e33;border-radius:10px;padding:8px 12px;
    font-size:13px;font-weight:600;margin-bottom:12px;text-align:center}
  .cvt-ends.show{display:block}
  .cvt-input{width:100%;box-sizing:border-box;background:#1a3550;border:1px solid #2a4a6b;color:#f0f7ec;
    border-radius:10px;padding:11px 12px;font-size:14px;font-family:inherit;margin-bottom:10px}
  .cvt-wings{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .cvt-wingtitle{font-size:12px;font-weight:700;text-align:center;margin:0 0 6px}
  .cvt-shotgrid{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
  .cvt-shotgrid .cvt-cell{padding:13px 2px;font-size:13px}
  .cvt-shotgrid .cvt-cell.sel{padding:12px 1px}
  .cvt-wings{grid-template-columns:1fr !important;gap:12px !important}
  .cvt-serves{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px}
  .cvt-serves .cvt-btn{padding:11px 4px;font-size:13px;white-space:nowrap}
  /* v5 end-of-rally card */
  .cvt-two{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
  .cvt-two.dual{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
  .cvt-two.dual>div:first-child{border-right:1px solid #2a4a6b;padding-right:12px}
  @media (max-width:640px){.cvt-two.dual{grid-template-columns:minmax(0,1fr)}.cvt-two.dual>div:first-child{border-right:0;padding-right:0;border-bottom:1px solid #2a4a6b;padding-bottom:12px}}
  .cvt-coltitle{font-size:13px;font-weight:600;margin:0 0 8px;color:#f0f7ec}
  .cvt-req{font-size:10px;border-radius:6px;padding:1px 7px;margin-left:6px;background:#5a2a1c;color:#ffd5c2;font-weight:600}
  .cvt-opt{font-size:10px;color:#8fa9c4;margin-left:6px;font-weight:400}
  .cvt-sub{font-size:12px;font-weight:600;margin:10px 0 4px;color:#cfdbe8}
  .cvt-opts{display:flex;gap:5px}
  .cvt-opts button{flex:1;background:#1a3550;border:1px solid #2a4a6b;color:#d9f64b;border-radius:10px;
    padding:11px 2px;font-size:13px;cursor:pointer;font-family:inherit}
  .cvt-opts button.sel{background:#d9f64b;color:#0b1e33;border-color:#d9f64b;font-weight:600}
  .cvt-lands{display:flex;border:1.5px solid #f0f7ec;border-radius:4px;overflow:hidden}
  .cvt-lands button{flex:1;background:#1a3550;border:0;border-right:1px solid #3d5f80;color:#d9f64b;
    padding:14px 0;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit}
  .cvt-lands button:last-child{border-right:0}
  .cvt-lands button.sel{background:#d9f64b;color:#0b1e33}
  .cvt-net{border-top:2px dashed #f0f7ec;margin-top:5px;padding-top:2px;font-size:10px;color:#8fa9c4;text-align:center}
  .cvt-err{color:#D2693C;font-size:12px;text-align:center;min-height:16px;margin:8px 0 0}
  .cvt-cell{position:relative;background:#1a3550;border:1px solid #2a4a6b;color:#f0f7ec;
    border-radius:10px;padding:12px 2px;font-size:12px;text-align:center;cursor:pointer;font-family:inherit}
  .cvt-cell[data-wing="fh"]{color:#d9f64b}
  .cvt-cell.sel{background:#d9f64b;color:#0b1e33;border-width:2px;border-color:#f0f7ec;padding:11px 1px;font-weight:600}
  .cvt-cell .n{position:absolute;top:2px;right:5px;font-size:9px;color:#8fa9c4}
  .cvt-cell.sel .n{color:#0b1e33;font-weight:700}
  .cvt-panel.compact .cvt-cell{padding:9px 2px;font-size:11px}
  .cvt-panel.compact .cvt-cell.sel{padding:8px 1px}
  .cvt-endgrid{display:grid;grid-template-columns:76px 1fr 1fr 1fr;gap:6px;align-items:stretch}
  .cvt-endname{display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600}
  .cvt-endbtn{background:#1a3550;border:1px solid #2a4a6b;border-radius:12px;padding:14px 4px;
    text-align:center;cursor:pointer;font-family:inherit;color:#f0f7ec}
  .cvt-endbtn p{margin:0;font-size:18px}
  .cvt-endbtn span{display:block;font-size:11px;margin-top:3px}
  .cvt-chipauto{display:flex;align-items:center;gap:8px;background:#1e3a52;border:1.5px solid #d9f64b;
    border-radius:12px;padding:12px 14px;margin-bottom:14px}
  .cvt-chipauto b{font-size:15px;color:#d9f64b}
  .cvt-changegrids{display:none;margin-bottom:12px}
  .cvt-changegrids.show{display:block}
  .cvt-acebtn{background:#d9f64b;color:#0b1e33;font-weight:600;border-color:#d9f64b}
  .cvt-sb{display:flex;align-items:center;gap:16px;flex-wrap:wrap;width:100%}
  .cvt-sbnames{font-size:12px;color:#cfdbe8}
  .cvt-sbsmall{font-size:11px;color:#8fa9c4;letter-spacing:.5px}
  .cvt-sbsmall b{color:#f0f7ec;font-size:13px;font-weight:600}
  .cvt-sbsmall i{color:#8fa9c4;font-size:13px;font-style:normal}
  .cvt-sbmain{margin-left:auto;background:#0b1e33;border:1.5px solid #d9f64b;border-radius:10px;
    padding:6px 16px;font-size:22px;font-weight:700;color:#d9f64b;letter-spacing:1px}
  .cvt-sbmain.hot{animation:cvtpulse 1.4s ease-in-out infinite}
  .cvt-sbmain.tb{border-color:#D2693C;color:#D2693C}
  @keyframes cvtpulse{0%,100%{box-shadow:0 0 0 0 rgba(217,246,75,.5)}50%{box-shadow:0 0 0 7px rgba(217,246,75,0)}}
  .cvt-mlist{display:grid;gap:8px;margin-bottom:16px}
  .cvt-mitem{display:flex;align-items:center;gap:10px;background:#1a3550;border:1px solid #2a4a6b;
    border-radius:12px;padding:10px 12px;cursor:pointer;font-family:inherit;text-align:left;width:100%;color:#f0f7ec}
  .cvt-mitem.sel{border-color:#d9f64b;border-width:2px;padding:9px 11px}
  .cvt-mtag{font-size:9px;letter-spacing:1px;border-radius:6px;padding:2px 7px;font-weight:700}
  .cvt-mtag.live{background:#d9f64b;color:#0b1e33}
  .cvt-mtag.video{background:#3d5f80;color:#f0f7ec}
  .cvt-exp{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:14px 0 4px}
  .cvt-exp .cvt-btn{padding:8px 12px;font-size:12px}
  .cvt-endbtn.ai,.cvt-btn.ai{outline:2px dashed #d9f64b;outline-offset:2px}
  .cvt-endbtn .aitag{display:block;font-size:9px;color:#d9f64b;margin-top:2px;font-weight:700}
  .cvt-aihint{display:none;align-items:center;gap:8px;background:#1a3550;border:1px dashed #d9f64b;
    border-radius:10px;padding:7px 10px;font-size:12px;color:#d9f64b;margin-bottom:10px}
  .cvt-aihint.show{display:flex}
  /* v6.2 point code */
  .cvt-code{background:#061527;border:1.5px solid #d9f64b;border-radius:10px;padding:7px 10px;margin-bottom:10px}
  .cvt-code .l{font-size:9.5px;letter-spacing:1.2px;color:#8fa9c4;text-transform:uppercase}
  .cvt-code .t{font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;font-size:13.5px;margin-top:3px;line-height:1.6}
  .cvt-code .t.empty{font-family:inherit;font-weight:400;font-size:12px;color:#8fa9c4}
  .cvt-tk{margin-right:10px;white-space:nowrap;display:inline-block}
  .cvt-tk.A{color:#d9f64b}.cvt-tk.B{color:#4aa3ff}
  .cvt-tk.end{border-bottom:2px solid currentColor}
  .cvt-tk.err{color:#D2693C;border-bottom:2px solid currentColor}
  .cvt-tk.fault{color:#D2693C}
  .cvt-tk.gap{color:#8fa9c4;font-weight:400}
  /* v6.2 court map (card 2) */
  .cvt-court{max-width:340px;margin:4px auto 0}
  .cvt-crow{display:grid;grid-template-columns:48px repeat(4,1fr)}
  .cvt-clab{font-size:10px;color:#8fa9c4;display:flex;align-items:center;justify-content:flex-end;padding-right:6px}
  .cvt-clab.part{color:#d9f64b;font-weight:700}
  .cvt-cc{height:34px;background:#173250;border:1px solid #3d5f80;margin:-1px 0 0 -1px;color:#0b1e33;
    font-size:11px;font-weight:800;cursor:pointer;font-family:inherit;padding:0}
  .cvt-crow.opp .cvt-cc{background:#1d3a57;height:36px}
  .cvt-crow.out .cvt-cc{background:#10263d;border-style:dashed}
  .cvt-crow.base .cvt-cc{border-top:2.5px solid #f0f7ec}
  .cvt-cc.sel{background:#d9f64b !important;border-style:solid !important}
  .cvt-cnet{border-top:3px solid #f0f7ec;margin:5px 0 5px 40px;font-size:9px;color:#f0f7ec;text-align:right;letter-spacing:1px;padding-top:1px}
  .cvt-clanes{display:grid;grid-template-columns:48px repeat(4,1fr);text-align:center;font-weight:800;font-size:12px;color:#d9f64b;margin-top:4px}
  .cvt-ccap{font-size:10px;letter-spacing:1px;text-align:center;color:#cfdbe8;margin:3px 0 4px;padding-left:48px}
  .cvt-ccap.o{color:#4aa3ff}
  .cvt-csum{font-size:11px;color:#8fa9c4;text-align:center;margin-top:6px;padding-left:48px}
  .cvt-csum b{color:#d9f64b}
  /* v6.2 log */
  .cvt-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
  .cvt-chips button{font-size:11.5px;border:1px solid #2a4a6b;border-radius:14px;padding:5px 10px;color:#8fa9c4;background:none;cursor:pointer;font-family:inherit}
  .cvt-chips button.sel{background:#1a3550;color:#f0f7ec;border-color:#4a6d94}
  .cvt-lrow{display:flex;gap:10px;align-items:flex-start;background:#1a3550;border-radius:10px;padding:8px 10px;margin-bottom:6px;border-left:3px solid #d9f64b}
  .cvt-lrow.B{border-left-color:#4aa3ff}
  .cvt-lrow .no{font-weight:800;color:#8fa9c4;width:26px;font-size:14px}
  .cvt-lrow .m{flex:1;min-width:0}
  .cvt-lrow .h{display:flex;justify-content:space-between;font-size:11px;color:#8fa9c4;gap:8px}
  .cvt-lrow .h b{color:#f0f7ec}
  .cvt-lrow .cvt-code{background:none;border:0;padding:0;margin:2px 0 0}
  .cvt-lrow .cvt-code .t{font-size:12.5px}
  .cvt-play{width:28px;height:28px;flex:none;border-radius:50%;background:#d9f64b;color:#0b1e33;border:0;cursor:pointer;font-size:11px}
  .cvt-ai{font-size:10px;margin-left:6px}
  .cvt-lrow.now{outline:2px solid #D2693C;background:#22344f}
  /* v6.5 edit + pattern stats + deuce/ad */
  .cvt-side{font-size:10px;padding:1px 6px;border-radius:5px;background:#24476d;color:#fff;margin-left:5px}
  .cvt-pen{width:28px;height:28px;flex:none;border-radius:50%;border:1.5px solid #d9f64b;background:none;color:#d9f64b;cursor:pointer;font-size:12px;margin-bottom:4px}
  .cvt-echips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .cvt-ech{display:flex;align-items:center;gap:6px;background:#1a3550;border:1px solid #2a4a6b;border-radius:8px;padding:5px 8px;font:700 12.5px ui-monospace,Menlo,Consolas,monospace;color:#d9f64b}
  .cvt-ech i{font-style:normal;color:#8fa9c4;font:400 10px Inter,system-ui,sans-serif}
  .cvt-ech button{background:none;border:0;color:#ffb08a;cursor:pointer;font-size:12px;padding:0 2px}
  .cvt-eplus{width:24px;height:24px;border-radius:50%;border:1.5px dashed #d9f64b;background:none;color:#d9f64b;cursor:pointer;font-weight:700;padding:0}
  .cvt-eplus.sel{background:#d9f64b;color:#0b1e33;border-style:solid}
  .cvt-epick{background:#0f2338;border:1px solid #2a4a6b;border-radius:12px;padding:10px;margin-top:9px}
  .cvt-eopts{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:6px}
  .cvt-eopts button{background:#1a3550;border:1px solid #2a4a6b;border-radius:9px;padding:9px 4px;color:#f0f7ec;font-size:12.5px;cursor:pointer;font-family:inherit}
  .cvt-eopts button.e{color:#ffb08a;border-color:#7a3b22}
  .cvt-eopts button.sel{background:#d9f64b;color:#0b1e33;font-weight:700;border-color:#d9f64b}
  .cvt-eopts button.e.sel{background:#D2693C;color:#fff;border-color:#D2693C}
  .cvt-pstat{display:flex;gap:8px;margin:2px 0 10px}
  .cvt-pstat div{flex:1;background:#1a3550;border-radius:10px;padding:9px}
  .cvt-pstat b{display:block;font-size:22px}.cvt-pstat span{font-size:11px;color:#8fa9c4}
  .cvt-pbar{display:flex;align-items:center;gap:8px;margin:5px 0;font-size:12px}
  .cvt-pbar .k{width:120px;font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .cvt-pbar .tr{flex:1;height:11px;background:#1a3550;border-radius:6px;overflow:hidden}
  .cvt-pbar .tr i{display:block;height:100%;border-radius:6px}
  .cvt-pbar .v{width:100px;text-align:right;color:#8fa9c4;font-size:11px}
  .cvt-cnote{background:#0f2338;border:1.5px solid #4aa3ff;border-radius:10px;padding:8px 10px;font-size:12px;line-height:1.5;margin:8px 0 10px}
  .cvt-cnote .l{font-size:9.5px;letter-spacing:1px;color:#8fa9c4;font-weight:700}
  .cvt-lrow.now .cvt-play{background:#D2693C;color:#fff}
  .cvt-ai.ok{color:#d9f64b}.cvt-ai.no{color:#D2693C}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const cellsHTML = wing => (M.WING_SHOTS ? M.WING_SHOTS[wing] : M.SHOT_TYPES).map(sh =>
    `<button class="cvt-cell" data-wing="${wing}" data-shot="${sh}">${M.SHOT_LABELS[sh]}<span class="n" data-n="${wing}-${sh}">0</span></button>`).join('');
  const detailCellsHTML = wing => M.SHOT_TYPES.map(sh =>
    `<button class="cvt-cell cvt-dcell" data-wing="${wing}" data-shot="${sh}">${M.SHOT_LABELS[sh]}</button>`).join('');

  const ZONE_LABELS = { net_play: 'Net play', middle_court: 'Middle court', ahead_baseline: 'Ahead of baseline', behind_baseline: 'Behind baseline', deep: 'Deep (well behind)' };
  const ZONE_SHORT = { net_play: 'Net', middle_court: 'Mid', ahead_baseline: 'Ahead', behind_baseline: 'Behind', deep: 'Deep' };
  const MISS_LABELS = { net: 'Net', long: 'Long', wide: 'Wide' };
  const BAR_DEFS = [
    ['How you won', [['consistency', 'Consistency play'], ['aggressive', 'Aggressive play'], ['serve', 'Serve play'], ['opp_double_faults', 'Opp. double faults']], 'how_you_won', ''],
    ['How you lost', [['your_unforced_errors', 'Your unforced errors'], ['opp_aggressive', 'Opp. aggressive play'], ['opp_serve', 'Opp. serve'], ['your_double_faults', 'Your double faults']], 'how_you_lost', 'loss'],
  ];

  // ================= export / import ====================================
  const SL = k => (k ? (M.SHOT_LABELS[k] || k) : '');
  const fmtTime = t => (t == null) ? '' :
    String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  function matchToCSV(match) {
    const P = match.players;
    const head = ['point', 'winner', 'server', 'win_cause', 'loss_cause', 'end_detail',
      'serve', 'serve_placement', 'shots_in_rally', 'rally_shots',
      'final_wing', 'final_shot', 'zone', 'hit_lane', 'last_hitter', 'error_went', 'landed', 'land_depth',
      'forcing_wing', 'forcing_shot', 'forcing_from', 'forcing_lane', 'forcing_landed', 'forcing_depth', 'video_time',
      'ai_shots', 'point_code',
      'winner_ab', 'server_ab', 'last_hitter_ab', 'ai_point', 'video_time_s',   // v6.3.4: for the TactIQ AI report
      'side',                                                                 // v6.5: deuce | ad
      'a_side'];                                                              // v6.6: player A's end (near | far camera)
    const sidesCSV = M.pointSides(match);
    const aEndsCSV = (match.source === 'video' && M.aSides) ? M.aSides(match) : [];   // v6.6 (video matches)
    const rows = match.points.map(p => {
      const strokes = (p.strokes || []).map(x => {
        const w = (x && x.wing) ? x.wing : (typeof x === 'string' ? x : '');
        const sh = (x && x.shot) ? x.shot : '';
        return (w ? w.toUpperCase() : '?') + (sh ? ' ' + SL(sh) : '');
      }).join(' | ');
      return [p.n, P[p.winner], P[p.server], p.win_cause, p.loss_cause, p.end_detail || '',
        p.serve || '', p.serve_placement || '', p.shots_in_rally || 0, strokes,
        p.wing || '', SL(p.shot_type), p.zone || '', p.zone_lane || '', P[M.lastHitter(p)] || '', p.end_miss || '', p.end_land || '', p.land_depth || '',
        p.forcing ? (p.forcing.wing || '') : '', p.forcing ? SL(p.forcing.shot_type) : '',
        p.forcing ? (p.forcing.zone || '') : '', p.forcing ? (p.forcing.lane || '') : '',
        p.forcing ? (p.forcing.land || '') : '', p.forcing ? (p.forcing.depth || '') : '', fmtTime(p.video_time),
        p.ai_shots != null ? p.ai_shots : '', M.pointCodeText(p, match),
        p.winner || '', p.server || '', M.lastHitter(p) || '', p.ai_idx != null ? p.ai_idx + 1 : '',
        p.video_time != null ? p.video_time.toFixed(2) : '', sidesCSV[p.n - 1] || '', aEndsCSV[p.n - 1] || ''];
    });
    const esc = v => {
      const t = String(v == null ? '' : v);
      return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    // stats summary block on top
    const s2 = M.getStats(match);
    const meta = [
      ['TactIQ Studio match export'], [P.A + ' vs ' + P.B],
      ['date', new Date(match.createdAt).toLocaleString()],
      ['source', match.source || 'live'], ['clip', match.videoName || ''],
      ['win points', s2.win_points], ['lost points', s2.lost_points], ['balance', s2.balance_point],
      ['won by consistency', s2.how_you_won.consistency.n + ' (' + s2.how_you_won.consistency.pct + '%)'],
      ['won by aggressive', s2.how_you_won.aggressive.n + ' (' + s2.how_you_won.aggressive.pct + '%)'],
      ['won by serve', s2.how_you_won.serve.n + ' (' + s2.how_you_won.serve.pct + '%)'],
      ['opp double faults', s2.how_you_won.opp_double_faults.n],
      ['your unforced errors', s2.how_you_lost.your_unforced_errors.n],
      ['1st serve %', s2.serve.first_serve_pct], ['2nd serve %', s2.serve.second_serve_pct],
      ['double faults', s2.serve.double_faults],
      ['FH consistency %', s2.consistency.fh.pct], ['BH consistency %', s2.consistency.bh.pct],
      [], ['SHOT MIX'], ['shot', 'hit', 'errors', '% in play'],
      ...s2.shot_mix.map(r => [r.wing.toUpperCase() + ' ' + SL(r.shot), r.n, r.errors, r.in_play_pct]),
      [], ['POINT BY POINT'],
    ];
    return [...meta.map(r => r.map(esc).join(',')), head.join(','),
            ...rows.map(r => r.map(esc).join(','))].join('\n');
  }

  function download(content, filename, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const safeName = match =>
    (match.players.A + '-vs-' + match.players.B + '-' + new Date(match.createdAt).toISOString().slice(0, 10))
      .replace(/[^a-z0-9\-]/gi, '_');

  function exportCSV(match) { download(matchToCSV(match), safeName(match) + '.csv', 'text/csv'); }
  function exportJSON(match) { download(JSON.stringify(match, null, 2), safeName(match) + '.json', 'application/json'); }

  async function shareCSV(match) {
    const file = new File([matchToCSV(match)], safeName(match) + '.csv', { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: 'TactIQ Studio match data' }); return; } catch (e) { return; }
    }
    exportCSV(match);
  }

  function importJSON(file, done) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const m = JSON.parse(r.result);
        if (!m || !m.players || !Array.isArray(m.points)) throw new Error('not a TactIQ Studio match file');
        // fresh id if it clashes, so imports never overwrite
        if (M.loadMatch(m.id)) m.id = 'match_' + Date.now();
        m.source = m.source || 'live';
        m.current = { serve: null, serveFaults: 0, strokes: [] };
        M.saveMatch(m);
        done(null, m);
      } catch (e) { done(e); }
    };
    r.onerror = () => done(new Error('could not read file'));
    r.readAsText(file);
  }

  // ================= shared breakdown renderer =========================
  function renderBreakdown(container, match, opts = {}) {
    if (!container || !match) return;
    const s = M.getStats(match);
    const P = match.players;
    container.innerHTML = '';

    const head = el('p', 'cvt-label', 'Point breakdown · ' + P.A + ' vs ' + P.B +
      ' · ' + new Date(match.createdAt).toLocaleDateString() +
      (match.source === 'video' ? ' · 🎬 ' + (match.videoName || 'video') : ''));
    head.style.marginBottom = '10px';
    container.appendChild(head);

    if (opts.exportBar !== false) {
      const bar = el('div', 'cvt-exp');
      const mk = (label, fn) => { const b = el('button', 'cvt-btn', label); b.onclick = fn; return b; };
      bar.appendChild(el('span', 'cvt-label', 'Export:'));
      bar.appendChild(mk('📤 Share CSV', () => shareCSV(match)));
      bar.appendChild(mk('📊 CSV', () => exportCSV(match)));
      bar.appendChild(mk('🗂 JSON', () => exportJSON(match)));
      container.appendChild(bar);
    }

    const cards = el('div', 'cvt-cards');
    cards.innerHTML =
      `<div class="cvt-card"><b>${s.win_points}</b><span>Win points</span></div>
       <div class="cvt-card"><b style="color:#f0f7ec">${s.lost_points}</b><span>Lost points</span></div>
       <div class="cvt-card hl"><b>${(s.balance_point >= 0 ? '+' : '') + s.balance_point}</b><span>Balance point</span></div>`;
    container.appendChild(cards);

    const vis = el('div');
    container.appendChild(vis);
    if (window.CourtVisionCharts) CourtVisionCharts.renderInto(vis, match);

    BAR_DEFS.forEach(([title, rows, key, lossCls]) => {
      container.appendChild(el('p', 'cvt-q', title));
      rows.forEach(([k, label]) => {
        const d = s[key][k];
        container.appendChild(el('div', 'cvt-stat', `<span>${label}</span><span>${d.n} · ${d.pct}%</span>`));
        const bar = el('div', 'cvt-bar'); const fill = el('div', 'cvt-fill ' + lossCls);
        fill.style.width = d.pct + '%'; bar.appendChild(fill); container.appendChild(bar);
      });
      if (key === 'how_you_won' && (s.aggressive_split.clean_winners || s.aggressive_split.forced_errors)) {
        container.appendChild(el('div', 'cvt-stat',
          `<span style="color:#8fa9c4">↳ aggressive split</span><span style="color:#8fa9c4">${s.aggressive_split.clean_winners} winners · ${s.aggressive_split.forced_errors} forced errors</span>`));
      }
    });

    if (s.shot_mix.length) {
      container.appendChild(el('p', 'cvt-q', 'Shot mix'));
      s.shot_mix.forEach(r => container.appendChild(el('div', 'cvt-stat',
        `<span>${r.wing.toUpperCase()} ${M.SHOT_LABELS[r.shot] || r.shot}</span><span>${r.n} hit · <span style="color:${r.errors ? '#D2693C' : '#d9f64b'}">${r.errors} err</span> · ${r.in_play_pct}% in</span>`)));
    }

    // v5.2: split last-shot outcomes into winners / forced errors / unforced errors
    const tally = list => {
      const t = { w: 0, f: 0, u: 0 };
      list.forEach(x => { if (x.outcome === 'aggressive_win') t.w++; else if (x.end === 'forced_error') t.f++; else t.u++; });
      return t;
    };
    const fmtT = t => `<span><span style="color:#d9f64b">${t.w} winner${t.w === 1 ? '' : 's'}</span> · ` +
      `<span style="color:#f2c14e">${t.f} forced err</span> · <span style="color:#D2693C">${t.u} unforced err</span></span>`;
    if (s.shot_map.length) {
      container.appendChild(el('p', 'cvt-q', 'Shot selection & court position · ' + P.A + "'s last shots"));
      M.ZONES.forEach(z => {
        const inZone = s.shot_map.filter(x => x.zone === z);
        if (!inZone.length) return;
        container.appendChild(el('div', 'cvt-stat', `<span>${ZONE_LABELS[z]}</span>${fmtT(tally(inZone))}`));
      });
      const byShot = {};
      s.shot_map.forEach(x => {
        if (!x.wing || !x.shot_type) return;
        const k = x.wing.toUpperCase() + ' ' + (M.SHOT_LABELS[x.shot_type] || x.shot_type);
        (byShot[k] = byShot[k] || []).push(x);
      });
      Object.entries(byShot).sort((a, b) => b[1].length - a[1].length).forEach(([k, v]) =>
        container.appendChild(el('div', 'cvt-stat', `<span>${k}</span>${fmtT(tally(v))}`)));
    }
    if ((s.opp_shot_map || []).length) {
      container.appendChild(el('p', 'cvt-q', P.B + "'s last shots (opponent)"));
      const ob = {};
      s.opp_shot_map.forEach(x => {
        const k = (x.wing ? x.wing.toUpperCase() + ' ' + (M.SHOT_LABELS[x.shot_type] || x.shot_type || '') : '') +
                  (x.zone ? (x.wing ? ' · ' : '') + ZONE_LABELS[x.zone] : '');
        (ob[k] = ob[k] || []).push(x);
      });
      Object.entries(ob).sort((a, b) => b[1].length - a[1].length).forEach(([k, v]) =>
        container.appendChild(el('div', 'cvt-stat', `<span>${k}</span>${fmtT(tally(v))}`)));
    }

    // v5: where errors went + the patterns that won points (winner shots and forcing shots)
    const desc = (wing, shot, zone, land) => [
      wing ? wing.toUpperCase() + (shot ? ' ' + (M.SHOT_LABELS[shot] || shot) : '') : (shot ? (M.SHOT_LABELS[shot] || shot) : ''),
      zone ? 'from ' + (ZONE_SHORT[zone] || zone) : '', land ? '→ ' + land : ''].filter(Boolean).join(' · ');
    const errPts = match.points.filter(p => p.end_miss);
    if (errPts.length) {
      container.appendChild(el('p', 'cvt-q', 'Where the errors went'));
      ['A', 'B'].forEach(w => {
        const mine = errPts.filter(p => M.lastHitter(p) === w);
        if (!mine.length) return;
        const c = { net: 0, long: 0, wide: 0 }; mine.forEach(p => { if (c[p.end_miss] != null) c[p.end_miss]++; });
        container.appendChild(el('div', 'cvt-stat', `<span>${P[w]}</span><span style="color:#D2693C">Net ${c.net} · Long ${c.long} · Wide ${c.wide}</span>`));
      });
    }
    const pats = { A: {}, B: {} };
    match.points.forEach(p => {
      if (p.end_detail === 'winner' && (p.wing || p.zone || p.end_land)) {
        const k = desc(p.wing, p.shot_type, p.zone, p.end_land) + ' (winner)';
        pats[p.winner][k] = (pats[p.winner][k] || 0) + 1;
      }
      if (p.end_detail === 'forced_error' && p.forcing) {
        const f = p.forcing, k = desc(f.wing, f.shot_type, f.zone, f.land) + ' (forced error)';
        pats[p.winner][k] = (pats[p.winner][k] || 0) + 1;
      }
    });
    ['A', 'B'].forEach(w => {
      const e = Object.entries(pats[w]);
      if (!e.length) return;
      container.appendChild(el('p', 'cvt-q', 'Patterns that won points · ' + P[w]));
      e.sort((a, b) => b[1] - a[1]).forEach(([k, n]) =>
        container.appendChild(el('div', 'cvt-stat', `<span>${k}</span><span style="color:#d9f64b">${n}</span>`)));
    });

    if (match.points.length) {
      container.appendChild(el('p', 'cvt-q', 'Point log'));
      const causeL = { consistency: 'consistency', aggressive: 'aggressive', serve: 'serve', opp_double_fault: 'opp. DF' };
      const endL = { winner: '🎯', forced_error: '💪', unforced_error: '❌', double_fault: '🎁' };
      match.points.slice().reverse().forEach(p => {
        const shot = (p.shot_type ? ` · ${P[M.lastHitter(p)] || ''} ${(p.wing || '').toUpperCase()} ${(M.SHOT_LABELS[p.shot_type] || p.shot_type)}` : '') +
          (p.end_miss ? ' → ' + MISS_LABELS[p.end_miss] : '') + (p.end_land ? ' → ' + p.end_land : '');
        const srv = p.serve ? ` · ${p.serve.replace(/_/g, ' ')}` : '';
        const vt = (p.video_time != null)
          ? ` <span style="color:#3d5f80">· ${String(Math.floor(p.video_time / 60)).padStart(2, '0')}:${String(Math.floor(p.video_time % 60)).padStart(2, '0')}</span>` : '';
        const row = el('div', 'cvt-stat',
          `<span>#${p.n} ${match.players[p.winner]} ${endL[p.end_detail] || ''}</span><span>${causeL[p.win_cause]}${srv}${shot}${vt}</span>`);
        if (opts.onPointClick && p.video_time != null) {
          row.style.cursor = 'pointer';
          row.onclick = () => opts.onPointClick(p);
        }
        container.appendChild(row);
      });
    }

    const foot = el('div', 'cvt-cards');
    foot.style.marginTop = '12px';
    foot.innerHTML =
      `<div class="cvt-card"><b>${s.serve.service_points ? s.serve.first_serve_pct + '%' : '–'}</b><span>1st serve %</span></div>
       <div class="cvt-card"><b>${s.consistency.fh.strokes ? s.consistency.fh.pct + '%' : '–'}</b><span>FH consistency</span></div>
       <div class="cvt-card"><b>${s.consistency.bh.strokes ? s.consistency.bh.pct + '%' : '–'}</b><span>BH consistency</span></div>`;
    container.appendChild(foot);
  }

  // ================= the tagger factory ================================
  function create(opts = {}) {
    const source = opts.source || 'live';
    const floating = !opts.mount;
    let match = null;
    let selZone = null, selWing = null, selShot = null, pending = null;
    let shotL = {}, shotF = {};   // v5: last shot (whoever ended the rally) + forcing shot
    let secondServe = false, selFirstServer = 'A';
    let aiHint = null;                 // v4.4 suggestion from TactIQ (never auto-saved)
    let savedCount = 0;

    const panel = el('div', 'cvt-panel ' + (floating ? 'float' : 'inline') + (opts.compact ? ' compact' : ''));
    panel.innerHTML = `
      <div class="cvt-head">
        <span class="cvt-label" data-r="title">Live tagging</span>
        <span>
          <button class="cvt-x" data-r="undopoint" style="color:#D2693C">↩ undo point</button>
          <button class="cvt-x" data-r="newmatch">＋ new match</button>
          <button class="cvt-x" data-r="viewlog">☰ log</button>
          <button class="cvt-x" data-r="viewstats">📊 stats</button>
          ${floating ? '<button class="cvt-x" data-r="close">✕ close</button>' : ''}
        </span>
      </div>

      <div class="cvt-sec" data-s="setup">
        <p class="cvt-q">Match setup</p>
        <p class="cvt-label" style="margin-bottom:4px">Your player</p>
        <input class="cvt-input" data-r="nameA" placeholder="e.g. Mali S." />
        <p class="cvt-label" style="margin-bottom:4px">Opponent</p>
        <input class="cvt-input" data-r="nameB" placeholder="e.g. K. Boon" />
        <p class="cvt-q" style="font-size:13px">Who serves first?</p>
        <div class="cvt-grid2" data-r="firstserver"></div>
        <button class="cvt-save" data-r="start">Start match</button>
      </div>

      <div data-s="live" style="display:none">
        <div class="cvt-aihint" data-r="aihint"></div>
        <div class="cvt-score" data-r="scoreboard"></div>
        <div class="cvt-code"><div class="l">Point code · builds as you tap</div><div class="t" data-r="code1"></div></div>
        <div class="cvt-ends" data-r="ends">🔄 Change ends</div>
        <p style="font-size:12px;color:#9fb3c8;margin:0 0 6px" data-r="server"></p>
        <div class="cvt-serves">
          <button class="cvt-btn cvt-pill cvt-serve" data-pl="t">1st in · T</button>
          <button class="cvt-btn cvt-pill cvt-serve" data-pl="body">1st in · Body</button>
          <button class="cvt-btn cvt-pill cvt-serve" data-pl="angle">1st in · Wide</button>
          <button class="cvt-btn cvt-pill" data-r="sfault">Fault</button>
          <button class="cvt-btn cvt-pill cvt-acebtn" data-pl="t">⚡Ace · T</button>
          <button class="cvt-btn cvt-pill cvt-acebtn" data-pl="body">⚡Ace · Body</button>
          <button class="cvt-btn cvt-pill cvt-acebtn" data-pl="angle">⚡Ace · Wide</button>
          <button class="cvt-btn cvt-pill" data-r="undoserve">↩ undo serve</button>
        </div>
        <div class="cvt-row" style="justify-content:space-between">
          <span style="font-size:12px;color:#9fb3c8" data-r="tally">Rally: FH 0 · BH 0</span>
          <button class="cvt-btn cvt-pill" data-r="undo" style="padding:9px 18px">↩ undo</button>
        </div>
        <div class="cvt-wings">
          <div><p class="cvt-wingtitle" style="color:#d9f64b">FH · forehand</p><div class="cvt-shotgrid">${cellsHTML('fh')}</div></div>
          <div><p class="cvt-wingtitle">BH · backhand</p><div class="cvt-shotgrid">${cellsHTML('bh')}</div></div>
        </div>
        <button class="cvt-save" data-r="end">Rally ended →</button>
      </div>

      <div class="cvt-sec" data-s="point">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <p class="cvt-q" style="margin:0">Who hit the last shot?</p>
          <button class="cvt-x" data-r="backlive">← back</button>
        </div>
        <div class="cvt-endgrid" data-r="endgrid"></div>
        <button class="cvt-x" data-r="skippt" style="display:block;margin:12px auto 0">✕ skip this point</button>
      </div>

      <div class="cvt-sec" data-s="shot">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
          <p class="cvt-label" data-r="shothead" style="margin:0"></p>
          <button class="cvt-x" data-r="backpoint">← back</button>
        </div>
        <div class="cvt-code"><div class="l">Point code</div><div class="t" data-r="code2"></div></div>
        <div class="cvt-two" data-r="two"><div data-r="colF"></div><div data-r="colL"></div></div>
        <p class="cvt-err" data-r="shoterr"></p>
        <button class="cvt-save" data-r="saveshot">Save ✓</button>
        <button class="cvt-x" data-r="skipshot" style="display:block;margin:8px auto 0">skip</button>
      </div>

      <div class="cvt-sec" data-s="edit">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
          <p class="cvt-label" data-r="edhead" style="margin:0"></p>
          <button class="cvt-x" data-r="edclose">✕ close</button>
        </div>
        <div class="cvt-code"><div class="l">Point code · updates as you edit</div><div class="t" data-r="code3"></div></div>
        <div data-r="edbody"></div>
        <div class="cvt-two" data-r="edtwo"><div data-r="edF"></div><div data-r="edL"></div></div>
        <p class="cvt-err" data-r="ederr"></p>
        <div style="display:flex;gap:8px"><button class="cvt-btn" data-r="edcancel" style="flex:1">Cancel</button>
          <button class="cvt-save" data-r="edsave" style="flex:2;margin:0">Save changes ✓</button></div>
        <p class="cvt-label" style="text-align:center;margin-top:8px">The score and stats of every later point update by themselves</p>
      </div>

      <div class="cvt-sec" data-s="log">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
          <p class="cvt-label" data-r="loghead" style="margin:0">Match log</p>
          <button class="cvt-x" data-r="backlog">← back to tagging</button>
        </div>
        <div data-r="log"></div>
      </div>

      <div class="cvt-sec" data-s="stats">
        <div data-r="breakdown"></div>
        <button class="cvt-save" data-r="next">Next point →</button>
      </div>`;

    const $ = r => panel.querySelector('[data-r="' + r + '"]');
    const $s = s => panel.querySelector('[data-s="' + s + '"]');
    const names = () => match.players;
    const SCREENS = ['setup', 'live', 'point', 'shot', 'edit', 'log', 'stats'];
    const show = id => SCREENS.forEach(s => {
      const n = $s(s);
      if (s === 'live') n.style.display = (s === id) ? 'block' : 'none';
      else n.classList.toggle('show', s === id);
    });
    const flash = b => { b.classList.add('sel'); setTimeout(() => b.classList.remove('sel'), 250); };
    // ---- v6.2 point code ----
    const escH = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const codeHTML = toks => toks.length
      ? toks.map(x => `<span class="cvt-tk ${x.who || ''} ${x.kind}">${escH(x.t)}</span>`).join('')
      : '';
    function livePoint() {
      const c = match.current;
      const p = { server: match.server, serve: c.serve, serve_placement: c.servePlacement || null,
                  serveFaults: c.serveFaults, strokes: c.strokes };
      if (pending) {
        const f = (pending.how === 'forced' && (shotF.wing || shotF.zone || shotF.land))
          ? { wing: shotF.wing || null, shot_type: shotF.shot || null, zone: shotF.zone || null, lane: shotF.lane || null,
              land: shotF.land || null, depth: shotF.depth || null } : null;
        Object.assign(p, { winner: pending.winner, win_cause: pending.winCause, end_detail: pending.endDetail,
          wing: shotL.wing || null, shot_type: shotL.shot || null, zone: shotL.zone || null, zone_lane: shotL.lane || null,
          end_land: shotL.land || null, land_depth: shotL.depth || null, end_miss: shotL.miss || null, forcing: f });
        if (aiHint && aiHint.shots != null) p.ai_shots = aiHint.shots;
      }
      return p;
    }
    let codeHook = () => paintCode();     // v6.5: the edit screen swaps this for its own painter
    function paintCode() {
      if (!match) return;
      const toks = M.pointCode(livePoint(), match);
      const c1 = $('code1'), c2 = $('code2');
      c1.innerHTML = codeHTML(toks) || 'Tap the serve to start the code';
      c1.classList.toggle('empty', !toks.length);
      if (pending) c2.innerHTML = codeHTML(toks);
    }
    const vtime = () => (opts.getVideoTime ? opts.getVideoTime() : null);

    // ---- setup ----
    function buildSetup() {
      const box = $('firstserver'); box.innerHTML = '';
      [['A', 'Your player'], ['B', 'Opponent']].forEach(([k, label]) => {
        const b = el('button', 'cvt-btn' + (k === selFirstServer ? ' sel' : ''), label);
        b.onclick = () => { selFirstServer = k; [...box.children].forEach(c => c.classList.remove('sel')); b.classList.add('sel'); };
        box.appendChild(b);
      });
    }
    $('start').onclick = () => {
      match = M.newMatch({
        playerA: $('nameA').value.trim() || 'Player',
        playerB: $('nameB').value.trim() || 'Opponent',
        server: selFirstServer, source,
        videoName: opts.videoName ? opts.videoName() : null,
      });
      if (source === 'live') window.cvMatch = match;
      M.saveMatch(match); refreshAll(); show('live');
    };
    $('newmatch').onclick = () => { $('title').textContent = 'Match setup'; buildSetup(); show('setup'); };

    // ---- point card ----
    const END_COLS = [['winner', '🎯', 'Winner'], ['forced', '💪', 'Forced err'], ['unforced', '❌', 'Unforced']];
    function buildEndGrid() {
      const g = $('endgrid'); g.innerHTML = '';
      [['A', names().A, 'your player'], ['B', names().B, 'opponent']].forEach(([who, name, role]) => {
        g.appendChild(el('div', 'cvt-endname',
          `<span style="text-align:center;color:#f0f7ec">${name}<br><small style="font-size:9px;color:#8fa9c4;font-weight:400">${role}</small></span>`));
        END_COLS.forEach(([how, icon, label]) => {
          const pt = (how === 'winner')
            ? '<small style="display:block;font-size:9px;color:#d9f64b;margin-top:2px">get pt</small>'
            : '<small style="display:block;font-size:9px;color:#D2693C;margin-top:2px">lost pt</small>';
          const isAi = aiHint && aiHint.who === who && aiHint.how === how;
          const b = el('button', 'cvt-endbtn' + (isAi ? ' ai' : ''),
            `<p>${icon}</p><span>${label}</span>${pt}${isAi ? '<span class="aitag">🤖 AI</span>' : ''}`);
          b.onclick = () => onPointEnd(who, how);
          g.appendChild(b);
        });
      });
    }
    function endSummary(d) {
      const c = { consistency: 'consistency', serve: 'serve play',
        aggressive: d.endDetail === 'forced_error' ? 'aggressive (forced the error)' : 'aggressive play' };
      return names()[d.winner] + ' wins · ' + (c[d.winCause] || d.winCause);
    }
    function onPointEnd(who, how) {
      // v5: every rally ending opens the shot card. `who` = the player who hit the last shot.
      const d = M.derivePointEnd(match, who, how);
      pending = Object.assign({}, d, { ender: who, how });
      const last = M.lastStroke(match);            // rally taps are your player's (A) strokes
      shotL = {}; shotF = {};
      if (last && last.wing) {
        if (who === 'A') shotL = { wing: last.wing, shot: last.shot || null };
        else if (how === 'forced' && d.winner === 'A') shotF = { wing: last.wing, shot: last.shot || null };
      }
      // AI hit-from suggestion (v6.4: zone + lane A–D) — only when the AI saw the same player end the point
      if (aiHint && aiHint.zone && (!aiHint.who || aiHint.who === who)) {
        shotL.zone = aiHint.zone;
        if (aiHint.lane) shotL.lane = aiHint.lane;
      }
      openShotCard(); show('shot');
    }

    // ---- shot detail (v5) ----
    function buildCol(box, st, o) {
      box.innerHTML = '';
      box.appendChild(el('p', 'cvt-coltitle', o.title +
        (o.required ? '<span class="cvt-req">required</span>' : '<span class="cvt-opt">optional</span>')));
      const mkRow = (cls, keys, labels, field, small) => {
        const r = el('div', cls);
        keys.forEach(k => {
          const b = el('button', '', labels[k] || k);
          if (st[field] === k) b.classList.add('sel');
          b.onclick = () => {
            st[field] = (st[field] === k) ? null : k;
            [...r.children].forEach(x => x.classList.toggle('sel', x === b && st[field] === k));
            if (field === 'wing') paintGrid();
            $('shoterr').textContent = ''; codeHook();
          };
          r.appendChild(b);
        });
        return r;
      };
      box.appendChild(mkRow('cvt-opts', M.WINGS, { fh: 'FH · forehand', bh: 'BH · backhand' }, 'wing'));
      const grid = el('div', 'cvt-shotgrid'); grid.style.marginTop = '6px';
      M.SHOT_TYPES.forEach(sh => {
        const b = el('button', 'cvt-cell', M.SHOT_LABELS[sh]); b.dataset.shot = sh;
        b.onclick = () => {
          if (!st.wing) { $('shoterr').textContent = 'Pick FH or BH first'; return; }
          st.shot = (st.shot === sh) ? null : sh; paintGrid(); $('shoterr').textContent = ''; codeHook();
        };
        grid.appendChild(b);
      });
      function paintGrid() {
        const ok = st.wing && M.WING_SHOTS ? M.WING_SHOTS[st.wing] : M.SHOT_TYPES;
        if (st.shot && !ok.includes(st.shot)) st.shot = null;        // e.g. In-in is forehand only
        [...grid.children].forEach(b => {
          b.style.display = ok.includes(b.dataset.shot) ? '' : 'none';
          b.classList.toggle('sel', b.dataset.shot === st.shot);
          b.dataset.wing = st.wing || '';
          b.style.opacity = st.wing ? '1' : '.45';
        });
      }
      box.appendChild(grid); paintGrid();
      if (o.miss) {
        box.appendChild(el('p', 'cvt-sub', 'Where did it go?'));
        box.appendChild(mkRow('cvt-opts', M.MISSES, MISS_LABELS, 'miss'));
      }
      // v6.2: one court — tap the other side for where it landed (3 × 4), your side for where it was hit from (5 × 4)
      box.appendChild(el('p', 'cvt-sub', o.land
        ? 'Tap the court <span class="cvt-opt">top: where it landed · bottom: hit from</span>'
        : 'Hit from where? <span class="cvt-opt">tap the court</span>'));
      const court = el('div', 'cvt-court');
      box.appendChild(court);
      renderCourt(court, st, o);
    }
    function renderCourt(box, st, o) {
      box.innerHTML = '';
      const redo = () => { renderCourt(box, st, o); $('shoterr').textContent = ''; codeHook(); };
      const mkCell = (on, label, fn) => { const b = el('button', 'cvt-cc' + (on ? ' sel' : ''), on ? label : ''); b.onclick = fn; return b; };
      const row = (lab, part, cells, cls) => {
        const r = el('div', 'cvt-crow' + (cls ? ' ' + cls : ''));
        r.appendChild(el('span', 'cvt-clab' + (part ? ' part' : ''), lab));
        cells.forEach(c => r.appendChild(c));
        box.appendChild(r);
      };
      const HIT_LANES = [...M.LANDS].reverse();    // v6.7: lanes belong to a half; A is on the RIGHT of the player in it
      const laneRow = (ls) => { const r = el('div', 'cvt-clanes'); r.innerHTML = '<span></span>' + ls.map(l => `<span>${l}</span>`).join(''); box.appendChild(r); };
      if (o.land) {
        box.appendChild(el('div', 'cvt-ccap o', 'LANDED · other side'));
        laneRow(M.LANDS);
        M.DEPTHS.forEach(d => row(M.DEPTH_LABELS[d], st.land && !st.depth && false, M.LANDS.map(l =>
          mkCell(st.land === l && st.depth === d, l + '·' + M.DEPTH_LABELS[d], () => {
            const same = st.land === l && st.depth === d;
            st.land = same ? null : l; st.depth = same ? null : d; redo();
          })), 'opp'));
      }
      box.appendChild(el('div', 'cvt-cnet', 'NET'));
      M.ZONES.forEach((z, i) => row(ZONE_SHORT[z], st.zone === z && !st.lane, HIT_LANES.map(l =>
        mkCell(st.zone === z && st.lane === l, l + '·' + ZONE_SHORT[z], () => {
          const same = st.zone === z && st.lane === l;
          st.zone = same ? null : z; st.lane = same ? null : l; redo();
        })), (i >= 3 ? 'out' : '') + (i === 3 ? ' base' : '')));
      laneRow(HIT_LANES);
      box.appendChild(el('div', 'cvt-ccap', "HIT FROM · hitter's side · thick line = baseline"));
      const sum = [];
      if (o.land && st.land) sum.push('landed <b>' + st.land + (st.depth ? ' · ' + M.DEPTH_LABELS[st.depth] : '') + '</b>');
      if (st.zone) sum.push('hit from <b>' + (st.lane ? st.lane + ' · ' : '') + ZONE_SHORT[st.zone] + '</b>');
      box.appendChild(el('div', 'cvt-csum', sum.length ? sum.join(' &nbsp;·&nbsp; ') : 'A is always on the RIGHT of the player in that half'));
    }
    function openShotCard() {
      const d = pending, other = d.ender === 'A' ? 'B' : 'A';
      const isErr = d.how !== 'winner', forced = d.how === 'forced';
      const howL = { winner: 'winner', forced: 'forced error', unforced: 'unforced error' }[d.how];
      $('shothead').textContent = names()[d.winner] + ' wins · ' + names()[d.ender] + ' ' + howL;
      $('two').classList.toggle('dual', forced);
      $('colF').style.display = forced ? '' : 'none';
      if (forced) buildCol($('colF'), shotF, { title: '1 · ' + names()[other] + "'s forcing shot", required: false, land: true });
      buildCol($('colL'), shotL, {
        title: (forced ? '2 · ' : '') + names()[d.ender] + "'s last shot" + (isErr ? ' (error)' : ' (winner)'),
        required: isErr, miss: isErr, land: !isErr });
      $('skipshot').style.display = isErr ? 'none' : 'block';
      $('shoterr').textContent = '';
      paintCode();
    }
    function finishPending(detail) {
      if (!pending) return;
      M.savePoint(match, { winner: pending.winner, winCause: pending.winCause, endDetail: pending.endDetail, shotDetail: detail, videoTime: vtime() });
      pending = null; backToLive();
    }
    $('saveshot').onclick = () => {
      if (!pending) return;
      const isErr = pending.how !== 'winner';
      if (isErr && !(shotL.wing && shotL.shot)) {
        $('shoterr').textContent = 'Pick ' + names()[pending.ender] + "'s last shot first (FH/BH + shot)";
        return;
      }
      const f = (pending.how === 'forced' && (shotF.wing || shotF.shot || shotF.zone || shotF.land))
        ? { wing: shotF.wing || null, shot_type: shotF.shot || null, zone: shotF.zone || null, lane: shotF.lane || null,
            land: shotF.land || null, depth: shotF.depth || null } : null;
      const any = shotL.wing || shotL.shot || shotL.zone || shotL.land || shotL.miss || f;
      finishPending(any ? { zone: shotL.zone || null, zoneLane: shotL.lane || null, wing: shotL.wing || null, shotType: shotL.shot || null,
        land: shotL.land || null, landDepth: shotL.depth || null, miss: shotL.miss || null, forcing: f } : null);
    };
    $('skipshot').onclick = () => finishPending(null);

    // ---- live screen ----
    function updateLive() {
      if (!match) return;
      const counts = {}; let fh = 0, bh = 0;
      match.current.strokes.forEach(x => {
        const wing = x && x.wing ? x.wing : (x === 'fh' || x === 'bh' ? x : null);
        const shot = x && x.shot ? x.shot : null;
        if (wing === 'fh') fh++; if (wing === 'bh') bh++;
        if (wing && shot) counts[wing + '-' + shot] = (counts[wing + '-' + shot] || 0) + 1;
      });
      panel.querySelectorAll('[data-n]').forEach(n => n.textContent = counts[n.dataset.n] || 0);
      $('tally').textContent = `Rally: FH ${fh} · BH ${bh}`;
      paintCode();

      const sc = M.getScore(match);
      $('server').innerHTML = names()[sc.server] + ' serving:' +
        (secondServe ? ' <span style="background:#D2693C;color:#0b1e33;border-radius:8px;padding:1px 8px;font-size:10px;font-weight:700">2nd SERVE</span>' : '');
      panel.querySelectorAll('.cvt-serve').forEach(b =>
        b.textContent = (secondServe ? '2nd in · ' : '1st in · ') + ({ t: 'T', body: 'Body', angle: 'Wide' }[b.dataset.pl] || b.dataset.pl));
      $('title').textContent = (source === 'video' ? 'Studio tagging · Point ' : 'Live tagging · Point ') + (match.points.length + 1);

      const mark = w => (sc.server === w && !sc.finished) ? '⚡' : '';
      const pair = (a, b) => (a >= b ? `<b>${a}</b>` : `<i>${a}</i>`) + '<i>-</i>' + (b >= a ? `<b>${b}</b>` : `<i>${b}</i>`);
      const setsStr = sc.setHistory.map(x => x.A + '-' + x.B).join(' ');
      const hot = /Ad|Deuce/.test(sc.gameScore) || sc.tiebreak;
      $('scoreboard').innerHTML = `<div class="cvt-sb">
          <span class="cvt-sbnames">${mark('A')}${names().A} <i style="color:#8fa9c4;font-style:normal">vs</i> ${mark('B')}${names().B}</span>
          <span class="cvt-sbsmall">SETS ${pair(sc.sets.A, sc.sets.B)}${setsStr ? ` <small style="color:#3d5f80">(${setsStr})</small>` : ''}</span>
          <span class="cvt-sbsmall">GAMES ${pair(sc.games.A, sc.games.B)}</span>
          ${sc.finished ? `<span class="cvt-sbmain">🏆 ${names()[sc.matchWinner]}</span>`
          : `<span class="cvt-sbmain${hot ? ' hot' : ''}${sc.tiebreak ? ' tb' : ''}">${sc.gameScore}</span>
             <span class="cvt-sbsmall" style="width:100%;text-align:right">score shown as ${names().A} – ${names().B} · ⚡ = serving · an ace gives the point to the server</span>`}
        </div>`;
      $('ends').classList.toggle('show', sc.changeEnds && !sc.finished);
      const h = $('aihint');
      h.classList.toggle('show', !!aiHint);
      if (aiHint) {
        const who = aiHint.who ? names()[aiHint.who] : '';
        h.innerHTML = '🤖 <b style="color:#f0f7ec">AI suggests:</b> ' + (aiHint.text || '') +
          (who ? ' <span style="color:#8fa9c4">(' + who + ')</span>' : '') +
          (aiHint.serveNo === 2 ? ' · <span style="color:#D2693C">1st serve was a fault</span>' : '');
      }
      panel.querySelectorAll('.cvt-acebtn').forEach(b => b.classList.toggle('ai', !!aiHint && aiHint.how === 'ace'));
      $('sfault').classList.toggle('ai', !!aiHint && (aiHint.how === 'double_fault' || (aiHint.serveNo === 2 && !secondServe)));
    }
    function refreshAll() {
      updateLive();
      if (match) renderBreakdown($('breakdown'), match);
      if (source === 'live' && typeof renderMatchesTab === 'function') {
        const mt = document.getElementById('cv-breakdown');
        if (mt) renderMatchesTab(mt);
      }
    }
    function backToLive() {
      selZone = selWing = selShot = null; pending = null; secondServe = false; shotL = {}; shotF = {};
      panel.querySelectorAll('.sel').forEach(x => x.classList.remove('sel'));
      // v6: keep the AI's rally length on the point just saved (feeds Match analytics)
      if (match && match.points.length > savedCount && aiHint) {
        const lp = match.points[match.points.length - 1];
        if (aiHint.shots != null && lp.ai_shots == null) lp.ai_shots = aiHint.shots;
        if (aiHint.idx != null) { lp.ai_idx = aiHint.idx; lp.ai_end = { who: aiHint.who || null, how: aiHint.how || null }; }   // v6.2
        if (aiHint.start != null) lp.ai_start = aiHint.start;   // v6.3: clip times from the AI point
        if (aiHint.end != null) lp.ai_end_s = aiHint.end;
      }
      refreshAll(); M.saveMatch(match); show('live');
      if (match && match.points.length > savedCount && opts.onPointSaved) {
        savedCount = match.points.length;
        opts.onPointSaved(match);
      }
      if (match) savedCount = match.points.length;
    }

    // ---- wiring ----
    panel.querySelectorAll('.cvt-serve').forEach(b => b.onclick = e => {
      M.recordServe(match, 'in', e.currentTarget.dataset.pl);
      panel.querySelectorAll('.cvt-serve').forEach(x => x.classList.remove('sel'));
      e.currentTarget.classList.add('sel'); $('sfault').classList.remove('sel');
    });
    $('sfault').onclick = e => {
      flash(e.currentTarget);
      const r = M.recordServe(match, 'fault');
      if (r.doubleFault) backToLive(); else { secondServe = true; updateLive(); }
    };
    panel.querySelectorAll('.cvt-acebtn').forEach(b => b.onclick = e => {
      flash(e.currentTarget);
      const srv = match.server;
      M.recordServe(match, 'in', e.currentTarget.dataset.pl);
      M.savePoint(match, { winner: srv, winCause: 'serve', endDetail: 'winner', videoTime: vtime() });
      backToLive();
    });
    $('undoserve').onclick = e => {
      const c = match.current;
      if (!c.serve && c.serveFaults === 0) return;
      flash(e.currentTarget);
      c.serve = null; c.serveFaults = 0; c.servePlacement = null; secondServe = false;
      panel.querySelectorAll('.cvt-serve').forEach(x => x.classList.remove('sel'));
      $('sfault').classList.remove('sel'); updateLive();
    };
    panel.querySelectorAll('[data-s="live"] .cvt-cell').forEach(b => b.onclick = e => {
      flash(e.currentTarget);
      M.recordStroke(match, e.currentTarget.dataset.wing, e.currentTarget.dataset.shot);
      updateLive();
    });
    $('undo').onclick = e => {
      if (!match.current.strokes.length) return;
      flash(e.currentTarget); M.undoStroke(match); updateLive();
    };
    $('undopoint').onclick = () => {
      if (!match || !match.points.length) { alert('No points to undo yet'); return; }
      const last = match.points[match.points.length - 1];
      const c = { consistency: 'consistency', aggressive: 'aggressive', serve: 'serve play', opp_double_fault: 'double fault' };
      if (!confirm('Undo point #' + last.n + ' — ' + names()[last.winner] + ' · ' + (c[last.win_cause] || last.win_cause) + '?')) return;
      M.undoLastPoint(match); backToLive();
    };
    $('end').onclick = () => { buildEndGrid(); show('point'); };
    $('skippt').onclick = () => { match.current = { serve: null, serveFaults: 0, strokes: [] }; backToLive(); };
    $('backlive').onclick = () => { updateLive(); show('live'); };
    $('backpoint').onclick = () => { pending = null; buildEndGrid(); show('point'); };
    $('viewstats').onclick = () => { if (!match) return; renderBreakdown($('breakdown'), match); show('stats'); };
    $('viewlog').onclick = () => { if (!match) return; renderLog(); show('log'); };
    $('backlog').onclick = () => { updateLive(); show('live'); };

    // ---- v6.5 edit a saved point ----
    let edIdx = null, ed = null, edLs = {}, edFs = {}, edPick = null, edPickW = null;
    const oth = x => x === 'A' ? 'B' : 'A';
    function openEdit(i) {
      const p = match.points[i];
      edIdx = i;
      ed = JSON.parse(JSON.stringify(p));
      ed.strokes = (p.strokes || []).map(M.normStroke || (x => x));
      ed._kind = (p.serve === 'double_fault' || p.end_detail === 'double_fault') ? 'df' : (p.win_cause === 'serve' ? 'ace' : null);
      ed._who = ed._kind ? null : (p.end_detail ? M.lastHitter(p) : null);
      ed._how = ed._kind ? null : ({ winner: 'winner', forced_error: 'forced', unforced_error: 'unforced' }[p.end_detail] || null);
      edLs = { wing: p.wing, shot: p.shot_type, zone: p.zone, lane: p.zone_lane, land: p.end_land, depth: p.land_depth, miss: p.end_miss };
      const f = p.forcing || {};
      edFs = { wing: f.wing, shot: f.shot_type, zone: f.zone, lane: f.lane, land: f.land, depth: f.depth };
      edPick = null; edPickW = null;
      codeHook = paintEdit;
      $('ederr').textContent = '';
      renderEdit(); show('edit');
    }
    function edRecord() {
      const r = JSON.parse(JSON.stringify(ed));
      const L = edLs, F = edFs;
      r.strokes = ed.strokes.slice(); r.shots_in_rally = r.strokes.length || null;
      const clear = () => Object.assign(r, { wing: null, shot_type: null, zone: null, zone_lane: null, end_land: null, land_depth: null, end_miss: null, forcing: null });
      if (ed._kind === 'df') {
        Object.assign(r, { serve: 'double_fault', serve_placement: null, winner: oth(r.server), win_cause: 'opp_double_fault', end_detail: 'double_fault' });
        clear(); r.strokes = []; r.shots_in_rally = null;
      } else if (ed._kind === 'ace') {
        Object.assign(r, { winner: r.server, win_cause: 'serve', end_detail: 'winner' });
        if (r.serve !== 'first_in' && r.serve !== 'second_in') r.serve = 'first_in';
        clear(); r.strokes = []; r.shots_in_rally = null;
      } else if (ed._who && ed._how) {
        const d = M.derivePointEnd(match, ed._who, ed._how);
        Object.assign(r, { winner: d.winner, win_cause: d.winCause, end_detail: d.endDetail,
          wing: L.wing || null, shot_type: L.shot || null, zone: L.zone || null, zone_lane: L.lane || null,
          end_land: ed._how === 'winner' ? (L.land || null) : null, land_depth: ed._how === 'winner' ? (L.depth || null) : null,
          end_miss: ed._how === 'winner' ? null : (L.miss || null),
          forcing: ed._how === 'forced' && (F.wing || F.shot || F.zone || F.land)
            ? { wing: F.wing || null, shot_type: F.shot || null, zone: F.zone || null, lane: F.lane || null, land: F.land || null, depth: F.depth || null } : null });
        if (r.serve !== 'first_in' && r.serve !== 'second_in') r.serve = 'first_in';
      }
      r.loss_cause = M.LOSS_CAUSE_MAP[r.win_cause] || r.loss_cause;
      delete r._kind; delete r._who; delete r._how;
      return r;
    }
    function paintEdit() {
      if (ed) $('code3').innerHTML = codeHTML(M.pointCode(edRecord(), match)) || '—';
    }
    function renderEdit() {
      const P = names(), i = edIdx;
      const sc = M.getScore({ points: match.points.slice(0, i), firstServer: match.firstServer }).gameScore;
      const side = M.pointSides(match)[i] === 'ad' ? 'Ad' : 'Deuce';
      $('edhead').textContent = `Edit point ${ed.n} · ${P[ed.server]} serving · ${sc} · ${side}`;
      const body = $('edbody'); body.innerHTML = '';
      const opts = (items, cur, fn) => {
        const g = el('div', 'cvt-eopts');
        items.forEach(([k, label, err]) => {
          const b = el('button', (err ? 'e' : '') + (cur === k ? ' sel' : ''), label);
          b.onclick = () => { fn(k); renderEdit(); };
          g.appendChild(b);
        });
        body.appendChild(g);
      };
      // serve
      body.appendChild(el('p', 'cvt-sub', 'Serve · ' + escH(P[ed.server])));
      const sv = ed._kind === 'df' ? 'double_fault' : ed.serve;
      opts([['first_in', '1st in'], ['second_in', '2nd in'], ['double_fault', 'Double fault', 1]], sv, k => {
        if (k === 'double_fault') { ed._kind = ed._kind === 'df' ? null : 'df'; if (!ed._kind) ed.serve = 'first_in'; }
        else { ed.serve = k; if (ed._kind === 'df') ed._kind = null; }
      });
      if (ed._kind !== 'df') {
        opts([['t', 'T'], ['body', 'Body'], ['angle', 'Wide']], ed.serve_placement, k => { ed.serve_placement = ed.serve_placement === k ? null : k; });
        opts([['ace', '⚡ Ace (no return)']], ed._kind, () => { ed._kind = ed._kind === 'ace' ? null : 'ace'; });
      }
      const live = !ed._kind;
      // rally shots (your player, A)
      if (live) {
        body.appendChild(el('p', 'cvt-sub', escH(P.A) + "'s rally shots <span class=\"cvt-opt\">tap ✕ to remove · ＋ to add one in that place</span>"));
        const ch = el('div', 'cvt-echips');
        const plus = k => {
          const b = el('button', 'cvt-eplus' + (edPick === k ? ' sel' : ''), '＋');
          b.onclick = () => { edPick = edPick === k ? null : k; renderEdit(); };
          ch.appendChild(b);
        };
        ed.strokes.forEach((st, k) => {
          plus(k);
          const c = el('span', 'cvt-ech', `<i>${k + 1}</i>${escH((st.wing === 'fh' ? 'f' : 'b') + (st.shot ? (M.SHOT_LABELS[st.shot] || st.shot) : (st.wing === 'fh' ? 'FH' : 'BH')))}`);
          const x = el('button', '', '✕'); x.title = 'remove';
          x.onclick = () => { ed.strokes.splice(k, 1); edPick = null; renderEdit(); };
          c.appendChild(x); ch.appendChild(c);
        });
        plus(ed.strokes.length);
        body.appendChild(ch);
        if (ed._who === 'A' && edLs.wing && ed.strokes.length)
          body.appendChild(el('p', 'cvt-label', 'The last one is ' + escH(P.A) + "'s final shot — it is set below (last shot), so the code shows it once"));
        if (edPick != null) {
          const pk = el('div', 'cvt-epick');
          pk.appendChild(el('p', 'cvt-label', 'Add a shot here (position ' + (edPick + 1) + ')'));
          const wg = el('div', 'cvt-eopts'); wg.style.gridTemplateColumns = '1fr 1fr';
          [['fh', 'FH · forehand'], ['bh', 'BH · backhand']].forEach(([w, l]) => {
            const b = el('button', edPickW === w ? 'sel' : '', l); b.onclick = () => { edPickW = w; renderEdit(); }; wg.appendChild(b);
          });
          pk.appendChild(wg);
          if (edPickW) {
            const sg = el('div', 'cvt-eopts'); sg.style.gridTemplateColumns = 'repeat(5,1fr)';
            (M.WING_SHOTS ? M.WING_SHOTS[edPickW] : M.SHOT_TYPES).forEach(sh => {
              const b = el('button', '', M.SHOT_LABELS[sh] || sh); b.style.fontSize = '11.5px';
              b.onclick = () => { ed.strokes.splice(edPick, 0, { wing: edPickW, shot: sh }); edPick = null; renderEdit(); };
              sg.appendChild(b);
            });
            pk.appendChild(sg);
          }
          body.appendChild(pk);
        }
        // how it ended
        body.appendChild(el('p', 'cvt-sub', 'How it ended'));
        ['A', 'B'].forEach(w => opts([[w + 'winner', P[w] + ' winner'], [w + 'forced', P[w] + ' forced', 1], [w + 'unforced', P[w] + ' unforced', 1]],
          ed._who ? ed._who + ed._how : null, k => { ed._who = k[0]; ed._how = k.slice(1); }));
      }
      // last shot (+ forcing shot) with the same court map as card 2
      const two = $('edtwo'), fF = $('edF'), fL = $('edL');
      if (live && ed._who && ed._how) {
        two.style.display = '';
        const forced = ed._how === 'forced', isErr = ed._how !== 'winner';
        two.classList.toggle('dual', forced);
        fF.style.display = forced ? '' : 'none';
        if (forced) buildCol(fF, edFs, { title: '1 · ' + P[oth(ed._who)] + "'s forcing shot", required: false, land: true });
        buildCol(fL, edLs, { title: (forced ? '2 · ' : '') + P[ed._who] + "'s last shot" + (isErr ? ' (error)' : ' (winner)'),
          required: false, miss: isErr, land: !isErr });
      } else { two.style.display = 'none'; fF.innerHTML = ''; fL.innerHTML = ''; }
      paintEdit();
    }
    function closeEdit() { ed = null; edIdx = null; codeHook = () => paintCode(); renderLog(); show('log'); }
    $('edclose').onclick = closeEdit;
    $('edcancel').onclick = closeEdit;
    $('edsave').onclick = () => {
      if (!ed) return;
      if (!ed._kind && !(ed._who && ed._how)) { $('ederr').textContent = 'Pick how the point ended'; return; }
      const before = match.points[edIdx], r = edRecord();
      match.points[edIdx] = r;
      if (r.winner !== before.winner) M.reflowPoints(match, edIdx + 1);   // later serves may change
      M.saveMatch(match);
      closeEdit();
    };

    // ---- v6.2 match log ----
    let logFilter = 'all';
    const tagHow = p => p.end_detail === 'double_fault' || p.serve === 'double_fault' ? 'double_fault'
      : p.win_cause === 'serve' ? 'ace'
      : ({ winner: 'winner', forced_error: 'forced', unforced_error: 'unforced' }[p.end_detail] || null);
    const aiMatch = p => {
      if (!p.ai_end || !p.ai_end.how) return null;
      const grp = h => (h === 'forced' || h === 'unforced') ? 'error' : h;   // the AI can't tell forced from unforced
      const howOk = grp(p.ai_end.how) === grp(tagHow(p));
      const whoOk = !p.ai_end.who || p.ai_end.who === M.lastHitter(p);
      return howOk && whoOk;
    };
    let logQuery = '', playingN = null;
    const fmtDur = t => t >= 60 ? Math.floor(t / 60) + ' min ' + Math.round(t % 60) + ' s' : Math.round(t) + ' s';
    function renderLog() {
      const box = $('log'); box.innerHTML = '';
      const P = names(), pts = match.points;
      $('loghead').textContent = 'Match log · ' + pts.length + ' points · ' + P.A + ' vs ' + P.B;
      if (!pts.length) { box.appendChild(el('p', 'cvt-label', 'No points yet — tag a point and it shows here.')); return; }
      const isWin = p => p.end_detail === 'winner';
      const isErr = p => ['forced_error', 'unforced_error', 'double_fault'].includes(p.end_detail) || p.serve === 'double_fault';
      const FIL = [['all', 'All', () => true], ['sa', P.A + ' serving', p => p.server === 'A'], ['sb', P.B + ' serving', p => p.server === 'B'],
        ['win', 'Winners #', isWin], ['err', 'Errors ? !', isErr], ['long', '9+ shots', p => p.ai_shots != null && p.ai_shots >= 9]];
      // v6.3 search the code
      const sIn = el('input', 'cvt-input');
      sIn.placeholder = 'Search · e.g. fCross, Ad 2nd, ' + P.B + ' 1st·Wide → ?';
      sIn.value = logQuery; sIn.style.cssText = 'margin:0 0 10px;border-color:#4aa3ff;font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700';
      sIn.oninput = () => { logQuery = sIn.value; renderList(); };
      box.appendChild(sIn);
      const chips = el('div', 'cvt-chips');
      FIL.forEach(([k, l, fn]) => {
        const b = el('button', k === logFilter ? 'sel' : '', l + ' · ' + pts.filter(fn).length);
        b.onclick = () => { logFilter = k; renderLog(); };
        chips.appendChild(b);
      });
      box.appendChild(chips);
      const pa = el('button', 'cvt-save'); pa.style.cssText = 'display:flex;width:100%;margin:0 0 10px;justify-content:space-between;align-items:center';
      if (opts.playClips) box.appendChild(pa);
      const stat = el('div'); box.appendChild(stat);                 // v6.5 pattern stats
      const list = el('div'); box.appendChild(list);
      const foot = el('div'); box.appendChild(foot);
      const sides = M.pointSides(match).map(x => x === 'ad' ? 'Ad' : 'Deuce');      // v6.5
      const codeTxt = (p, i) => (M.pointCodeText(p, match) + ' ' + sides[i] + ' ' + P[p.server] + ' serving').toLowerCase();
      // v6.5 tokens for "→" searches: the serve carries the server's name + side, rally taps carry A's name
      const toksOf = (p, i) => M.pointCode(p, match).map((x, k) => {
        let t = x.t;
        if (x.kind === 'serve' || x.kind === 'fault' || (k === 0 && x.t.startsWith('Ace'))) t = P[p.server] + ' ' + t + ' ' + sides[i];
        else if (x.kind === 'rally') t = P.A + ' ' + t;
        else if (x.kind === 'force') t = P[p.winner] + ' ' + t;
        return { t: t.toLowerCase(), raw: x.t, who: x.who, kind: x.kind };
      });
      // "then" = a → with a space before it (or ->). A → stuck to a letter (→A) is a landing, as in the code.
      const SEP = /\s+→\s*|\s*->\s*/;
      let parts = null, wildNext = false;
      const readQuery = () => {          // re-read on every keystroke
        const q = logQuery.trim(), sp = q.split(SEP);
        parts = sp.length > 1 ? sp.map(x => x.trim().toLowerCase().split(/\s+/).filter(t => t && t !== '?')) : null;
        wildNext = !!parts && !parts[parts.length - 1].length;
      };
      function seqMatch(p, i) {           // → { next } when the pattern is found in this point
        const T = toksOf(p, i), pre = wildNext ? parts.slice(0, -1) : parts;
        for (let s0 = 0; s0 + pre.length <= T.length; s0++) {
          if (pre.every((terms, j) => terms.every(t => T[s0 + j].t.includes(t))))
            return { next: wildNext ? (T[s0 + pre.length] || null) : null };
        }
        return null;
      }
      const hits = new Map();
      function shown() {
        readQuery();
        const fn = (FIL.find(x => x[0] === logFilter) || FIL[0])[2];
        const terms = logQuery.toLowerCase().split(/\s+/).filter(Boolean);
        hits.clear();
        return pts.map((p, i) => ({ p, i })).filter(({ p, i }) => {
          if (!fn(p)) return false;
          if (parts) { const h = seqMatch(p, i); if (h) hits.set(i, h); return !!h; }
          return terms.every(t => codeTxt(p, i).includes(t));
        });
      }
      const pctS = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
      function renderStats(rows) {         // v6.5 pattern stats for whatever the search found
        stat.innerHTML = '';
        if (!logQuery.trim() || !rows.length) return;
        const N = rows.length, wA = rows.filter(r => r.p.winner === 'A').length;
        const box = el('div', 'cvt-pstat');
        box.innerHTML = `<div><b>${N}</b><span>points found</span></div><div><b style="color:#d9f64b">${pctS(wA, N)}</b><span>won by ${escH(P.A)}</span></div>` +
          `<div><b style="color:#4aa3ff">${pctS(N - wA, N)}</b><span>won by ${escH(P.B)}</span></div>`;
        stat.appendChild(box);
        const bar = (k, n, of, txt, color) => {
          const d = el('div', 'cvt-pbar');
          d.innerHTML = `<span class="k">${escH(k)}</span><span class="tr"><i style="width:${Math.round(100 * n / Math.max(1, of))}%;background:${color}"></i></span><span class="v">${txt}</span>`;
          stat.appendChild(d);
        };
        let groups = [];
        if (wildNext) {
          const G = new Map();
          rows.forEach(r => {
            const nx = (hits.get(r.i) || {}).next, k = nx ? nx.raw : '(point over)';
            const g = G.get(k) || { k, n: 0, w: 0, err: nx && (nx.kind === 'err' || nx.kind === 'fault') };
            g.n += 1; g.w += r.p.winner === 'A'; G.set(k, g);
          });
          groups = [...G.values()].sort((a, b) => b.n - a.n);
          stat.appendChild(el('p', 'cvt-sub', 'What came next · and how often ' + escH(P.A) + ' won'));
          groups.slice(0, 6).forEach(g => bar(g.k, g.n, N, `${g.n} · ${escH(P.A)} won ${g.w}`,
            g.err ? '#D2693C' : (g.w / g.n >= 0.5 ? '#d9f64b' : '#D2693C')));
        }
        const sd = ['Deuce', 'Ad'].map(sn => ({ sn, r: rows.filter(r => sides[r.i] === sn) }));
        stat.appendChild(el('p', 'cvt-sub', 'Deuce or Ad side'));
        sd.forEach(({ sn, r }) => bar(sn + ' · ' + r.length, r.length, N,
          r.length ? `${escH(P.A)} won ${pctS(r.filter(x => x.p.winner === 'A').length, r.length)}` : '–', '#4aa3ff'));
        let note;
        if (N < 8) note = `⚠ few points (${N}) — not enough for a pattern yet. Keep tagging, or widen the search.`;
        else {
          note = `<b>${escH(logQuery.trim())}</b>: ${N} points, ${escH(P.A)} wins ${pctS(wA, N)}.`;
          const ok = groups.filter(g => g.n >= 2).map(g => Object.assign(g, { r: g.w / g.n })).sort((a, b) => b.r - a.r);
          if (ok.length >= 2 && ok[0].r - ok[ok.length - 1].r >= 0.25) {
            const b = ok[0], w = ok[ok.length - 1];
            note += ` Next shot <b style="color:#d9f64b">${escH(b.k)}</b> → ${escH(P.A)} wins ${b.w} of ${b.n}; ` +
              `<b style="color:#ffb08a">${escH(w.k)}</b> → only ${w.w} of ${w.n}.`;
          }
        }
        const nb = el('div', 'cvt-cnote'); nb.innerHTML = `<div class="l">COACH NOTE · written by Studio from the numbers</div>${note}`;
        stat.appendChild(nb);
      }
      function clipItems(rows) {
        return rows.map(({ p, i }) => {
          const w = M.clipWindow(match, i);
          return w ? { n: p.n, i, start: w.start, end: w.end, code: M.pointCodeText(p, match),
            head: P[p.server] + ' serving · ' + M.getScore({ points: pts.slice(0, i), firstServer: match.firstServer }).gameScore } : null;
        }).filter(Boolean);
      }
      const label = () => {
        const f = (FIL.find(x => x[0] === logFilter) || FIL[0])[1];
        return [logFilter === 'all' ? '' : f, logQuery.trim()].filter(Boolean).join(' · ') || 'All points';
      };
      function renderList() {
        list.innerHTML = '';
        const rows = shown(), items = clipItems(rows);
        const total = items.reduce((a, c) => a + (c.end - c.start), 0);
        pa.innerHTML = `<span>▶ Play all · ${items.length} clip${items.length === 1 ? '' : 's'}</span><small style="font-weight:600">${items.length ? '≈ ' + fmtDur(total) : 'no video times'}</small>`;
        pa.disabled = !items.length; pa.style.opacity = items.length ? '1' : '.5';
        pa.onclick = () => { if (items.length) opts.playClips(items, label()); };
        if (!rows.length) list.appendChild(el('p', 'cvt-label', 'No points match.'));
        renderStats(rows);
        rows.forEach(({ p, i }) => {
          const sc = M.getScore({ points: pts.slice(0, i), firstServer: match.firstServer }).gameScore;
          const ok = aiMatch(p), w = M.clipWindow(match, i);
          const r = el('div', 'cvt-lrow ' + (p.server === 'B' ? 'B' : 'A') + (playingN === p.n ? ' now' : ''));
          r.dataset.n = p.n;
          r.innerHTML = `<div class="no">${p.n}</div><div class="m">
            <div class="h"><span><b>${escH(P[p.server])} serving</b> · ${sc}<span class="cvt-side">${sides[i]}</span></span><span>won ${escH(P[p.winner])}${
              ok == null ? '' : `<span class="cvt-ai ${ok ? 'ok' : 'no'}">${ok ? '✓ AI' : '✗ AI'}</span>`}</span></div>
            <div class="cvt-code"><div class="t">${codeHTML(M.pointCode(p, match))}</div></div></div>`;
          const c = el('div', ''); c.style.cssText = 'text-align:center;display:flex;flex-direction:column;align-items:center';
          const pen = el('button', 'cvt-pen', '✏️'); pen.title = 'edit this point';
          pen.onclick = () => openEdit(i);
          c.appendChild(pen);
          r.appendChild(c);
          if (opts.playClips && w) {
            const b = el('button', 'cvt-play', '▶'); b.title = 'play this point';
            b.onclick = () => opts.playClips(clipItems([{ p, i }]), 'Point ' + p.n);
            c.appendChild(b);
            c.appendChild(el('div', '', `<span style="font-size:10px;color:#8fa9c4">${fmtDur(w.end - w.start)}</span>`));
          }
          list.appendChild(r);
        });
      }
      renderList();
      const lines = pts.map((p, i) => '#' + p.n + '  ' + P[p.server] + ' serving ' +
        M.getScore({ points: pts.slice(0, i), firstServer: match.firstServer }).gameScore + '  |  ' + M.pointCodeText(p, match) + '  |  won ' + P[p.winner]);
      const tagged = pts.filter(p => aiMatch(p) != null), agree = tagged.filter(aiMatch).length;
      if (tagged.length) foot.appendChild(el('p', 'cvt-label',
        `🤖 AI agreed with your tag on ${agree} of ${tagged.length} points (${Math.round(100 * agree / tagged.length)}%)`));
      if (opts.playClips) foot.appendChild(el('p', 'cvt-label',
        'Each clip = serve → end of point, plus 2 s either side · start from the TactIQ AI point times when loaded'));
      const bar = el('div', 'cvt-exp');
      const cp = el('button', 'cvt-btn', '📋 Copy log as text');
      cp.onclick = async () => {
        const txt = ['TactIQ Studio · ' + P.A + ' vs ' + P.B + ' · ' + new Date(match.createdAt).toLocaleDateString(),
          'code: serve 1st/2nd·T/Body/Wide · f/b = FH/BH · # winner · ? unforced · ! forced · @ hit from · → landed', '', ...lines].join('\n');
        try { await navigator.clipboard.writeText(txt); cp.textContent = '✓ Copied'; }
        catch (e) { download(txt, safeName(match) + '_log.txt', 'text/plain'); }
        setTimeout(() => { cp.textContent = '📋 Copy log as text'; }, 1500);
      };
      bar.appendChild(cp);
      foot.appendChild(bar);
    }
    $('next').onclick = () => show('live');

    // ---- floating shell ----
    let fab = null;
    if (floating) {
      fab = el('button', 'cvt-fab', '🎾 Tag match');
      document.body.appendChild(fab);
      document.body.appendChild(panel);
      fab.onclick = () => {
        panel.classList.toggle('open');
        if (!panel.classList.contains('open')) return;
        if (!match) { buildSetup(); show('setup'); } else { refreshAll(); show('live'); }
      };
      $('close').onclick = () => panel.classList.remove('open');
    } else {
      opts.mount.appendChild(panel);
    }

    // ---- load newest match of this source ----
    const mine = M.listMatches().filter(m => (m.source || 'live') === source);
    if (mine.length) match = M.loadMatch(mine[0].id);
    if (match && source === 'live') window.cvMatch = match;
    if (match) savedCount = match.points.length;
    if (match) { refreshAll(); show('live'); } else { buildSetup(); show('setup'); }

    return {
      el: panel,
      setMatch(m) { match = m; savedCount = m ? m.points.length : 0; refreshAll(); show('live'); },
      setHint(h) { aiHint = h || null; if (match) { updateLive(); } },
      showLog() { if (match) { renderLog(); show('log'); } },
      refreshLog() {                                    // v6.3.3: redraw the log if it is open
        const sec = panel.querySelector('[data-s="log"]');
        if (match && sec && sec.classList.contains('show')) renderLog();
      },
      setPlaying(n) {                                   // v6.3: highlight the clip that is playing
        playingN = n;
        panel.querySelectorAll('.cvt-lrow').forEach(r => r.classList.toggle('now', String(r.dataset.n) === String(n)));
        const r = panel.querySelector('.cvt-lrow.now'); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' });
      },
      startSetup() { $('title').textContent = 'Match setup'; buildSetup(); show('setup'); },
      refresh: refreshAll,
      getMatch: () => match,
    };
  }

  // ================= MATCHES tab: picker + breakdown ====================
  let pickedId = null;
  function renderMatchesTab(container) {
    if (!container) return;
    const list = M.listMatches();
    container.innerHTML = '';
    if (!list.length) {
      container.appendChild(el('p', 'cvt-label', 'No matches yet — tag one with the 🎾 button or in Video review.'));
      const t = el('div', 'cvt-exp');
      const imp0 = el('button', 'cvt-btn', '📥 Import match (JSON)');
      const f0 = el('input'); f0.type = 'file'; f0.accept = '.json,application/json'; f0.style.display = 'none';
      imp0.onclick = () => f0.click();
      f0.onchange = e => {
        if (!e.target.files.length) return;
        importJSON(e.target.files[0], (err, m) => {
          if (err) { alert('Import failed: ' + err.message); return; }
          pickedId = m.id; renderMatchesTab(container);
        });
      };
      t.appendChild(imp0); t.appendChild(f0);
      container.appendChild(t);
      return;
    }
    if (!pickedId || !list.some(m => m.id === pickedId)) pickedId = list[0].id;

    const tools = el('div', 'cvt-exp');
    const imp = el('button', 'cvt-btn', '📥 Import match (JSON)');
    const fileIn = el('input'); fileIn.type = 'file'; fileIn.accept = '.json,application/json'; fileIn.style.display = 'none';
    imp.onclick = () => fileIn.click();
    fileIn.onchange = e => {
      if (!e.target.files.length) return;
      importJSON(e.target.files[0], (err, m) => {
        if (err) { alert('Import failed: ' + err.message); return; }
        pickedId = m.id; renderMatchesTab(container);
        alert('Imported: ' + m.players.A + ' vs ' + m.players.B + ' · ' + m.points.length + ' points');
      });
    };
    tools.appendChild(imp); tools.appendChild(fileIn);
    const del = el('button', 'cvt-btn', '🗑 Delete selected');
    del.style.color = '#D2693C';
    del.onclick = () => {
      const m = list.find(x => x.id === pickedId); if (!m) return;
      if (!confirm('Delete ' + m.players.A + ' vs ' + m.players.B + ' (' + m.points + ' points)? This cannot be undone.')) return;
      M.deleteMatch(pickedId); pickedId = null; renderMatchesTab(container);
    };
    tools.appendChild(del);
    container.appendChild(tools);

    const box = el('div', 'cvt-mlist');
    list.forEach(m => {
      const b = el('button', 'cvt-mitem' + (m.id === pickedId ? ' sel' : ''),
        `<span class="cvt-mtag ${m.source}">${m.source === 'video' ? 'VIDEO' : 'LIVE'}</span>
         <span style="flex:1;min-width:0">
           <span style="font-size:13px;font-weight:600">${m.players.A} vs ${m.players.B}</span><br>
           <small style="font-size:11px;color:#8fa9c4">${new Date(m.createdAt).toLocaleString()} · ${m.points} points${m.videoName ? ' · ' + m.videoName : ''}</small>
         </span>
         <span style="font-size:11px;color:#8fa9c4">view →</span>`);
      b.onclick = () => { pickedId = m.id; renderMatchesTab(container); };
      box.appendChild(b);
    });
    container.appendChild(box);

    const detail = el('div');
    container.appendChild(detail);
    const full = M.loadMatch(pickedId);
    if (full) renderBreakdown(detail, full);
  }

  // ================= boot ==============================================
  // ---------- v6: Match analytics page (real data from tagged matches) ----------
  let anId = null, anWho = 'A';
  function renderAnalytics(container) {
    if (!container) return;
    const list = M.listMatches();
    container.innerHTML = '';
    if (!list.length) {
      container.appendChild(el('p', 'cvt-label', 'No tagged matches yet — tag one in Video review, then come back here.'));
      return;
    }
    if (!anId || !list.some(m => m.id === anId)) anId = list[0].id;
    const match = M.loadMatch(anId);
    if (!match) return;
    const P = match.players, pts = match.points;
    const box = el('div', '');
    box.style.cssText = 'background:#12293f;border-radius:16px;padding:16px;color:#f0f7ec';
    container.appendChild(box);

    // match picker + player toggle
    const top = el('div', ''); top.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px';
    const sel = el('select', 'cvt-input'); sel.style.cssText = 'width:auto;margin:0;padding:8px 10px;font-size:13px';
    list.forEach(m => {
      const o = el('option', '', `${m.players.A} vs ${m.players.B} · ${new Date(m.createdAt).toLocaleDateString()} · ${m.points} pts`);
      o.value = m.id; if (m.id === anId) o.selected = true; sel.appendChild(o);
    });
    sel.onchange = () => { anId = sel.value; renderAnalytics(container); };
    top.appendChild(sel);
    const tog = el('div', 'cvt-opts'); tog.style.marginLeft = 'auto';
    ['A', 'B'].forEach(w => {
      const b = el('button', anWho === w ? 'sel' : '', P[w]); b.style.padding = '8px 14px';
      b.onclick = () => { anWho = w; renderAnalytics(container); };
      tog.appendChild(b);
    });
    top.appendChild(tog);
    box.appendChild(top);

    const W = anWho, O = W === 'A' ? 'B' : 'A';
    const sec = t => box.appendChild(el('p', 'cvt-q', t));
    const note = t => { const n = el('p', 'cvt-label', t); n.style.margin = '4px 0 0'; box.appendChild(n); };

    // KPI cards
    const rl = pts.map(p => p.ai_shots).filter(x => x != null);
    const srvPts = pts.filter(p => p.server === W && p.serve);
    const firstIn = srvPts.filter(p => p.serve === 'first_in').length;
    const won = pts.filter(p => p.winner === W).length;
    const cards = el('div', 'cvt-cards'); cards.style.gridTemplateColumns = 'repeat(4,1fr)';
    [[pts.length, 'Points played'], [won + ' / ' + pts.length, 'Points won · ' + P[W]],
     [rl.length ? (rl.reduce((a, b) => a + b, 0) / rl.length).toFixed(1) : '–', 'Avg rally (shots)'],
     [srvPts.length ? Math.round(100 * firstIn / srvPts.length) + '%' : '–', '1st serve in · ' + P[W]]]
      .forEach(([v, l]) => cards.appendChild(el('div', 'cvt-card', `<b>${v}</b><span>${l}</span>`)));
    box.appendChild(cards);

    const bar = (label, segs, right, scale) => {   // scale: shared total so rows compare
      const tot = Math.max(1, scale || segs.reduce((a, s) => a + s[0], 0));
      const r = el('div', ''); r.style.cssText = 'display:flex;align-items:center;gap:8px;margin:6px 0;font-size:12px';
      r.innerHTML = `<span style="width:92px;color:#cfdbe8">${label}</span>
        <span style="flex:1;display:flex;height:14px;border-radius:4px;overflow:hidden;background:#1a3550">${
          segs.map(([n, c]) => n ? `<span style="width:${100 * n / tot}%;background:${c}"></span>` : '').join('')}</span>
        <span style="min-width:64px;text-align:right;color:#9fb3c8">${right}</span>`;
      box.appendChild(r);
    };
    const LIME = '#d9f64b', AMB = '#f2c14e', ORG = '#D2693C';

    // points won by rally length
    sec('Points won by rally length · ' + P[W]);
    if (rl.length) {
      [['1–4 shots', 1, 4], ['5–8 shots', 5, 8], ['9+ shots', 9, 999]].forEach(([l, a, b]) => {
        const inB = pts.filter(p => p.ai_shots != null && p.ai_shots >= a && p.ai_shots <= b);
        const w = inB.filter(p => p.winner === W).length;
        bar(l, [[w, LIME], [inB.length - w, '#3d5f80']], inB.length ? `${w} / ${inB.length}` : '–');
      });
      note(`rally length from TactIQ AI points · ${rl.length} of ${pts.length} points have it`);
    } else note('Needs rally length from 🤖 TactIQ points — load the AI file in Video review before tagging.');

    // how points ended by hit-from zone (player's own last shots)
    sec('How ' + P[W] + "'s last shots ended · by hit-from zone");
    const mine = pts.filter(p => M.lastHitter(p) === W && p.zone);
    if (mine.length) {
      M.ZONES.forEach(z => {
        const inZ = mine.filter(p => p.zone === z);
        const w = inZ.filter(p => p.end_detail === 'winner').length;
        const f = inZ.filter(p => p.end_detail === 'forced_error').length;
        const u = inZ.filter(p => p.end_detail === 'unforced_error').length;
        bar(ZONE_SHORT[z], [[w, LIME], [f, AMB], [u, ORG]], inZ.length ? `${w}W · ${f}F · ${u}U` : '–', mine.length);
      });
      note('W winner · F forced error · U unforced error');
    } else note('No hit-from zones tagged yet for ' + P[W] + '.');

    // where winning shots landed (winners + forcing shots)
    sec('Where ' + P[W] + "'s point-winning shots landed · A–D");
    const land = { A: 0, B: 0, C: 0, D: 0 };
    pts.forEach(p => {
      if (p.winner !== W) return;
      if (p.end_detail === 'winner' && p.end_land) land[p.end_land]++;
      if (p.end_detail === 'forced_error' && p.forcing && p.forcing.land) land[p.forcing.land]++;
    });
    const lt = land.A + land.B + land.C + land.D, lm = Math.max(1, land.A, land.B, land.C, land.D);
    if (lt) {
      const cells = ['A', 'B', 'C', 'D'].map((k, i) => {
        const op = land[k] ? (0.15 + 0.7 * land[k] / lm) : 0.04, dark = land[k] / lm > 0.5;
        const x = 20 + i * 45;
        return `<rect x="${x}" y="4" width="45" height="66" fill="${LIME}" fill-opacity="${op.toFixed(2)}"/>
          <text x="${x + 22.5}" y="34" text-anchor="middle" font-size="15" font-weight="700" fill="${dark ? '#0b1e33' : LIME}">${k}</text>
          <text x="${x + 22.5}" y="54" text-anchor="middle" font-size="11" fill="${dark ? '#0b1e33' : '#cfdbe8'}">${land[k]}</text>`;
      }).join('');
      const svg = el('div', '');
      svg.innerHTML = `<svg viewBox="0 0 220 96" style="width:100%;max-width:420px;display:block;margin:0 auto" role="img" aria-label="Landing zones A to D">
        <rect x="20" y="4" width="180" height="66" fill="#1a3550"/>${cells}
        <rect x="20" y="4" width="180" height="66" fill="none" stroke="#f0f7ec" stroke-width="1.5"/>
        <line x1="65" y1="4" x2="65" y2="70" stroke="#3d5f80"/><line x1="110" y1="4" x2="110" y2="70" stroke="#3d5f80"/><line x1="155" y1="4" x2="155" y2="70" stroke="#3d5f80"/>
        <line x1="10" y1="80" x2="210" y2="80" stroke="#f0f7ec" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="110" y="93" text-anchor="middle" font-size="9" fill="#8fa9c4">net · left → right from the hitter's view</text></svg>`;
      box.appendChild(svg);
      note(`${lt} shots · winners + shots that forced an error`);
    } else note('No landing zones tagged yet for ' + P[W] + '.');

    // v6.5: serve by side — deuce / ad × wide / body / T, points won when serving there
    {
      const sides = M.pointSides(match);
      const PL = [['angle', 'Wide'], ['body', 'Body'], ['t', 'T']];
      const G = {}; let tot = 0;
      pts.forEach((p, i) => {
        if (p.server !== W || !p.serve_placement || !(p.serve === 'first_in' || p.serve === 'second_in')) return;
        const k = sides[i] + '|' + p.serve_placement;
        G[k] = G[k] || { n: 0, w: 0 }; G[k].n += 1; G[k].w += p.winner === W; tot += 1;
      });
      sec('Serve by side · ' + P[W] + ' · points won when serving there');
      if (tot) {
        const cell = g => {
          if (!g) return '<td style="color:#5d7590">–</td>';
          const r = g.w / g.n, op = (0.12 + 0.5 * r).toFixed(2);
          return `<td><div style="border-radius:6px;padding:5px 0;font-weight:700;background:rgba(217,246,75,${op});color:${r > .6 ? '#0b1e33' : '#f0f7ec'}">${g.n} · ${Math.round(100 * r)}%</div></td>`;
        };
        const sum = sd => { const a = PL.map(([k]) => G[sd + '|' + k]).filter(Boolean); const n = a.reduce((x, g) => x + g.n, 0), w = a.reduce((x, g) => x + g.w, 0); return n ? `${n} · ${Math.round(100 * w / n)}%` : '–'; };
        const t = el('div', '');
        t.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:12.5px;text-align:center"><tr style="color:#8fa9c4;font-size:11px"><th></th>${PL.map(([, l]) => `<th style="padding:5px">${l}</th>`).join('')}<th>total</th></tr>` +
          ['deuce', 'ad'].map(sd => `<tr style="border-top:1px solid #20405f"><td style="text-align:left;font-weight:700;padding:6px 4px">${sd === 'deuce' ? 'Deuce' : 'Ad'}</td>${PL.map(([k]) => cell(G[sd + '|' + k])).join('')}<td>${sum(sd)}</td></tr>`).join('') + '</table>';
        box.appendChild(t);
        const ok = Object.entries(G).filter(([, g]) => g.n >= 3).map(([k, g]) => ({ k, r: g.w / g.n, g })).sort((a, b) => b.r - a.r);
        const nm = k => { const [sd, pl] = k.split('|'); return (PL.find(x => x[0] === pl) || [, pl])[1] + ' on the ' + sd + ' side'; };
        if (tot < 8) note(`⚠ few serves (${tot}) with a direction tagged — not enough for a pattern yet`);
        else if (ok.length >= 2 && ok[0].r - ok[ok.length - 1].r >= 0.25)
          note(`Coach note: best serve ${nm(ok[0].k)} (wins ${Math.round(100 * ok[0].r)}%, ${ok[0].g.n} serves) · weakest ${nm(ok[ok.length - 1].k)} (${Math.round(100 * ok[ok.length - 1].r)}%)`);
        else note('Side = points already played in the game (even → Deuce, odd → Ad) · works in tie-breaks');
      } else note('Tag the serve direction (T / Body / Wide) to fill this table.');
    }

    // v6.2: court maps with lanes — hit from (5 × 4) and landed (3 × 4)
    const hit = {}, lnd = {};
    pts.forEach(p => {
      if (M.lastHitter(p) === W && p.zone && p.zone_lane) { const k = p.zone + '|' + p.zone_lane; hit[k] = (hit[k] || 0) + 1; }
      if (p.winner !== W) return;
      if (p.end_detail === 'winner' && p.end_land && p.land_depth) { const k = p.land_depth + '|' + p.end_land; lnd[k] = (lnd[k] || 0) + 1; }
      const f = p.forcing;
      if (p.end_detail === 'forced_error' && f && f.land && f.depth) { const k = f.depth + '|' + f.land; lnd[k] = (lnd[k] || 0) + 1; }
    });
    const nH = Object.values(hit).reduce((a, b) => a + b, 0), nL = Object.values(lnd).reduce((a, b) => a + b, 0);
    sec('Court map · ' + P[W] + ' · lanes A–D');
    if (nH || nL) {
      const grid = (title, rows, labels, counts, n, top) => {
        const LN = top ? M.LANDS : [...M.LANDS].reverse();   // v6.7: hit-from map seen from behind the hitter: D C B A
        const mx = Math.max(1, ...Object.values(counts));
        const cell = (k, out) => {
          const v = counts[k] || 0, op = v ? 0.15 + 0.75 * v / mx : 0;
          return `<div style="height:30px;border:1px ${out ? 'dashed' : 'solid'} #3d5f80;margin:-1px 0 0 -1px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:${v ? `rgba(217,246,75,${op.toFixed(2)})` : (out ? '#10263d' : '#1a3550')};color:${v / mx > .5 ? '#0b1e33' : '#cfdbe8'}">${v || ''}</div>`;
        };
        return `<div style="flex:1;min-width:220px"><p style="font-size:12px;color:#cfdbe8;margin:0 0 6px;text-align:center">${title} · ${n}</p>
          ${top ? '' : '<div style="border-top:3px solid #f0f7ec;margin:0 0 3px 46px;font-size:8px;text-align:right;color:#f0f7ec">NET</div>'}
          ${rows.map((r, i) => `<div style="display:grid;grid-template-columns:46px repeat(4,1fr)${!top && i === 3 ? ';border-top:2.5px solid #f0f7ec' : ''}">
            <span style="font-size:10px;color:#8fa9c4;display:flex;align-items:center;justify-content:flex-end;padding-right:5px">${labels[r]}</span>
            ${LN.map(l => cell(r + '|' + l, !top && i >= 3)).join('')}</div>`).join('')}
          ${top ? '<div style="border-top:3px solid #f0f7ec;margin:3px 0 0 46px;font-size:8px;text-align:right;color:#f0f7ec">NET</div>' : ''}
          <div style="display:grid;grid-template-columns:46px repeat(4,1fr);text-align:center;font-size:11px;font-weight:800;color:#d9f64b;margin-top:3px"><span></span>${LN.map(l => `<span>${l}</span>`).join('')}</div></div>`;
      };
      const wrap = el('div', ''); wrap.style.cssText = 'display:flex;gap:16px;flex-wrap:wrap';
      wrap.innerHTML = grid('Point-winning shots landed', M.DEPTHS, M.DEPTH_LABELS, lnd, nL, true) +
                       grid('Last shots hit from', M.ZONES, ZONE_SHORT, hit, nH, false);
      box.appendChild(wrap);
      note("A is always on the RIGHT of the player in that half · hit-from letters follow this from Studio v6.7");
    } else note('Tag points with the new court map (card 2) to fill these maps.');

    // where errors went (both players)
    sec('Where the errors went');
    let anyErr = false;
    [W, O].forEach(w => {
      const errs = pts.filter(p => p.end_miss && M.lastHitter(p) === w);
      if (!errs.length) return; anyErr = true;
      ['net', 'long', 'wide'].forEach((m, i) => {
        const e = errs.filter(p => p.end_miss === m);
        const f = e.filter(p => p.end_detail === 'forced_error').length;
        bar((i === 0 ? P[w] + ' · ' : '') + MISS_LABELS[m], [[e.length - f, ORG], [f, AMB]], `${e.length}  (${f}F · ${e.length - f}U)`, errs.length);
      });
    });
    if (!anyErr) note('No error directions tagged yet.');

    const foot = el('p', 'cvt-label', 'Shot speed and the bounce map arrive when TactIQ AI data is linked (Stage D).');
    foot.style.cssText = 'text-align:center;margin:16px 0 0;color:#8fa9c4';
    box.appendChild(foot);
  }

  window.CourtVisionTagger = { create, renderBreakdown, renderMatchesTab, renderAnalytics,
    exportCSV, exportJSON, shareCSV, matchToCSV, importJSON };
  // courtside instance (floating 🎾 button) — always on
  window.cvTagger = create({ source: 'live' });
  // MATCHES tab
  const mt = document.getElementById('cv-breakdown');
  if (mt) renderMatchesTab(mt);
})();
