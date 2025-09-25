// Brick Blaster - Arkanoid-style PWA
// Touch + buttons + mouse, offline-ready

// Service worker register
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha:false });

// UI
const levelLabel = document.getElementById('levelLabel');
const livesLabel = document.getElementById('livesLabel');
const scoreLabel = document.getElementById('scoreLabel');
const bestLabel = document.getElementById('bestLabel');
const overlay = document.getElementById('overlay');
const btnLeft = document.getElementById('btnLeft');
const btnRight = document.getElementById('btnRight');

// State
const W = canvas.width, H = canvas.height;
let running = false;
let lives = 3;
let score = 0;
let best = parseInt(localStorage.getItem('bb_best')||'0');
bestLabel.textContent = best;
let levelIndex = 0;
let keys = { left:false, right:false };
let touchX = null;

// Paddle, Ball, Bricks
const paddle = { w: 72, h: 14, x: (W-72)/2, y: H-60, speed: 6 };
const ball = { x: W/2, y: H-90, r: 7, vx: 3.2, vy: -3.8, speed: 5 };
const colors = ['#94a3b8','#60a5fa','#34d399','#fbbf24','#f87171'];

function makeLevel(cols, rows) {
  const bricks = [];
  const margin = 8, top = 80;
  const bw = (W - margin*(cols+1)) / cols;
  const bh = 18;
  for (let r=0; r<rows; r++) {
    for (let c=0; c<cols; c++) {
      bricks.push({
        x: margin + c*(bw+margin),
        y: top + r*(bh+margin),
        w: bw, h: bh,
        hp: 1 + Math.floor((r/2)%3),
        color: colors[(r+c)%colors.length]
      });
    }
  }
  return bricks;
}

const levels = [
  makeLevel(7, 5),
  makeLevel(8, 6),
  makeLevel(9, 7)
];
let bricks = JSON.parse(JSON.stringify(levels[levelIndex]));

// Sound (tiny synth beeps)
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let actx;
function beep(freq=880, dur=0.06, gain=0.02) {
  try {
    actx = actx || new AudioCtx();
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.value = gain;
    o.connect(g); g.connect(actx.destination);
    o.start();
    o.stop(actx.currentTime + dur);
  } catch {}
}

// Input
function setLeft(v){ keys.left=v; }
function setRight(v){ keys.right=v; }

btnLeft.addEventListener('touchstart', e=>{e.preventDefault(); setLeft(true)});
btnLeft.addEventListener('touchend', e=>{e.preventDefault(); setLeft(false)});
btnRight.addEventListener('touchstart', e=>{e.preventDefault(); setRight(true)});
btnRight.addEventListener('touchend', e=>{e.preventDefault(); setRight(false)});

document.addEventListener('keydown', e=>{
  if (e.key === 'ArrowLeft' || e.key === 'a') setLeft(true);
  if (e.key === 'ArrowRight' || e.key === 'd') setRight(true);
  if (e.key === ' ' && !running) startGame();
});
document.addEventListener('keyup', e=>{
  if (e.key === 'ArrowLeft' || e.key === 'a') setLeft(false);
  if (e.key === 'ArrowRight' || e.key === 'd') setRight(false);
});

// Touch drag to move paddle
canvas.addEventListener('touchstart', e=>{
  const t = e.changedTouches[0];
  if (!running) startGame();
  touchX = t.clientX;
});
canvas.addEventListener('touchmove', e=>{
  const t = e.changedTouches[0];
  const rect = canvas.getBoundingClientRect();
  const x = (t.clientX - rect.left) * (canvas.width / rect.width);
  paddle.x = Math.max(0, Math.min(W - paddle.w, x - paddle.w/2));
});
canvas.addEventListener('touchend', ()=>{ touchX = null; });

overlay.addEventListener('click', ()=>{ if (!running) startGame(); });

