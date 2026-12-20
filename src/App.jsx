import { useEffect, useRef, useState } from "react";
import "./App.css";

/* ---------- Game constants ---------- */
const SIZE = 640; // canvas is SIZE x SIZE logical pixels
const FPS = 60;
const STEP_MS = 1000 / FPS;
const ROUND_SECONDS = 12;
const ROUND_FRAMES = ROUND_SECONDS * FPS;
const GRACE_FRAMES = 45; // you can't be hit right at the start of a round
const MAX_ECHOES = 5; // oldest echo fades away after this many
const SPEED = 3.4;
const PLAYER_R = 9;
const STAR_R = 8;
const START = { x: SIZE / 2, y: SIZE / 2 };

/* ---------- Helpers ---------- */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const randomStar = () => ({
  x: 40 + Math.random() * (SIZE - 80),
  y: 40 + Math.random() * (SIZE - 80),
});

function newGame(phase = "menu") {
  return {
    phase, // "menu" | "play" | "over"
    frame: 0,
    round: 1,
    score: 0,
    player: { ...START },
    path: [], // this round's recorded positions -> becomes an echo
    echoes: [], // array of recorded paths from earlier rounds
    star: randomStar(),
  };
}

/* ---------- One fixed-timestep game update ---------- */
function step(g, keys, pointer) {
  const p = g.player;
  let dx = 0;
  let dy = 0;

  if (keys.ArrowLeft || keys.a) dx -= 1;
  if (keys.ArrowRight || keys.d) dx += 1;
  if (keys.ArrowUp || keys.w) dy -= 1;
  if (keys.ArrowDown || keys.s) dy += 1;

  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    dx /= len;
    dy /= len;
  } else if (pointer) {
    const ex = pointer.x - p.x;
    const ey = pointer.y - p.y;
    const d = Math.hypot(ex, ey);
    if (d > 4) {
      dx = ex / d;
      dy = ey / d;
    }
  }

  p.x = clamp(p.x + dx * SPEED, PLAYER_R, SIZE - PLAYER_R);
  p.y = clamp(p.y + dy * SPEED, PLAYER_R, SIZE - PLAYER_R);
  g.path.push({ x: p.x, y: p.y });
  g.frame++;

  // Collect the star. More echoes on the field = bigger reward.
  if (dist(p, g.star) < PLAYER_R + STAR_R) {
    g.score += 10 * (g.echoes.length + 1);
    g.star = randomStar();
  }

  // Touching your own past self ends the run.
  if (g.frame > GRACE_FRAMES) {
    for (const echo of g.echoes) {
      const pos = echo[Math.min(g.frame - 1, echo.length - 1)];
      if (dist(p, pos) < PLAYER_R * 2 - 3) {
        g.phase = "over";
        return;
      }
    }
  }

  // Round complete: your path becomes a new echo.
  if (g.frame >= ROUND_FRAMES) {
    g.echoes.push(g.path);
    if (g.echoes.length > MAX_ECHOES) g.echoes.shift();
    g.round++;
    g.frame = 0;
    g.path = [];
    g.player = { ...START };
    g.star = randomStar();
  }
}

