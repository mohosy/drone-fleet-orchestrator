const fleetSizeInput = document.getElementById("fleetSize");
const demandInput = document.getElementById("demand");
const windInput = document.getElementById("wind");
const pauseBtn = document.getElementById("pause");
const rebalanceBtn = document.getElementById("rebalance");
const resetBtn = document.getElementById("reset");
const metricsEl = document.getElementById("metrics");

const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");

const world = { w: 1280, h: 840 };
let drones = [];
let hubs = [];
let orders = [];
let running = true;
let completed = 0;
let totalDistance = 0;
let elapsed = 0;

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function updateLabels() {
  document.getElementById("fleetSizeValue").textContent = fleetSizeInput.value;
  document.getElementById("demandValue").textContent = Number(demandInput.value).toFixed(1);
  document.getElementById("windValue").textContent = Number(windInput.value).toFixed(2);
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function createWorld() {
  hubs = [
    { x: 140, y: 120 },
    { x: world.w - 140, y: 110 },
    { x: 180, y: world.h - 130 },
    { x: world.w - 160, y: world.h - 120 }
  ];

  drones = Array.from({ length: Number(fleetSizeInput.value) }, (_, i) => {
    const hub = hubs[i % hubs.length];
    return {
      id: i + 1,
      x: hub.x,
      y: hub.y,
      vx: 0,
      vy: 0,
      battery: rand(65, 100),
      capacity: 1,
      status: "idle",
      target: null,
      trail: []
    };
  });

  orders = [];
  completed = 0;
  totalDistance = 0;
  elapsed = 0;
}

function spawnOrders(dt) {
  const intensity = Number(demandInput.value);
  const chance = dt * 0.8 * intensity;
  if (Math.random() < chance) {
    orders.push({
      id: cryptoRandom(),
      x: rand(60, world.w - 60),
      y: rand(60, world.h - 60),
      createdAt: elapsed,
      assigned: false
    });
  }

  if (orders.length > 120) {
    orders.splice(0, orders.length - 120);
  }
}

function cryptoRandom() {
  return Math.random().toString(36).slice(2, 9);
}

function nearestHub(x, y) {
  let best = hubs[0];
  let bestDist = Infinity;
  hubs.forEach((h) => {
    const d = Math.hypot(h.x - x, h.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = h;
    }
  });
  return best;
}

function assignOrders() {
  const unassigned = orders.filter((o) => !o.assigned);
  const idleDrones = drones.filter((d) => d.status === "idle" && d.battery > 18);

  idleDrones.forEach((drone) => {
    if (!unassigned.length) return;

    let bestIdx = -1;
    let bestScore = Infinity;

    unassigned.forEach((order, idx) => {
      const travel = Math.hypot(order.x - drone.x, order.y - drone.y);
      const hub = nearestHub(order.x, order.y);
      const returnTrip = Math.hypot(order.x - hub.x, order.y - hub.y);
      const score = travel + returnTrip * 0.75;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });

    if (bestIdx >= 0) {
      const picked = unassigned.splice(bestIdx, 1)[0];
      picked.assigned = true;
      drone.target = picked;
      drone.status = "delivering";
    }
  });
}

function advanceDrone(drone, dt) {
  const wind = Number(windInput.value);
  const baseSpeed = 130;

  if (drone.status === "idle") {
    drone.battery = Math.min(100, drone.battery + dt * 3.2);
    const home = nearestHub(drone.x, drone.y);
    const dx = home.x - drone.x;
    const dy = home.y - drone.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 3) {
      drone.x += (dx / dist) * dt * 24;
      drone.y += (dy / dist) * dt * 24;
    }
    return;
  }

  if (drone.status === "charging") {
    drone.battery = Math.min(100, drone.battery + dt * 12);
    if (drone.battery > 82) {
      drone.status = "idle";
    }
    return;
  }

  const goal = drone.target;
  if (!goal) {
    drone.status = "idle";
    return;
  }

  const dx = goal.x - drone.x;
  const dy = goal.y - drone.y;
  const dist = Math.hypot(dx, dy);

  const gustX = Math.sin(elapsed * 0.9 + drone.id) * wind * 14;
  const gustY = Math.cos(elapsed * 0.6 + drone.id * 2.1) * wind * 12;

  if (dist > 4) {
    const moveX = (dx / dist) * baseSpeed + gustX;
    const moveY = (dy / dist) * baseSpeed + gustY;
    drone.x += moveX * dt;
    drone.y += moveY * dt;
    totalDistance += Math.hypot(moveX * dt, moveY * dt);
    drone.battery -= dt * (3.8 + wind * 1.2);
  } else {
    if (drone.status === "delivering") {
      completed += 1;
      orders = orders.filter((o) => o.id !== goal.id);
      const hub = nearestHub(drone.x, drone.y);
      drone.target = { x: hub.x, y: hub.y, id: "hub" };
      drone.status = "returning";
    } else {
      drone.target = null;
      drone.status = drone.battery < 35 ? "charging" : "idle";
    }
  }

  if (drone.battery < 8) {
    const hub = nearestHub(drone.x, drone.y);
    drone.target = { x: hub.x, y: hub.y, id: "hub" };
    drone.status = "returning";
  }

  drone.trail.push({ x: drone.x, y: drone.y });
  if (drone.trail.length > 24) drone.trail.shift();
}

