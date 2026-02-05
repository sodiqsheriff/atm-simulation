(() => {
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const addBtn = document.getElementById('addPerson');
  const autoJoin = document.getElementById('autoJoin');
  const serviceTimeInput = document.getElementById('serviceTime');
  const startBtn = document.getElementById('startService');
  const stopBtn = document.getElementById('stopService');
  const queueLengthEl = document.getElementById('queueLength');
  const servedCountEl = document.getElementById('servedCount');
  const ambientCheckbox = document.getElementById('ambientSound');
  const ambientVolEl = document.getElementById('ambientVol');

  let queue = [];
  let nextId = 1;
  let serviceTimer = null;
  let autoJoinInterval = null;
  let served = 0;
  let time = 0;

  const serviceState = { isServing: false, startTime: 0, duration: 0, timeoutId: null, currentPersonId: null };

  // Audio
  const audio = {
    ctx: null,
    ambient: { src: null, gain: null, filter: null },
    ensureCtx() {
      if (this.ctx) return this.ctx;
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      return this.ctx;
    },
    createAmbient() {
      const ctx = this.ensureCtx();
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.4;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1200;
      const gain = ctx.createGain();
      gain.gain.value = parseFloat(ambientVolEl.value || 0.25);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      this.ambient = { src, gain, filter };
    },
    startAmbient() {
      const ctx = this.ensureCtx();
      if (!this.ambient.src) this.createAmbient();
      try { this.ambient.src.start(0); } catch (e) {}
    },
    stopAmbient() {
      if (this.ambient.src) {
        try { this.ambient.src.stop(); } catch (e) {}
        this.ambient.src = null;
      }
    },
    setAmbientVolume(v) {
      if (this.ambient.gain) this.ambient.gain.gain.value = v;
    },
    playCash() {
      const ctx = this.ensureCtx();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = 800;
      g.gain.value = 0.0001;
      o.connect(g);
      g.connect(ctx.destination);
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      o.start(now);
      o.stop(now + 0.2);
    }
  };

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // Simple 3D projection (perspective) - adjusted to bring objects closer
  function project3D(x, y, z) {
    const scale = 1000 / (z + 1000);
    const screenX = canvas.width / 2 + x * scale * 1.5;
    const screenY = canvas.height * 0.6 - y * scale;
    return { x: screenX, y: screenY, scale };
  }

  // Draw stickman with details
  function drawStickman(x, y, z, isServing, progress) {
    const proj = project3D(x, y, z);
    const s = proj.scale;
    const px = proj.x;
    const py = proj.y;
    const sz = 16 * s; // larger size

    // Head
    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath();
    ctx.arc(px, py - sz * 1.8, sz * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Face: eyes
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(px - sz * 0.25, py - sz * 2.1, sz * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + sz * 0.25, py - sz * 2.1, sz * 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Mouth
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py - sz * 1.9, sz * 0.3, 0, Math.PI);
    ctx.stroke();

    // Body (torso) - shirt
    ctx.fillStyle = '#d9e9ff';
    ctx.fillRect(px - sz * 0.5, py - sz, sz, sz * 0.8);

    // Pants
    ctx.fillStyle = '#6b7280';
    ctx.fillRect(px - sz * 0.5, py - sz * 0.2, sz, sz * 0.6);

    // Arms with hands
    ctx.strokeStyle = '#ffd9b3';
    ctx.lineWidth = 3 * s;
    ctx.lineCap = 'round';

    const armX = Math.cos(time * 0.02) * sz * 0.6;
    const armY = -sz * 0.4;

    // Left arm
    ctx.beginPath();
    ctx.moveTo(px - sz * 0.5, py - sz * 0.6);
    ctx.lineTo(px - sz * 0.9 + armX, py - sz * 0.6 + armY);
    ctx.stroke();

    // Right arm
    ctx.beginPath();
    ctx.moveTo(px + sz * 0.5, py - sz * 0.6);
    ctx.lineTo(px + sz * 0.9 + armX, py - sz * 0.6 + armY);
    ctx.stroke();

    // Hands
    ctx.fillStyle = '#ffd9b3';
    ctx.beginPath();
    ctx.arc(px - sz * 0.9 + armX, py - sz * 0.6 + armY, sz * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + sz * 0.9 + armX, py - sz * 0.6 + armY, sz * 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 3 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - sz * 0.3, py - sz * 0.2);
    ctx.lineTo(px - sz * 0.3, py + sz * 0.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px + sz * 0.3, py - sz * 0.2);
    ctx.lineTo(px + sz * 0.3, py + sz * 0.6);
    ctx.stroke();

    // Shoes
    ctx.fillStyle = '#333';
    ctx.fillRect(px - sz * 0.4, py + sz * 0.58, sz * 0.25, sz * 0.2);
    ctx.fillRect(px + sz * 0.15, py + sz * 0.58, sz * 0.25, sz * 0.2);

    // Cash in right hand (if leaving or served)
    if (isServing || progress > 0.3) {
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(px + sz * 0.8 + armX - sz * 0.1, py - sz * 0.5 + armY - sz * 0.15, sz * 0.2, sz * 0.3);
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + sz * 0.8 + armX - sz * 0.1, py - sz * 0.5 + armY - sz * 0.15, sz * 0.2, sz * 0.3);

      // Money lines
      ctx.strokeStyle = '#16a34a';
      ctx.beginPath();
      ctx.moveTo(px + sz * 0.8 + armX - sz * 0.08, py - sz * 0.5 + armY - sz * 0.1);
      ctx.lineTo(px + sz * 0.8 + armX + sz * 0.08, py - sz * 0.5 + armY - sz * 0.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px + sz * 0.8 + armX - sz * 0.08, py - sz * 0.5 + armY);
      ctx.lineTo(px + sz * 0.8 + armX + sz * 0.08, py - sz * 0.5 + armY);
      ctx.stroke();
    }

    // Progress bar while serving
    if (isServing) {
      ctx.fillStyle = '#ddd';
      ctx.fillRect(px - sz * 0.4, py + sz * 1.0, sz * 0.8, sz * 0.25);
      ctx.fillStyle = '#2b7cff';
      const barWidth = sz * 0.8 * progress;
      ctx.fillRect(px - sz * 0.4, py + sz * 1.0, barWidth, sz * 0.25);

      // "Withdrawing..." text
      ctx.fillStyle = '#333';
      ctx.font = `${10 * s}px Arial`;
      ctx.fillText('Withdrawing...', px - sz * 0.3, py + sz * 1.5);
    }
  }

  // Draw car
  function drawCar(x, y, z) {
    const proj = project3D(x, y, z);
    const s = proj.scale;
    const px = proj.x;
    const py = proj.y;
    const w = 20 * s;
    const h = 12 * s;

    ctx.fillStyle = '#ff6b6b';
    ctx.fillRect(px - w / 2, py - h / 2, w, h);
    ctx.fillStyle = '#333';
    ctx.fillRect(px - w / 2 + 2, py - h / 2, w / 2 - 2, h / 3);
    ctx.fillStyle = '#333';
    ctx.fillRect(px + w / 2 - w / 2 + 2, py - h / 2, w / 2 - 2, h / 3);
  }

  // Draw scene
  function render() {
    // Sky
    ctx.fillStyle = '#87ceeb';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Ground / Parking lot
    ctx.fillStyle = '#a0a0a0';
    ctx.fillRect(0, canvas.height * 0.65, canvas.width, canvas.height * 0.35);

    // Road lines
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(canvas.width * 0.3, canvas.height * 0.75);
    ctx.lineTo(canvas.width * 0.3, canvas.height);
    ctx.stroke();
    ctx.setLineDash([]);

    // ATM machine (isometric view)
    const atmPos = project3D(-80, 60, 300);
    ctx.fillStyle = '#333';
    ctx.fillRect(atmPos.x - 20 * atmPos.scale, atmPos.y - 40 * atmPos.scale, 40 * atmPos.scale, 80 * atmPos.scale);
    ctx.fillStyle = '#081f4b';
    ctx.fillRect(atmPos.x - 12 * atmPos.scale, atmPos.y - 15 * atmPos.scale, 24 * atmPos.scale, 30 * atmPos.scale);
    ctx.fillStyle = '#9fc3ff';
    ctx.font = `${14 * atmPos.scale}px Arial`;
    ctx.fillText('ATM', atmPos.x - 8 * atmPos.scale, atmPos.y + 20 * atmPos.scale);

    // Draw cars in background moving
    for (let i = 0; i < 3; i++) {
      const carX = -200 + (time * 0.3 + i * 150) % 400;
      drawCar(carX, 120, 600 + i * 100);
    }

    // Draw queue of people
    queue.forEach((p, idx) => {
      const z = 200 - idx * 120;
      const x = 40 + idx * 12;
      const serving = idx === 0 && serviceState.isServing;
      const elapsed = serving ? Math.max(0, Date.now() - serviceState.startTime) : 0;
      const progress = serving ? Math.min(1, elapsed / serviceState.duration) : 0;
      drawStickman(x, 0, z, serving, progress);
    });

    // Draw stats on canvas
    ctx.fillStyle = '#333';
    ctx.font = '16px Arial';
    ctx.fillText(`Queue: ${queue.length}`, 20, 30);
    ctx.fillText(`Served: ${served}`, 20, 55);

    time++;
    requestAnimationFrame(render);
  }

  function addPerson() {
    queue.push({ id: nextId++ });
    queueLengthEl.textContent = queue.length;
  }

  function finishServe() {
    serviceState.isServing = false;
    if (serviceState.timeoutId) { clearTimeout(serviceState.timeoutId); serviceState.timeoutId = null; }
    if (queue.length === 0) return;
    try { audio.playCash(); } catch (e) {}
    queue.shift();
    served += 1;
    servedCountEl.textContent = served;
    queueLengthEl.textContent = queue.length;
  }

  function serveNext() {
    if (serviceState.isServing) return;
    if (queue.length === 0) return;

    const seconds = Math.max(0.5, parseFloat(serviceTimeInput.value) || 2);
    serviceState.isServing = true;
    serviceState.startTime = Date.now();
    serviceState.duration = seconds * 1000;
    serviceState.timeoutId = setTimeout(() => finishServe(), serviceState.duration + 10);
  }

  function startService() {
    if (serviceTimer) clearInterval(serviceTimer);
    serviceTimer = setInterval(() => {
      if (!serviceState.isServing && queue.length > 0) serveNext();
    }, 150);
    serveNext();
    startBtn.disabled = true;
    stopBtn.disabled = false;
  }

  function stopService() {
    if (serviceTimer) { clearInterval(serviceTimer); serviceTimer = null; }
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }

  addBtn.addEventListener('click', () => {
    try { if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume(); } catch (e) {}
    addPerson();
  });
  startBtn.addEventListener('click', startService);
  stopBtn.addEventListener('click', stopService);

  autoJoin.addEventListener('change', () => {
    if (autoJoin.checked) {
      autoJoinInterval = setInterval(() => addPerson(), 1200 + Math.random() * 1800);
    } else {
      clearInterval(autoJoinInterval);
      autoJoinInterval = null;
    }
  });

  ambientCheckbox.addEventListener('change', () => {
    try { audio.ensureCtx(); if (audio.ctx.state === 'suspended') audio.ctx.resume(); } catch (e) {}
    if (ambientCheckbox.checked) audio.startAmbient(); else audio.stopAmbient();
  });
  ambientVolEl.addEventListener('input', () => audio.setAmbientVolume(parseFloat(ambientVolEl.value)));

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); addPerson(); }
  });

  render();
})();
