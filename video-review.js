/* ============================================================
   TactIQ Studio (formerly CourtVision) — video-review.js
   Freeze-frame annotator: load a clip, step frame by frame,
   draw on the paused frame (angle / line / circle / freehand /
   point), add a caption, then share the annotated image
   (native share sheet on mobile → LINE/WhatsApp, download
   fallback on desktop).
   Self-injecting: fills <div id="cv-review"></div>.
   No server, no dependencies.
   v2 (TactIQ): "🤖 TactIQ points" loads the AI point list
   (…_for_TactIQ_Studio.json). Then ◀ ▶ jump the video to each point,
   the tagger shows the AI's suggestion, and after you save a point
   the video jumps to the next one by itself.
   ============================================================ */
(function () {
  const MOUNT_ID = 'cv-review';
  const LIME = '#d9f64b', WHITE = '#f0f7ec', ORANGE = '#D2693C';
  const FPS = 30; // assumed frame rate for stepping

  function init() {
    const mount = document.getElementById(MOUNT_ID);
    if (!mount) return;

    const css = `
    .cvr-wrap{max-width:720px;margin:0 auto;font-family:inherit;color:#f0f7ec}
    .cvr-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
    .cvr-label{font-size:11px;letter-spacing:1.5px;color:#8fa9c4;text-transform:uppercase}
    .cvr-btn{background:#1a3550;border:1px solid #2a4a6b;color:#f0f7ec;border-radius:10px;
      padding:9px 12px;font-size:13px;cursor:pointer;font-family:inherit}
    .cvr-btn:hover{background:#1d3a57}
    .cvr-btn.lime{background:#d9f64b;color:#0b1e33;border-color:#d9f64b;font-weight:600}
    .cvr-btn.sel{background:#d9f64b;color:#0b1e33;border-color:#f0f7ec;border-width:2px}
    .cvr-pill{border-radius:999px;padding:7px 12px;font-size:12px}
    .cvr-main{display:flex;gap:10px;align-items:flex-start}
    .cvr-rail{display:flex;flex-direction:column;gap:6px;flex:none}
    .cvr-tool{width:44px;height:44px;display:flex;align-items:center;justify-content:center;
      background:#1a3550;border:1px solid #2a4a6b;border-radius:10px;cursor:pointer;font-size:17px;color:#f0f7ec}
    .cvr-tool.sel{background:#d9f64b;color:#0b1e33;border-color:#f0f7ec;border-width:2px}
    .cvr-sw{width:44px;height:26px;border-radius:8px;border:1px solid #2a4a6b;cursor:pointer}
    .cvr-sw.sel{border:2px solid #f0f7ec}
    .cvr-stage{position:relative;background:#0b1e33;border-radius:12px;overflow:hidden;
      flex:1;min-width:0;display:flex;align-items:center;justify-content:center;min-height:220px}
    .cvr-stage video,.cvr-stage canvas{display:block;max-width:100%}
    .cvr-stage canvas{position:absolute;inset:0;margin:auto;touch-action:none;cursor:crosshair}
    .cvr-time{position:absolute;bottom:8px;left:10px;background:rgba(15,36,21,.85);border-radius:6px;
      padding:2px 8px;font-size:11px;color:#d9f64b;pointer-events:none}
    .cvr-row{display:flex;align-items:center;gap:6px;margin-top:10px;flex-wrap:wrap}
    .cvr-scrub{flex:1;min-width:120px;accent-color:#d9f64b}
    .cvr-cap{width:100%;box-sizing:border-box;background:#1a3550;border:1px solid #2a4a6b;color:#f0f7ec;
      border-radius:10px;padding:10px 12px;font-size:14px;font-family:inherit;margin-top:10px;resize:vertical}
    .cvr-actions{display:flex;gap:8px;margin-top:12px}
    .cvr-actions .cvr-btn{flex:1;text-align:center}
    .cvr-drop{border:2px dashed #6f93b8;border-radius:14px;padding:44px 20px;text-align:center;background:#163a5c}
    .cvr-hint{font-size:12px;color:#8fa9c4;margin-top:8px;text-align:center}
    .cvr-modes{display:inline-flex;background:#0b1e33;border:1px solid #2a4a6b;border-radius:999px;padding:3px}
    .cvr-mode{border:none;background:transparent;color:#cfdbe8;border-radius:999px;padding:6px 14px;
      font-size:12px;cursor:pointer;font-family:inherit}
    .cvr-mode.sel{background:#d9f64b;color:#0b1e33;font-weight:600}
    .cvr-tagpane{display:none;border-top:1px solid #2a4a6b;padding-top:12px;margin-top:12px}
    .cvr-tagpane.show{display:block}
    /* v4.8: on a computer screen, Tag mode = video on the left, tagging tools on the right */
    @media (min-width:980px){
      body.cvr-wide main:has(#tab-review.active){max-width:1320px}
      body.cvr-wide .cvr-wrap{max-width:none}
      .cvr-cols.tag{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(360px,1fr);gap:20px;align-items:start}
      .cvr-cols.tag .cvr-tagpane{border-top:0;margin-top:0;padding:0 4px 0 0;position:sticky;top:12px;
        max-height:calc(100vh - 120px);overflow-y:auto}
      .cvr-cols.tag .cvr-left{position:sticky;top:12px}
    }
    .cvr-aibar{display:none;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px;background:#12293f;
      border:1px solid #2a4a6b;border-radius:12px;padding:8px 10px}
    .cvr-aibar.show{display:flex}
    .cvr-aiinfo{flex:1;min-width:150px;font-size:12px;color:#cfdbe8;line-height:1.35}
    /* v6.3 clip player */
    .cvr-clip{position:absolute;left:10px;top:10px;right:10px;display:none;justify-content:space-between;gap:8px;pointer-events:none;z-index:5}
    .cvr-clip.show{display:flex}
    .cvr-clipbox{background:rgba(6,21,39,.86);border:1.5px solid #d9f64b;border-radius:10px;padding:7px 11px;font-size:12px;color:#f0f7ec;max-width:72%;pointer-events:auto}
    .cvr-clipbox .k{font-size:10px;letter-spacing:1px;color:#8fa9c4}
    .cvr-clipbox .c{font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;color:#d9f64b;margin-top:3px;font-size:12.5px}
    .cvr-cliptools{display:flex;gap:5px;flex-wrap:wrap;align-items:flex-start;justify-content:flex-end;pointer-events:auto}
    .cvr-cliptools button{background:rgba(6,21,39,.86);border:1px solid #3d5f80;color:#f0f7ec;border-radius:14px;padding:5px 9px;font-size:11.5px;cursor:pointer;font-family:inherit}
    .cvr-cliptools button.on{background:#d9f64b;color:#0b1e33;border-color:#d9f64b;font-weight:700}
    .cvr-marks{position:relative;height:12px;margin:6px 2px 0;background:#1a3550;border-radius:3px;display:none;cursor:pointer}
    .cvr-marks.show{display:block}
    .cvr-marks i{position:absolute;top:1px;height:10px;border-radius:2px;background:rgba(210,105,60,.7)}
    .cvr-marks i.now{background:#D2693C;outline:2px solid #fff}
    .cvr-marks b{position:absolute;top:-2px;width:2px;height:16px;background:#fff}
    .cvr-aiinfo b{color:#d9f64b}
    .cvr-sel{background:#1a3550;border:1px solid #2a4a6b;color:#f0f7ec;border-radius:8px;padding:5px 6px;font-size:12px;font-family:inherit}
    `;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

    mount.innerHTML = `
      <div class="cvr-wrap">
        <div class="cvr-head">
          <span class="cvr-label" id="cvr-name">No clip loaded</span>
          <span style="display:flex;align-items:center;gap:8px">
            <span class="cvr-modes" id="cvr-modes">
              <button class="cvr-mode sel" data-mode="annotate">✏️ Annotate</button>
              <button class="cvr-mode" data-mode="tag">🎯 Tag</button>
            </span>
            <button class="cvr-btn cvr-pill" id="cvr-ai" title="Load the point list from TactIQ">🤖 TactIQ points</button>
            <input type="file" id="cvr-aifile" accept=".json,application/json" hidden>
            <button class="cvr-btn cvr-pill" id="cvr-undo">↩ undo</button>
            <button class="cvr-btn cvr-pill" id="cvr-clear">✕ clear</button>
          </span>
        </div>

        <div id="cvr-empty" class="cvr-drop">
          <p style="font-size:28px;margin:0 0 8px">🎾</p>
          <p style="font-size:16px;font-weight:600;margin:0 0 6px">Drop a video here</p>
          <p style="font-size:13px;color:#b8c8d8;margin:0 0 14px">MP4 · MOV · any phone clip</p>
          <button class="cvr-btn lime" id="cvr-choose">Choose video</button>
          <input type="file" id="cvr-file" accept="video/*" hidden>
        </div>

        <div id="cvr-editor" style="display:none">
         <div class="cvr-cols" id="cvr-cols">
          <div class="cvr-left">
          <div class="cvr-main">
            <div class="cvr-rail" id="cvr-rail"></div>
            <div style="flex:1;min-width:0">
              <div class="cvr-stage" id="cvr-stage">
                <video id="cvr-video" playsinline></video>
                <canvas id="cvr-canvas"></canvas>
                <span class="cvr-time" id="cvr-time">00:00.00</span>
                <div class="cvr-clip" id="cvr-clip"><div class="cvr-clipbox" id="cvr-clipbox"></div><div class="cvr-cliptools" id="cvr-cliptools"></div></div>
              </div>
              <div class="cvr-row">
                <button class="cvr-btn cvr-pill" id="cvr-prev" title="previous frame">◀</button>
                <button class="cvr-btn cvr-pill lime" id="cvr-play">▶</button>
                <button class="cvr-btn cvr-pill" id="cvr-next" title="next frame">▶</button>
                <button class="cvr-btn cvr-pill" id="cvr-speed">1×</button>
                <input type="range" class="cvr-scrub" id="cvr-scrub" min="0" max="1000" value="0">
              </div>
              <div class="cvr-marks" id="cvr-marks" title="clips in the playlist · tap one to play it"></div>
              <div class="cvr-aibar" id="cvr-aibar">
                <button class="cvr-btn cvr-pill" id="cvr-aiprev" title="previous point">◀</button>
                <span class="cvr-aiinfo" id="cvr-aiinfo">—</span>
                <button class="cvr-btn cvr-pill lime" id="cvr-ainext" title="next point">▶</button>
                <label style="font-size:11px;color:#8fa9c4" title="Studio follows the change of ends from the score">At the 1st point, your player (A) is
                  <select class="cvr-sel" id="cvr-aiside"><option value="near">near camera</option><option value="far">far side</option></select>
                </label>
              </div>
            </div>
          </div>
          <div id="cvr-annotate-only">
            <textarea class="cvr-cap" id="cvr-caption" rows="2" placeholder="Coach's note — e.g. contact point too far back, elbow 42° (aim 30°)"></textarea>
            <div class="cvr-actions">
              <button class="cvr-btn" id="cvr-newvid">📹 New clip</button>
              <button class="cvr-btn" id="cvr-save">⬇️ Save image</button>
              <button class="cvr-btn lime" id="cvr-share">📤 Share</button>
            </div>
            <p class="cvr-hint">Pause on the moment, draw, add a note, then share to LINE or WhatsApp.</p>
          </div>
          </div>
          <div class="cvr-tagpane" id="cvr-tagpane"></div>
         </div>
        </div>
      </div>`;

    const $ = id => document.getElementById(id);
    const video = $('cvr-video'), canvas = $('cvr-canvas'), ctx = canvas.getContext('2d');

    // ---- state ----
    const TOOLS = [
      ['angle', '📐', 'angle (auto degrees)'],
      ['line', '📏', 'line'],
      ['circle', '⭕', 'circle'],
      ['free', '✏️', 'freehand'],
      ['point', '✚', 'reference point'],
    ];
    let tool = 'angle', color = LIME;
    let shapes = [];        // committed annotations
    let draft = null;       // in-progress shape
    let anglePts = [];      // angle needs 3 clicks
    let speeds = [1, 0.5, 0.25], speedIdx = 0;

    // ---- tool rail ----
    const rail = $('cvr-rail');
    TOOLS.forEach(([k, icon, title]) => {
      const b = document.createElement('button');
      b.className = 'cvr-tool' + (k === tool ? ' sel' : '');
      b.innerHTML = icon; b.title = title; b.dataset.tool = k;
      b.onclick = () => {
        tool = k; anglePts = []; draft = null;
        rail.querySelectorAll('.cvr-tool').forEach(x => x.classList.toggle('sel', x.dataset.tool === k));
        redraw();
      };
      rail.appendChild(b);
    });
    const sep = document.createElement('div');
    sep.style.cssText = 'border-top:1px solid #2a4a6b;margin:2px 0';
    rail.appendChild(sep);
    [LIME, WHITE, ORANGE].forEach(c => {
      const s = document.createElement('button');
      s.className = 'cvr-sw' + (c === color ? ' sel' : '');
      s.style.background = c; s.dataset.color = c;
      s.setAttribute('aria-label', 'color ' + c);
      s.onclick = () => {
        color = c;
        rail.querySelectorAll('.cvr-sw').forEach(x => x.classList.toggle('sel', x.dataset.color === c));
      };
      rail.appendChild(s);
    });

    // ---- load video ----
    $('cvr-choose').onclick = () => $('cvr-file').click();
    $('cvr-file').onchange = e => { if (e.target.files.length) loadVideo(e.target.files[0]); };
    $('cvr-newvid').onclick = () => $('cvr-file').click();

    const drop = $('cvr-empty');
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => {
      e.preventDefault(); drop.style.background = '#1d3a57';
    }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => {
      e.preventDefault(); drop.style.background = '#163a5c';
    }));
    drop.addEventListener('drop', e => {
      if (e.dataTransfer.files.length) loadVideo(e.dataTransfer.files[0]);
    });

    function loadVideo(file) {
      if (!file.type.startsWith('video/')) { alert('Please choose a video file'); return; }
      video.src = URL.createObjectURL(file);
      $('cvr-name').textContent = file.name;
      shapes = []; anglePts = []; draft = null;
      video.onloadedmetadata = () => {
        $('cvr-empty').style.display = 'none';
        $('cvr-editor').style.display = 'block';
        sizeCanvas();
        video.currentTime = 0;
        if (ai) gotoPoint(aiIdx);          // TactIQ points already loaded → go to the point
      };
    }

    function sizeCanvas() {
      const r = video.getBoundingClientRect();
      canvas.width = r.width || video.videoWidth;
      canvas.height = r.height || video.videoHeight;
      canvas.style.width = canvas.width + 'px';
      canvas.style.height = canvas.height + 'px';
      redraw();
    }
    window.addEventListener('resize', () => { if (video.src) sizeCanvas(); });
    video.addEventListener('loadeddata', sizeCanvas);

    // ---- playback ----
    $('cvr-play').onclick = () => {
      if (video.paused) { video.play(); $('cvr-play').textContent = '❚❚'; }
      else { video.pause(); $('cvr-play').textContent = '▶'; }
    };
    video.addEventListener('pause', () => $('cvr-play').textContent = '▶');
    video.addEventListener('play', () => $('cvr-play').textContent = '❚❚');
    $('cvr-prev').onclick = () => { video.pause(); video.currentTime = Math.max(0, video.currentTime - 1 / FPS); };
    $('cvr-next').onclick = () => { video.pause(); video.currentTime = Math.min(video.duration, video.currentTime + 1 / FPS); };
    $('cvr-speed').onclick = () => {
      speedIdx = (speedIdx + 1) % speeds.length;
      video.playbackRate = speeds[speedIdx];
      $('cvr-speed').textContent = speeds[speedIdx] + '×';
    };
    $('cvr-scrub').oninput = e => {
      if (!video.duration) return;
      video.pause();
      video.currentTime = (e.target.value / 1000) * video.duration;
    };
    video.addEventListener('timeupdate', () => {
      if (!video.duration) return;
      $('cvr-scrub').value = Math.round((video.currentTime / video.duration) * 1000);
      const t = video.currentTime;
      const mm = String(Math.floor(t / 60)).padStart(2, '0');
      const ss = String(Math.floor(t % 60)).padStart(2, '0');
      const cs = String(Math.floor((t % 1) * 100)).padStart(2, '0');
      $('cvr-time').textContent = `${mm}:${ss}.${cs} · frame ${Math.round(t * FPS)}`;
    });

    // ---- drawing ----
    const pos = e => {
      const r = canvas.getBoundingClientRect();
      const p = e.touches ? e.touches[0] : e;
      return { x: p.clientX - r.left, y: p.clientY - r.top };
    };
    let drawing = false;

    const start = e => {
      e.preventDefault();
      video.pause();
      const p = pos(e);
      if (tool === 'point') { shapes.push({ t: 'point', color, x: p.x, y: p.y }); redraw(); return; }
      if (tool === 'angle') {
        anglePts.push(p);
        if (anglePts.length === 3) {
          shapes.push({ t: 'angle', color, pts: anglePts.slice() });
          anglePts = [];
        }
        redraw(); return;
      }
      drawing = true;
      draft = { t: tool, color, x1: p.x, y1: p.y, x2: p.x, y2: p.y, pts: [p] };
    };
    const move = e => {
      if (!drawing) return;
      e.preventDefault();
      const p = pos(e);
      draft.x2 = p.x; draft.y2 = p.y;
      if (draft.t === 'free') draft.pts.push(p);
      redraw();
    };
    const end = () => {
      if (!drawing) return;
      drawing = false;
      if (draft) shapes.push(draft);
      draft = null; redraw();
    };
    canvas.addEventListener('mousedown', start); canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('mousemove', move); canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('mouseup', end); canvas.addEventListener('touchend', end);
    canvas.addEventListener('mouseleave', end);

    $('cvr-undo').onclick = () => { if (anglePts.length) anglePts.pop(); else shapes.pop(); redraw(); };
    $('cvr-clear').onclick = () => { shapes = []; anglePts = []; draft = null; redraw(); };

    function drawShape(c, s) {
      c.strokeStyle = s.color; c.fillStyle = s.color;
      c.lineWidth = 2.5; c.lineCap = 'round'; c.lineJoin = 'round';
      if (s.t === 'line') { c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke(); }
      else if (s.t === 'circle') {
        const rx = Math.abs(s.x2 - s.x1) / 2, ry = Math.abs(s.y2 - s.y1) / 2;
        c.beginPath(); c.ellipse((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, rx, ry, 0, 0, Math.PI * 2); c.stroke();
      } else if (s.t === 'free') {
        c.beginPath(); s.pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke();
      } else if (s.t === 'point') {
        c.beginPath(); c.moveTo(s.x - 9, s.y); c.lineTo(s.x + 9, s.y);
        c.moveTo(s.x, s.y - 9); c.lineTo(s.x, s.y + 9); c.stroke();
        c.beginPath(); c.arc(s.x, s.y, 3, 0, Math.PI * 2); c.fill();
      } else if (s.t === 'angle') {
        const [a, v, b] = s.pts;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(v.x, v.y); c.lineTo(b.x, b.y); c.stroke();
        const a1 = Math.atan2(a.y - v.y, a.x - v.x), a2 = Math.atan2(b.y - v.y, b.x - v.x);
        let deg = Math.abs((a1 - a2) * 180 / Math.PI); if (deg > 180) deg = 360 - deg;
        c.beginPath(); c.arc(v.x, v.y, 26, Math.min(a1, a2), Math.max(a1, a2)); c.stroke();
        c.font = '600 15px sans-serif';
        const mid = (a1 + a2) / 2;
        c.fillText(Math.round(deg) + '°', v.x + Math.cos(mid) * 42 - 10, v.y + Math.sin(mid) * 42 + 5);
      }
    }

    function redraw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      shapes.forEach(s => drawShape(ctx, s));
      if (draft) drawShape(ctx, draft);
      if (anglePts.length) {
        ctx.fillStyle = color;
        anglePts.forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); });
      }
    }

    // ---- export: frame + annotations + caption ----
    function buildImage() {
      const w = canvas.width, h = canvas.height;
      const cap = $('cvr-caption').value.trim();
      const capH = cap ? 54 : 0;
      const out = document.createElement('canvas');
      out.width = w; out.height = h + capH;
      const c = out.getContext('2d');
      c.fillStyle = '#12293f'; c.fillRect(0, 0, out.width, out.height);
      c.drawImage(video, 0, 0, w, h);
      c.drawImage(canvas, 0, 0);
      if (cap) {
        c.fillStyle = '#12293f'; c.fillRect(0, h, w, capH);
        c.fillStyle = '#f0f7ec'; c.font = '15px sans-serif';
        const words = cap.split(' '); let line = '', y = h + 22;
        words.forEach(word => {
          if (c.measureText(line + word).width > w - 90 && line) { c.fillText(line, 12, y); line = ''; y += 20; }
          line += word + ' ';
        });
        c.fillText(line, 12, y);
      }
      c.fillStyle = '#d9f64b'; c.font = '600 12px sans-serif';
      c.fillText('TACTIQ STUDIO', w - 118, h + (cap ? 42 : -12));
      return out;
    }

    const toBlob = cv => new Promise(res => cv.toBlob(res, 'image/png'));

    $('cvr-save').onclick = async () => {
      const blob = await toBlob(buildImage());
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'tactiq-studio-' + Date.now() + '.png';
      a.click();
    };

    // ---- studio mode: video + tagging together -----------------------
    let tagger = null, mode = 'annotate';
    function setMode(m) {
      mode = m;
      document.querySelectorAll('.cvr-mode').forEach(b => b.classList.toggle('sel', b.dataset.mode === m));
      const tagging = (m === 'tag');
      $('cvr-annotate-only').style.display = tagging ? 'none' : 'block';
      $('cvr-tagpane').classList.toggle('show', tagging);
      $('cvr-cols').classList.toggle('tag', tagging);
      document.body.classList.toggle('cvr-wide', tagging);
      if (video.src) setTimeout(sizeCanvas, 60);
      $('cvr-rail').style.display = tagging ? 'none' : 'flex';
      $('cvr-undo').style.display = tagging ? 'none' : '';    // v6.6.1: drawing undo / clear only in Annotate
      $('cvr-clear').style.display = tagging ? 'none' : '';
      canvas.style.pointerEvents = tagging ? 'none' : 'auto';
      canvas.style.visibility = tagging ? 'hidden' : 'visible';   // v6.6.1: drawings hidden while tagging, back in Annotate
      if (tagging && !tagger && window.CourtVisionTagger) {
        tagger = window.CourtVisionTagger.create({
          mount: $('cvr-tagpane'),
          source: 'video',
          compact: true,
          getVideoTime: () => (video.src ? video.currentTime : null),
          videoName: () => $('cvr-name').textContent,
          onPointSaved: () => { if (ai && aiIdx < ai.points.length - 1) gotoPoint(aiIdx + 1); },
          seek: t => { if (!video.src) return; video.pause(); video.currentTime = t; },   // v6.2: ▶ in the log
          playClips: (items, label) => playClips(items, label),                           // v6.3: clips + playlist
        });
        if (ai) sendHint();
      } else if (tagging && tagger) {
        tagger.refresh();
      }
    }
    document.querySelectorAll('.cvr-mode').forEach(b => b.onclick = () => setMode(b.dataset.mode));

    // ---- v6.3 clip player: one point, or a playlist back to back ----------------
    let clips = null;   // { items, idx, label, loop, slow, gap }
    const escT = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    function playClips(items, label) {
      if (!video.src) { alert('Load the match video first'); return; }
      if (!items || !items.length) return;
      clips = { items, idx: 0, label, loop: false, slow: false, gap: null };
      startClip(0);
    }
    function startClip(i) {
      if (!clips) return;
      clips.idx = i; clips.gap = null;
      const c = clips.items[i];
      video.currentTime = c.start;
      video.playbackRate = clips.slow ? 0.5 : speeds[speedIdx];
      video.play();
      paintClip(); paintMarks();
      if (tagger && tagger.setPlaying) tagger.setPlaying(c.n);
    }
    function stopClips() {
      if (!clips) return;
      clips = null; video.pause(); video.playbackRate = speeds[speedIdx];
      $('cvr-clip').classList.remove('show'); $('cvr-marks').classList.remove('show');
      if (tagger && tagger.setPlaying) tagger.setPlaying(null);
    }
    function nextClip(step) {
      if (!clips) return;
      const j = clips.idx + step;
      if (j < 0 || j >= clips.items.length) { stopClips(); return; }
      startClip(j);
    }
    const adjOf = () => {                      // the saved nudge of the clip that is playing
      const m = tagger && tagger.getMatch ? tagger.getMatch() : null, c = clips && clips.items[clips.idx];
      const p = m && c ? m.points[c.i] : null;
      return p && p.clip_adj ? p.clip_adj : { s: 0, e: 0 };
    };
    function nudge(which, sec) {               // save a per-point nudge so the clip stays fixed next time
      const m = tagger && tagger.getMatch ? tagger.getMatch() : null, c = clips && clips.items[clips.idx];
      if (!m || !c || !m.points[c.i]) return;
      const p = m.points[c.i];
      p.clip_adj = p.clip_adj || { s: 0, e: 0 };
      if (which === 'reset') p.clip_adj = { s: 0, e: 0 };
      else p.clip_adj[which] += sec;
      if (window.CourtVisionMatch) {
        window.CourtVisionMatch.saveMatch(m);
        const w = window.CourtVisionMatch.clipWindow(m, c.i);
        if (w) { c.start = w.start; c.end = w.end; }
      }
      if (tagger && tagger.refreshLog) tagger.refreshLog();   // clip length in the log updates at once
      startClip(clips.idx);
    }
    function paintClip() {
      if (!clips) return;
      const c = clips.items[clips.idx], N = clips.items.length;
      $('cvr-clip').classList.add('show');
      $('cvr-clipbox').innerHTML = `<div class="k">CLIP ${clips.idx + 1} / ${N} · ${escT(clips.label || '').toUpperCase()}</div>
        <b style="color:#d9f64b">Point ${c.n}</b> · ${escT(c.head || '')}
        <div class="c">${escT(c.code || '')}</div>` +
        (clips.gap != null ? `<div class="k" style="margin-top:4px;color:#f0f7ec">next clip in ${clips.gap} s</div>` : '');
      const t = $('cvr-cliptools'); t.innerHTML = '';
      const b = (txt, fn, on) => { const x = document.createElement('button'); x.textContent = txt; if (on) x.className = 'on'; x.onclick = fn; t.appendChild(x); };
      if (N > 1) { b('⏮ clip', () => nextClip(-1)); b('clip ⏭', () => nextClip(1)); }
      b('⟲ loop', () => { clips.loop = !clips.loop; paintClip(); }, clips.loop);
      b('½× slow', () => { clips.slow = !clips.slow; video.playbackRate = clips.slow ? 0.5 : speeds[speedIdx]; paintClip(); }, clips.slow);
      // v6.3.3: show the total nudge saved for this point; green when the clip has been adjusted
      const a = adjOf();
      b(a.s ? `start −${-a.s} s` : 'start −2 s', () => nudge('s', -2), !!a.s);
      b(a.e ? `end +${a.e} s` : 'end +2 s', () => nudge('e', 2), !!a.e);
      if (a.s || a.e) b('↺ reset', () => nudge('reset'));
      b('✕ stop', stopClips);
    }
    function paintMarks() {
      const box = $('cvr-marks');
      if (!clips || !video.duration || clips.items.length < 2) { box.classList.remove('show'); return; }
      box.classList.add('show');
      const D = video.duration;
      box.innerHTML = clips.items.map((c, k) =>
        `<i data-k="${k}" class="${k === clips.idx ? 'now' : ''}" style="left:${(100 * c.start / D).toFixed(2)}%;width:${Math.max(0.6, 100 * (c.end - c.start) / D).toFixed(2)}%"></i>`).join('') +
        `<b style="left:${(100 * video.currentTime / D).toFixed(2)}%"></b>`;
    }
    $('cvr-marks').onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (k != null && clips) startClip(+k); };
    // stop at the end of each clip — checked every 50 ms (works in background tabs too)
    function watch() {
      if (clips && !video.paused && clips.gap == null) {
        const c = clips.items[clips.idx];
        if (video.currentTime >= c.end) {
          if (clips.loop) { video.currentTime = c.start; }
          else if (clips.idx < clips.items.length - 1) {
            video.pause(); clips.gap = 2; paintClip();
            const tick = () => {
              if (!clips || clips.gap == null) return;
              clips.gap -= 1;
              if (clips.gap <= 0) startClip(clips.idx + 1); else { paintClip(); setTimeout(tick, 1000); }
            };
            setTimeout(tick, 1000);
          } else { video.pause(); clips.gap = null; paintClip(); }
        }
        const m = $('cvr-marks').querySelector('b');
        if (m && video.duration) m.style.left = (100 * video.currentTime / video.duration).toFixed(2) + '%';
      }
    }
    setInterval(watch, 50);
    video.addEventListener('timeupdate', watch);
    // any manual seek on the scrub bar ends the playlist
    $('cvr-scrub').addEventListener('input', () => stopClips());

    // ---- TactIQ AI point list -------------------------------------------
    let ai = null, aiIdx = 0;
    const HOW = { winner: 'Winner', forced: 'Forced error', unforced: 'Error (net or out)',
                  ace: 'Ace / service winner', double_fault: 'Double fault' };
    // v6.6: A's end for the point being tagged now — the 1st-point end, flipped at every change of ends
    const aSideNow = () => {
      const m = tagger && tagger.getMatch ? tagger.getMatch() : null, M = window.CourtVisionMatch;
      if (!m || !M || !M.aSides) return $('cvr-aiside').value;
      return M.aSides(m, $('cvr-aiside').value)[m.points.length];
    };
    const sideToAB = side => side ? (side === aSideNow() ? 'A' : 'B') : null;
    const mmss = t => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');

    function hintFor(p) {
      const e = p.ai_end;
      return {
        who: e ? sideToAB(e.who) : null,
        how: e ? e.how : null,
        text: e ? HOW[e.how] || e.how : (p.ai_text || 'not sure'),
        serveNo: p.serve_no,
        zone: p.ai_zone || null,
        lane: p.ai_lane || null,                      // v6.4: hit-from lane A–D from the AI
        shots: (p.shots != null) ? p.shots : null,   // v6: rally length from TactIQ AI
        idx: aiIdx,                                   // v6.2: which AI point this tag answers
        start: p.start_s != null ? p.start_s : null,  // v6.3: clip start / end from the AI
        end: p.end_s != null ? p.end_s : null,
      };
    }
    function syncAStart() {                     // v6.6: the match remembers A's end at the 1st point
      const m = tagger && tagger.getMatch ? tagger.getMatch() : null;
      if (!m) return;
      if (m.aStart && $('cvr-aiside').value !== m.aStart) $('cvr-aiside').value = m.aStart;
      else if (!m.aStart && window.CourtVisionMatch) { m.aStart = $('cvr-aiside').value; window.CourtVisionMatch.saveMatch(m); }
    }
    function sendHint() {
      syncAStart();
      if (tagger && tagger.setHint) tagger.setHint(ai ? hintFor(ai.points[aiIdx]) : null);
    }
    // v6.2: show what you tagged for this AI point, and whether the AI agreed
    function yourTag() {
      const m = tagger && tagger.getMatch ? tagger.getMatch() : null;
      if (!m || !window.CourtVisionMatch) return '';
      const M = window.CourtVisionMatch;
      const mine = m.points.filter(q => q.ai_idx != null);
      const how = q => q.end_detail === 'double_fault' || q.serve === 'double_fault' ? 'double_fault'
        : q.win_cause === 'serve' ? 'ace'
        : ({ winner: 'winner', forced_error: 'forced', unforced_error: 'unforced' }[q.end_detail] || null);
      const grp = h => (h === 'forced' || h === 'unforced') ? 'error' : h;   // the AI can't tell forced from unforced
      const agree = q => q.ai_end && q.ai_end.how ? (grp(q.ai_end.how) === grp(how(q)) && (!q.ai_end.who || q.ai_end.who === M.lastHitter(q))) : null;
      const q = mine.filter(x => x.ai_idx === aiIdx).pop();
      const judged = mine.filter(x => agree(x) != null), ok = judged.filter(agree).length;
      const tally = judged.length ? ` <span style="color:#8fa9c4">· AI right ${ok}/${judged.length} (${Math.round(100 * ok / judged.length)}%)</span>` : '';
      if (!q) return tally ? '<br>' + tally.replace(' · ', '') : '';
      const a = agree(q);
      const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
      return `<br>✍️ You: <span style="font-family:ui-monospace,Menlo,Consolas,monospace;color:#f0f7ec">${esc(M.pointCodeText(q, m))}</span>` +
        (a == null ? '' : a ? ' <b style="color:#d9f64b">✓ matches AI</b>' : ' <b style="color:#D2693C">✗ AI differs</b>') + tally;
    }
    function gotoPoint(i) {
      syncAStart();
      if (!ai || !ai.points.length) return;
      aiIdx = Math.max(0, Math.min(ai.points.length - 1, i));
      const p = ai.points[aiIdx];
      video.pause();
      video.currentTime = p.start_s;
      const srv = p.server ? (sideToAB(p.server) === 'A' ? 'A serves' : 'B serves') : 'server not seen';
      $('cvr-aiinfo').innerHTML = `Point <b>${aiIdx + 1}/${ai.points.length}</b> · ${mmss(p.start_s)}–${mmss(p.end_s)} · ` +
        `${srv}${p.serve_no === 2 ? ' (2nd serve)' : ''} · ${p.shots} shot${p.shots === 1 ? '' : 's'}<br>` +
        `🤖 AI: <b>${p.ai_end ? HOW[p.ai_end.how] : (p.ai_text || 'not sure')}</b>` +
        (p.ai_end && p.ai_end.who ? ` by ${sideToAB(p.ai_end.who)}` : '') + ' — you decide' + yourTag();
      sendHint();
    }
    $('cvr-ai').onclick = () => $('cvr-aifile').click();
    $('cvr-aifile').onchange = e => {
      if (!e.target.files.length) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(r.result);
          if (d.format !== 'tactiq-points-v1' || !Array.isArray(d.points)) throw new Error('not a TactIQ point file');
          if (!d.points.length) throw new Error('the file has no points');
          ai = d;
          $('cvr-aibar').classList.add('show');
          if (!video.src) alert('Points loaded (' + d.points.length + '). Now choose the same video' +
            (d.video_name ? ' (' + d.video_name + ')' : '') + '.');
          setMode('tag');
          gotoPoint(0);
        } catch (err) { alert('Could not load TactIQ points: ' + err.message); }
      };
      r.readAsText(e.target.files[0]);
      e.target.value = '';
    };
    $('cvr-aiprev').onclick = () => gotoPoint(aiIdx - 1);
    $('cvr-ainext').onclick = () => gotoPoint(aiIdx + 1);
    $('cvr-aiside').onchange = () => {
      const m = tagger && tagger.getMatch ? tagger.getMatch() : null;
      if (m && window.CourtVisionMatch) { m.aStart = $('cvr-aiside').value; window.CourtVisionMatch.saveMatch(m); }   // v6.6
      gotoPoint(aiIdx);
    };

    $('cvr-share').onclick = async () => {
      const blob = await toBlob(buildImage());
      const file = new File([blob], 'tactiq-studio.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: $('cvr-caption').value.trim() || 'TactIQ Studio analysis' });
        } catch (e) { /* user cancelled */ }
      } else {
        $('cvr-save').click();
        alert('Sharing not supported on this browser — image downloaded instead.');
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
