const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const blueScoreEl = document.getElementById("blueScore");
const orangeScoreEl = document.getElementById("orangeScore");
const clockEl = document.getElementById("clock");
const boostNumber = document.getElementById("boostNumber");
const boostFill = document.getElementById("boostFill");
const goalBanner = document.getElementById("goalBanner");
const goalTeam = document.getElementById("goalTeam");

let width = 0;
let height = 0;
let dpr = 1;
let cameraZoom = 0.58;
let running = false;
let matchTime = 300;
let lastTime = 0;
let blueScore = 0;
let orangeScore = 0;
let goalPause = 0;

const keys = {};

const car = {
  x: 0, y: 170, angle: -Math.PI / 2,
  vx: 0, vy: 0, boost: 100,
  radius: 15, color: "#168fe8"
};

const ball = {
  x: 0, y: 0, z: 16, vx: 0, vy: 0, vz: 0,
  radius: 13
};

const ai = {
  x: 0, y: -210, angle: Math.PI / 2,
  vx: 0, vy: 0, radius: 15
};

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener("resize", resize);
resize();

function setZoom(value) {
  cameraZoom = clamp(value, 0.45, 1.2);
  document.getElementById("zoomLevel").textContent = Math.round(cameraZoom * 100) + "%";
}

document.getElementById("zoomIn").addEventListener("click", () => setZoom(cameraZoom + 0.1));
document.getElementById("zoomOut").addEventListener("click", () => setZoom(cameraZoom - 0.1));
canvas.addEventListener("wheel", e => {
  e.preventDefault();
  setZoom(cameraZoom + (e.deltaY < 0 ? 0.08 : -0.08));
}, { passive: false });

window.addEventListener("keydown", e => {
  keys[e.key.toLowerCase()] = true;
  if (e.key.toLowerCase() === "r") resetPositions();
  if (e.key === "+" || e.key === "=") setZoom(cameraZoom + 0.1);
  if (e.key === "-" || e.key === "_") setZoom(cameraZoom - 0.1);
});

window.addEventListener("keyup", e => {
  keys[e.key.toLowerCase()] = false;
});

document.getElementById("startButton").addEventListener("click", () => {
  document.getElementById("startScreen").classList.add("hidden");
  running = true;
  lastTime = performance.now();
});

function preventDefaultKey(e) {
  if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key)) e.preventDefault();
}

window.addEventListener("keydown", preventDefaultKey);

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

function worldToScreen(x, y) {
  const horizon = height * 0.29;
  const fieldBottom = height * 1.06;
  const fieldHalfWidth = width * 0.38;
  const normalizedY = (y + 300) / 600;
  const perspective = 0.58 + normalizedY * 0.55;
  const baseY = lerp(horizon, fieldBottom, normalizedY);
  const baseX = width / 2 + x * fieldHalfWidth / 440 * perspective;
  const zoomCenterY = height * 0.52;
  const sx = width / 2 + (baseX - width / 2) * cameraZoom;
  const sy = zoomCenterY + (baseY - zoomCenterY) * cameraZoom;
  return { x: sx, y: sy, scale: perspective * cameraZoom };
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#071827");
  sky.addColorStop(.36, "#174b70");
  sky.addColorStop(.37, "#0c1b29");
  sky.addColorStop(1, "#02070c");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width/2, height*.31, 10, width/2, height*.31, width*.42);
  glow.addColorStop(0, "rgba(68,172,232,.5)");
  glow.addColorStop(.25, "rgba(31,104,150,.2)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#07121b";
  ctx.beginPath();
  ctx.moveTo(0, height*.36);
  ctx.lineTo(width, height*.36);
  ctx.lineTo(width, height*.2);
  ctx.lineTo(0, height*.2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(88,169,220,.32)";
  for (let i = 0; i < 22; i++) {
    const x = (i * width / 21) % width;
    ctx.fillRect(x, height*.16 + (i % 4)*height*.018, 2, height*.16);
  }

  ctx.strokeStyle = "rgba(170,220,255,.18)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const y = height*.22 + i*height*.018;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function drawField() {
  const corners = [
    worldToScreen(-420, -300),
    worldToScreen(420, -300),
    worldToScreen(500, 300),
    worldToScreen(-500, 300)
  ];

  const gradient = ctx.createLinearGradient(0, height*.28, 0, height);
  gradient.addColorStop(0, "#2d91c7");
  gradient.addColorStop(.5, "#2783b5");
  gradient.addColorStop(1, "#155e85");

  ctx.fillStyle = gradient;
  ctx.beginPath();
  corners.forEach((p,i) => i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y));
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  corners.forEach((p,i) => i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y));
  ctx.closePath();
  ctx.clip();

  ctx.globalAlpha = .11;
  ctx.fillStyle = "#e1f7ff";
  for (let y = -300; y < 300; y += 70) {
    const p1 = worldToScreen(-500,y);
    const p2 = worldToScreen(500,y);
    ctx.fillRect(Math.min(p1.x,p2.x), p1.y, Math.abs(p2.x-p1.x), 22);
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(255,255,255,.72)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(worldToScreen(-420,-300).x, worldToScreen(-420,-300).y);
  ctx.lineTo(worldToScreen(420,-300).x, worldToScreen(420,-300).y);
  ctx.stroke();

  const centerY = worldToScreen(0,0);
  ctx.beginPath();
  ctx.moveTo(worldToScreen(-500,0).x, worldToScreen(-500,0).y);
  ctx.lineTo(worldToScreen(500,0).x, worldToScreen(500,0).y);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(centerY.x, centerY.y, 48*centerY.scale, 26*centerY.scale, 0, 0, Math.PI*2);
  ctx.stroke();

  drawGoal(-1);
  drawGoal(1);
}