/* ---------- Drawing ---------- */
function draw(ctx, g, t) {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = "#17122e";
  ctx.fillRect(0, 0, SIZE, SIZE);

  // faint grid
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= SIZE; i += 40) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, SIZE);
    ctx.moveTo(0, i);
    ctx.lineTo(SIZE, i);
    ctx.stroke();
  }

  // round timer bar
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(0, 0, SIZE, 5);
  ctx.fillStyle = "#ffd36b";
  ctx.fillRect(0, 0, (g.frame / ROUND_FRAMES) * SIZE, 5);

  // star
  const pulse = 1 + Math.sin(t / 180) * 0.18;
  ctx.shadowColor = "#ffd36b";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#ffd36b";
  ctx.beginPath();
  ctx.arc(g.star.x, g.star.y, STAR_R * pulse, 0, Math.PI * 2);
  ctx.fill();

  // echoes, each with a fading trail
  g.echoes.forEach((echo, i) => {
    const hue = (330 + i * 55) % 360;
    const idx = Math.min(Math.max(g.frame - 1, 0), echo.length - 1);
    for (let k = 24; k >= 0; k--) {
      const pos = echo[Math.max(idx - k * 2, 0)];
      const a = (1 - k / 25) * 0.55;
      ctx.shadowBlur = k === 0 ? 16 : 0;
      ctx.shadowColor = `hsl(${hue} 90% 65%)`;
      ctx.fillStyle = `hsla(${hue}, 90%, 65%, ${a})`;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, PLAYER_R * (0.4 + (1 - k / 25) * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // player
  const p = g.player;
  ctx.shadowColor = "#fff4d6";
  ctx.shadowBlur = 20;
  ctx.fillStyle = "#fff4d6";
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
  ctx.fill();

  // protective ring during the grace period
  if (g.phase === "play" && g.frame <= GRACE_FRAMES) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,244,214,0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_R + 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

/* ---------- React component ---------- */
export default function App() {
  const canvasRef = useRef(null);
  const game = useRef(newGame());
  const keys = useRef({});
  const pointer = useRef(null);
  const lastHud = useRef("");

  const [hud, setHud] = useState({ phase: "menu", round: 1, score: 0, time: ROUND_SECONDS, echoes: 0 });
  const [best, setBest] = useState(() => {
    try {
      return Number(localStorage.getItem("echo-drift-best")) || 0;
    } catch {
      return 0;
    }
  });

  const start = () => {
    game.current = newGame("play");
    pointer.current = null;
  };

  // Keyboard
  useEffect(() => {
    const normalise = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const down = (e) => {
      const k = normalise(e);
      if (k.startsWith("Arrow") || k === " ") e.preventDefault();
      keys.current[k] = true;
      if ((k === " " || k === "Enter") && game.current.phase !== "play") start();
    };
    const up = (e) => {
      keys.current[normalise(e)] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Game loop (fixed timestep, drawn every animation frame)
  useEffect(() => {
    const ctx = canvasRef.current.getContext("2d");
    let raf;
    let last = performance.now();
    let acc = 0;

    const loop = (now) => {
      acc += Math.min(now - last, 100);
      last = now;
      const g = game.current;

      while (acc >= STEP_MS) {
        acc -= STEP_MS;
        if (g.phase === "play") step(g, keys.current, pointer.current);
      }

      draw(ctx, g, now);

      // Only touch React state when something visible changed
      const time = Math.ceil((ROUND_FRAMES - g.frame) / FPS);
      const snapshot = `${g.phase}|${g.round}|${g.score}|${time}|${g.echoes.length}`;
      if (snapshot !== lastHud.current) {
        lastHud.current = snapshot;
        setHud({ phase: g.phase, round: g.round, score: g.score, time, echoes: g.echoes.length });
        if (g.phase === "over") {
          setBest((b) => {
            const nb = Math.max(b, g.score);
            try {
              localStorage.setItem("echo-drift-best", String(nb));
            } catch {}
            return nb;
          });
        }
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Mouse / touch steering
  const setPointer = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const scale = SIZE / rect.width;
    pointer.current = { x: (e.clientX - rect.left) * scale, y: (e.clientY - rect.top) * scale };
  };

  return (
    <main className="shell">
      <header className="top">
        <h1>Echo Drift</h1>
        <dl className="stats">
          <div><dt>Score</dt><dd>{hud.score}</dd></div>
          <div><dt>Round</dt><dd>{hud.round}</dd></div>
          <div><dt>Echoes</dt><dd>{hud.echoes}</dd></div>
          <div><dt>Best</dt><dd>{best}</dd></div>
        </dl>
      </header>

      <div className="stage">
        <canvas
          ref={canvasRef}
          width={SIZE}
          height={SIZE}
          onPointerDown={setPointer}
          onPointerMove={setPointer}
          onPointerLeave={() => (pointer.current = null)}
          onPointerUp={(e) => e.pointerType === "touch" && (pointer.current = null)}
        />

        {hud.phase === "menu" && (
          <div className="overlay">
            <h2>You are your own enemy.</h2>
            <p>
              Collect the gold stars for {ROUND_SECONDS} seconds. Then your path replays
              as an echo you must dodge in every round after.
            </p>
            <p className="hint">Move with arrow keys, WASD, or by dragging the mouse or your finger.</p>
            <button onClick={start}>Start drifting</button>
          </div>
        )}

        {hud.phase === "over" && (
          <div className="overlay">
            <h2>You ran into yourself.</h2>
            <p>
              You reached round {hud.round} and scored {hud.score}.
              {hud.score > 0 && hud.score >= best ? " That's your best run." : ""}
            </p>
            <button onClick={start}>Drift again</button>
          </div>
        )}
      </div>

      {hud.phase === "play" && <p className="timer">Round ends in {hud.time}s</p>}
    </main>
  );
}