// Resize to fit screen (maintain aspect)
function fitCanvas() {
  const vw = Math.min(window.innerWidth, 800);
  const scale = vw / W;
  canvas.style.width = (W * scale) + 'px';
  canvas.style.height = (H * scale) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function resetBall() {
  ball.x = W/2; ball.y = H-90;
  const angle = (-Math.PI/4) - Math.random()*0.6; // launch up-left-ish
  const s = ball.speed;
  ball.vx = Math.cos(angle)*s;
  ball.vy = Math.sin(angle)*s;
}

function startGame() {
  running = true;
  overlay.classList.add('hidden');
  if (!bricks.length) bricks = JSON.parse(JSON.stringify(levels[levelIndex]));
  resetBall();
  loop();
}

function nextLevel() {
  levelIndex = (levelIndex + 1) % levels.length;
  bricks = JSON.parse(JSON.stringify(levels[levelIndex]));
  levelLabel.textContent = levelIndex + 1;
  resetBall();
  beep(660, 0.1, 0.03);
}

function loseLife() {
  lives--;
  livesLabel.textContent = lives;
  beep(180, 0.08, 0.04);
  if (lives <= 0) {
    gameOver();
  } else {
    resetBall();
  }
}

function gameOver() {
  running = false;
  overlay.classList.remove('hidden');
  document.getElementById('message').textContent = 'Game Over - Tap to retry';
  // reset state
  lives = 3; livesLabel.textContent = lives;
  score = 0; scoreLabel.textContent = score;
  levelIndex = 0; levelLabel.textContent = 1;
  bricks = JSON.parse(JSON.stringify(levels[levelIndex]));
}

function winScreen() {
  running = false;
  overlay.classList.remove('hidden');
  document.getElementById('message').textContent = 'You cleared all levels! Tap to play again';
  // reset for a new run
  lives = 3; livesLabel.textContent = lives;
  score = 0; scoreLabel.textContent = score;
  levelIndex = 0; levelLabel.textContent = 1;
  bricks = JSON.parse(JSON.stringify(levels[levelIndex]));
}

function rectCircleCollide(rx, ry, rw, rh, cx, cy, cr) {
  const nx = Math.max(rx, Math.min(cx, rx+rw));
  const ny = Math.max(ry, Math.min(cy, ry+rh));
  const dx = cx - nx, dy = cy - ny;
  return (dx*dx + dy*dy) <= cr*cr;
}

function update() {
  // paddle movement
  if (keys.left) paddle.x -= paddle.speed;
  if (keys.right) paddle.x += paddle.speed;
  paddle.x = Math.max(0, Math.min(W - paddle.w, paddle.x));

  // ball
  ball.x += ball.vx;
  ball.y += ball.vy;

  // walls
  if (ball.x - ball.r < 0 && ball.vx < 0) { ball.x = ball.r; ball.vx *= -1; beep(600); }
  if (ball.x + ball.r > W && ball.vx > 0) { ball.x = W - ball.r; ball.vx *= -1; beep(600); }
  if (ball.y - ball.r < 0 && ball.vy < 0) { ball.y = ball.r; ball.vy *= -1; beep(600); }

  // bottom
  if (ball.y - ball.r > H) loseLife();

  // paddle bounce
  if (rectCircleCollide(paddle.x, paddle.y, paddle.w, paddle.h, ball.x, ball.y, ball.r) && ball.vy > 0) {
    // reflect based on hit pos
    const hit = (ball.x - (paddle.x + paddle.w/2)) / (paddle.w/2);
    const angle = hit * (Math.PI/3); // max 60deg
    const s = ball.speed;
    ball.vx = Math.sin(angle) * s;
    ball.vy = -Math.cos(angle) * s;
    ball.y = paddle.y - ball.r - 1;
    beep(880);
  }

  // bricks
  for (let i=0; i<bricks.length; i++) {
    const b = bricks[i];
    if (!b) continue;
    if (rectCircleCollide(b.x, b.y, b.w, b.h, ball.x, ball.y, ball.r)) {
      // figure out which side to bounce from
      const prevX = ball.x - ball.vx, prevY = ball.y - ball.vy;
      const hitFromLeft = prevX <= b.x && ball.vx > 0;
      const hitFromRight = prevX >= b.x + b.w && ball.vx < 0;
      const hitFromTop = prevY <= b.y && ball.vy > 0;
      const hitFromBottom = prevY >= b.y + b.h && ball.vy < 0;
      if (hitFromLeft || hitFromRight) ball.vx *= -1;
      if (hitFromTop || hitFromBottom) ball.vy *= -1;

      b.hp -= 1;
      score += 10;
      scoreLabel.textContent = score;
      beep(1200, 0.05, 0.03);
      if (b.hp <= 0) {
        bricks.splice(i,1);
      }
      break;
    }
  }

  // win/next
  if (bricks.length === 0) {
    if (levelIndex >= levels.length - 1) {
      // all cleared
      if (score > best) { best = score; localStorage.setItem('bb_best', String(best)); bestLabel.textContent = best; }
      winScreen();
    } else {
      nextLevel();
    }
  }
}

function draw() {
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0,0,W,H);

  // draw bricks
  for (const b of bricks) {
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(b.x, b.y, b.w, 4);
  }

  // paddle
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(paddle.x, paddle.y, paddle.w, paddle.h);

  // ball
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI*2);
  ctx.fillStyle = '#60a5fa';
  ctx.fill();
}

function loop() {
  if (!running) return;
  update();
  draw();
  requestAnimationFrame(loop);
}

// initial draw
draw();