function drawGoal(side) {
  const y = side === -1 ? -300 : 300;
  const left = worldToScreen(-105,y);
  const right = worldToScreen(105,y);
  const depth = side === -1 ? -40 : 48;
  const backLeft = worldToScreen(-105,y+depth);
  const backRight = worldToScreen(105,y+depth);

  ctx.fillStyle = side === -1 ? "rgba(35,127,215,.28)" : "rgba(255,132,31,.28)";
  ctx.beginPath();
  ctx.moveTo(left.x,left.y);
  ctx.lineTo(right.x,right.y);
  ctx.lineTo(backRight.x,backRight.y);
  ctx.lineTo(backLeft.x,backLeft.y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,.9)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(left.x,left.y);
  ctx.lineTo(right.x,right.y);
  ctx.lineTo(backRight.x,backRight.y);
  ctx.moveTo(right.x,right.y);
  ctx.moveTo(left.x,left.y);
  ctx.lineTo(backLeft.x,backLeft.y);
  ctx.stroke();

  ctx.strokeStyle = "rgba(205,225,240,.42)";
  ctx.lineWidth = 1;
  for (let i=1;i<5;i++) {
    const t=i/5;
    ctx.beginPath();
    ctx.moveTo(lerp(left.x,backLeft.x,t), lerp(left.y,backLeft.y,t));
    ctx.lineTo(lerp(right.x,backRight.x,t), lerp(right.y,backRight.y,t));
    ctx.stroke();
  }
}

function drawShadow(x,y,r,scale) {
  const p = worldToScreen(x,y);
  ctx.fillStyle = "rgba(0,0,0,.34)";
  ctx.beginPath();
  ctx.ellipse(p.x,p.y+r*.55*scale,r*scale,r*.32*scale,0,0,Math.PI*2);
  ctx.fill();
}