function step(dt) {
  elapsed += dt;
  spawnOrders(dt);
  assignOrders();

  drones.forEach((drone) => advanceDrone(drone, dt));
}

function worldToCanvas(p) {
  const sx = canvas.clientWidth / world.w;
  const sy = canvas.clientHeight / world.h;
  return { x: p.x * sx, y: p.y * sy };
}

function drawBackground() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.fillStyle = "#08121d";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "#18324f";
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function draw() {
  drawBackground();

  hubs.forEach((hub) => {
    const p = worldToCanvas(hub);
    ctx.fillStyle = "#66d8ff";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#66d8ff66";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
    ctx.stroke();
  });

  orders.forEach((order) => {
    const p = worldToCanvas(order);
    ctx.fillStyle = order.assigned ? "#ffc857" : "#ff7b7b";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
  });

  drones.forEach((drone) => {
    const p = worldToCanvas(drone);

    if (drone.trail.length > 1) {
      ctx.beginPath();
      ctx.strokeStyle = "#78f0cc44";
      drone.trail.forEach((t, i) => {
        const tp = worldToCanvas(t);
        if (i === 0) ctx.moveTo(tp.x, tp.y);
        else ctx.lineTo(tp.x, tp.y);
      });
      ctx.stroke();
    }

    ctx.fillStyle = drone.status === "charging" ? "#f6d365" : "#78f0cc";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#0a0f16";
    ctx.stroke();

    const barW = 16;
    ctx.fillStyle = "#1f2f44";
    ctx.fillRect(p.x - barW / 2, p.y - 13, barW, 3);
    ctx.fillStyle = drone.battery > 35 ? "#69e3bc" : "#ff8b73";
    ctx.fillRect(p.x - barW / 2, p.y - 13, (drone.battery / 100) * barW, 3);
  });
}

function updateMetrics() {
  const avgBattery = drones.reduce((sum, d) => sum + d.battery, 0) / Math.max(1, drones.length);
  const active = drones.filter((d) => d.status === "delivering" || d.status === "returning").length;
  const backlog = orders.filter((o) => !o.assigned).length;
  const throughput = completed / Math.max(1, elapsed / 60);

  metricsEl.innerHTML = [
    `<strong>Completed Deliveries:</strong> ${completed}`,
    `<strong>Backlog:</strong> ${backlog} | <strong>Active Drones:</strong> ${active}`,
    `<strong>Avg Battery:</strong> ${avgBattery.toFixed(1)}%`,
    `<strong>Throughput:</strong> ${throughput.toFixed(1)} deliveries/min`,
    `<strong>Total Fleet Distance:</strong> ${totalDistance.toFixed(0)} units`
  ].join("<br>");
}

function rebalance() {
  const unassigned = orders.filter((o) => !o.assigned);
  drones.forEach((d) => {
    if (d.status === "delivering" && d.target) {
      d.target.assigned = false;
      unassigned.push(d.target);
      d.target = null;
      d.status = "idle";
    }
  });
  orders = orders.filter((o) => o.id === "" || !o.assigned).concat(unassigned);
}

let last = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000);
  last = ts;

  if (running) {
    step(dt);
  }

  draw();
  updateMetrics();
  requestAnimationFrame(frame);
}

[ fleetSizeInput, demandInput, windInput ].forEach((el) => {
  el.addEventListener("input", updateLabels);
});

fleetSizeInput.addEventListener("change", createWorld);
resetBtn.addEventListener("click", createWorld);
rebalanceBtn.addEventListener("click", rebalance);
pauseBtn.addEventListener("click", () => {
  running = !running;
  pauseBtn.textContent = running ? "Pause" : "Resume";
});

window.addEventListener("resize", () => {
  resize();
  draw();
});

updateLabels();
resize();
createWorld();
requestAnimationFrame((ts) => {
  last = ts;
  requestAnimationFrame(frame);
});