function drawBall() {
  drawShadow(ball.x,ball.y,ball.radius,worldToScreen(ball.x,ball.y).scale);
  const p = worldToScreen(ball.x,ball.y);
  const r = ball.radius * p.scale * (1 + clamp(ball.z/180,0,.5));
  const lift = clamp(ball.z,0,110) * p.scale;
  ctx.save();
  ctx.translate(p.x,p.y-lift);
  ctx.rotate((ball.x+ball.y)*.012);

  const grad = ctx.createRadialGradient(-r*.35,-r*.45,1,0,0,r);
  grad.addColorStop(0,"#ffffff");
  grad.addColorStop(.62,"#e4e9ed");
  grad.addColorStop(1,"#89949e");
  ctx.fillStyle=grad;
  ctx.beginPath();
  ctx.arc(0,0,r,0,Math.PI*2);
  ctx.fill();

  ctx.strokeStyle="#76818a";
  ctx.lineWidth=Math.max(1,r*.08);
  ctx.beginPath();
  ctx.moveTo(-r*.15,-r*.72);
  ctx.lineTo(r*.12,-r*.88);
  ctx.lineTo(r*.38,-r*.55);
  ctx.lineTo(r*.22,-r*.17);
  ctx.lineTo(-r*.18,-r*.24);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawCar(entity, isPlayer=false) {
  const p = worldToScreen(entity.x,entity.y);
  const s = p.scale;
  drawShadow(entity.x,entity.y,entity.radius,s);
  ctx.save();
  ctx.translate(p.x,p.y);
  ctx.rotate(entity.angle);

  const boosting = isPlayer && (keys.shift || keys[" "]) && entity.boost > 0;
  if (boosting) {
    ctx.fillStyle="#ff9d18";
    ctx.beginPath();
    ctx.moveTo(-12*s,7*s);
    ctx.lineTo(-25*s-Math.random()*12*s,0);
    ctx.lineTo(-12*s,-7*s);
    ctx.closePath();
    ctx.fill();
  }

  ctx.scale(s,s);
  ctx.fillStyle="#071018";
  ctx.fillRect(-15,-11,9,5);
  ctx.fillRect(7,-11,9,5);
  ctx.fillRect(-15,6,9,5);
  ctx.fillRect(7,6,9,5);

  ctx.fillStyle=isPlayer ? "#158fe6" : "#ea7b22";
  ctx.beginPath();
  ctx.moveTo(20,0);
  ctx.lineTo(11,-10);
  ctx.lineTo(-14,-9);
  ctx.lineTo(-20,0);
  ctx.lineTo(-14,9);
  ctx.lineTo(11,10);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle="#082438";
  ctx.beginPath();
  ctx.moveTo(8,-7);
  ctx.lineTo(-6,-7);
  ctx.lineTo(-9,0);
  ctx.lineTo(-6,7);
  ctx.lineTo(8,7);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle="rgba(255,255,255,.7)";
  ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.moveTo(14,-7);
  ctx.lineTo(-12,-7);
  ctx.moveTo(14,7);
  ctx.lineTo(-12,7);
  ctx.stroke();
  ctx.restore();
}

function update(dt) {
  if (!running || goalPause > 0) return;

  matchTime -= dt;
  if (matchTime <= 0) {
    matchTime = 0;
  }

  const throttle = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
  const steer = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
  const boosting = (keys.shift || keys[" "]) && car.boost > 0 && throttle > 0;

  if (throttle !== 0) {
    const accel = boosting ? 330 : 210;
    car.vx += Math.cos(car.angle)*throttle*accel*dt;
    car.vy += Math.sin(car.angle)*throttle*accel*dt;
  }
  if (boosting) car.boost -= 28*dt;
  else car.boost = Math.min(100,car.boost+8*dt);

  if (steer !== 0) car.angle += steer * 4.8 * dt;

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  let lateralSpeed = car.vx * (-forwardY) + car.vy * forwardX;

  const velocityDirection = Math.abs(forwardSpeed) > 5
    ? Math.sign(forwardSpeed)
    : 0;
  const braking = throttle !== 0 && velocityDirection !== 0 && throttle !== velocityDirection;

  const rollingDrag = braking ? 7.5 : (throttle === 0 ? 4.2 : 0.8);
  forwardSpeed *= Math.exp(-rollingDrag * dt);
  lateralSpeed *= Math.exp(-14 * dt);

  car.vx = forwardX * forwardSpeed - forwardY * lateralSpeed;
  car.vy = forwardY * forwardSpeed + forwardX * lateralSpeed;
  const speed = Math.hypot(car.vx,car.vy);
  if (speed > 360) {
    car.vx *= 360/speed;
    car.vy *= 360/speed;
  }

  car.x += car.vx*dt;
  car.y += car.vy*dt;
  keepInArena(car);

  const aiDx = ball.x-ai.x;
  const aiDy = ball.y-ai.y;
  ai.angle = Math.atan2(aiDy,aiDx);
  const aiSpeed=155;
  ai.vx=aiDx*1.2;
  ai.vy=aiDy*1.2;
  const aiLen=Math.hypot(ai.vx,ai.vy)||1;
  ai.vx=ai.vx/aiLen*Math.min(aiSpeed,aiLen);
  ai.vy=ai.vy/aiLen*Math.min(aiSpeed,aiLen);
  ai.x+=ai.vx*dt;
  ai.y+=ai.vy*dt;
  keepInArena(ai);

  ball.vy *= Math.pow(.997,dt*60);
  ball.vx *= Math.pow(.997,dt*60);
  ball.x += ball.vx*dt;
  ball.y += ball.vy*dt;

  if (ball.z > 0) {
    ball.vz -= 480*dt;
    ball.z += ball.vz*dt;
    if (ball.z < 0) { ball.z=0; ball.vz*=-.62; if (Math.abs(ball.vz)<20) ball.vz=0; }
  }

  if (ball.x < -430+ball.radius) { ball.x=-430+ball.radius; ball.vx=Math.abs(ball.vx)*.75; }
  if (ball.x > 430-ball.radius) { ball.x=430-ball.radius; ball.vx=-Math.abs(ball.vx)*.75; }
  if (ball.y < -300+ball.radius) {
    if (Math.abs(ball.x)<105 && ball.z<85) scoreGoal("orange");
    else { ball.y=-300+ball.radius; ball.vy=Math.abs(ball.vy)*.78; }
  }
  if (ball.y > 300-ball.radius) {
    if (Math.abs(ball.x)<105 && ball.z<85) scoreGoal("blue");
    else { ball.y=300-ball.radius; ball.vy=-Math.abs(ball.vy)*.78; }
  }

  collide(car);
  collide(ai);

  boostNumber.textContent=Math.round(car.boost);
  boostFill.style.width=car.boost+"%";
  blueScoreEl.textContent=blueScore;
  orangeScoreEl.textContent=orangeScore;
  const mins=Math.floor(matchTime/60);
  const secs=Math.ceil(matchTime%60);
  clockEl.textContent=mins+":"+String(secs).padStart(2,"0");
}

function keepInArena(entity) {
  entity.x=clamp(entity.x,-420+entity.radius,420-entity.radius);
  entity.y=clamp(entity.y,-290+entity.radius,290-entity.radius);
}

function collide(entity) {
  const dx=ball.x-entity.x;
  const dy=ball.y-entity.y;
  const dist=Math.hypot(dx,dy)||1;
  const min=ball.radius+entity.radius;
  if (dist<min) {
    const nx=dx/dist;
    const ny=dy/dist;
    ball.x=entity.x+nx*min;
    ball.y=entity.y+ny*min;
    const impact=420;
    ball.vx+=nx*impact+entity.vx*.45;
    ball.vy+=ny*impact+entity.vy*.45;
    if (keys.shift || keys[" "]) ball.vz=Math.max(ball.vz,220);
  }
}

function resetPositions() {
  car.x=0; car.y=170; car.vx=0; car.vy=0; car.angle=-Math.PI/2;
  ai.x=0; ai.y=-210; ai.vx=0; ai.vy=0;
  ball.x=0; ball.y=0; ball.z=16; ball.vx=0; ball.vy=0; ball.vz=0;
}

function scoreGoal(team) {
  if (goalPause>0) return;
  if (team==="blue") blueScore++; else orangeScore++;
  goalTeam.textContent=team==="blue"?"BLUE TEAM":"ORANGE TEAM";
  goalTeam.style.color=team==="blue"?"#66bdff":"#ffad43";
  goalBanner.classList.add("show");
  goalPause=3;
  setTimeout(() => {
    goalBanner.classList.remove("show");
    resetPositions();
  },2400);
}

function render() {
  drawBackground();
  drawField();

  const objects=[
    {y:ai.y,draw:()=>drawCar(ai,false)},
    {y:ball.y,draw:drawBall},
    {y:car.y,draw:()=>drawCar(car,true)}
  ].sort((a,b)=>a.y-b.y);
  objects.forEach(o=>o.draw());

  if (goalPause>0) {
    goalPause-=Math.max(0,(performance.now()-lastTime)/1000);
  }
}

function loop(now) {
  const dt=Math.min((now-lastTime)/1000,.033);
  lastTime=now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
