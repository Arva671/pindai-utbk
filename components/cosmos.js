'use client';
import * as THREE from 'three';

let cache = null;

function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function getCosmicTextures() {
  if (cache || typeof document === 'undefined') return cache;

  // 1. Tekstur pita atmosfer Saturnus (krem, pasir, emas hangat, oker)
  const saturn = makeCanvas(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.00, '#8d7b5e');
    g.addColorStop(0.12, '#cbb68d');
    g.addColorStop(0.24, '#e7d5ad');
    g.addColorStop(0.35, '#bfa372');
    g.addColorStop(0.47, '#f0e2be');
    g.addColorStop(0.56, '#d9bd8a');
    g.addColorStop(0.68, '#b59460');
    g.addColorStop(0.80, '#dfca9f');
    g.addColorStop(0.92, '#9e8864');
    g.addColorStop(1.00, '#74634a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // pita halus & pusaran awan
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(255,245,220,${(Math.sin(y * 0.27) * 0.06 + 0.04).toFixed(3)})`;
      ctx.fillRect(0, y, w, 2);
    }
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = `rgba(110,82,42,${(0.05 + (i % 4) * 0.02).toFixed(2)})`;
      ctx.fillRect((i * 71) % w, (i * 29) % h, 90 + (i % 5) * 35, 3 + (i % 3));
    }
  });
  saturn.wrapS = THREE.RepeatWrapping;

  // 2. Tekstur cincin Saturnus (radial: C-ring, B-ring terang, celah Cassini, A-ring)
  const saturnRing = makeCanvas(512, 512, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2, rMax = w / 2;
    const g = ctx.createRadialGradient(cx, cy, rMax * 0.42, cx, cy, rMax);
    g.addColorStop(0.00, 'rgba(210,185,140,0)');
    g.addColorStop(0.08, 'rgba(185,160,120,0.22)');
    g.addColorStop(0.18, 'rgba(225,204,162,0.65)');
    g.addColorStop(0.38, 'rgba(246,232,196,0.92)');
    g.addColorStop(0.55, 'rgba(220,196,152,0.78)');
    g.addColorStop(0.60, 'rgba(20,18,16,0.06)'); // Celah Cassini
    g.addColorStop(0.66, 'rgba(20,18,16,0.08)');
    g.addColorStop(0.70, 'rgba(228,208,168,0.72)');
    g.addColorStop(0.84, 'rgba(205,182,142,0.52)');
    g.addColorStop(0.93, 'rgba(190,168,130,0.18)');
    g.addColorStop(1.00, 'rgba(190,168,130,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, rMax, 0, Math.PI * 2); ctx.fill();
    // garis konsentris halus pada cincin
    for (let r = rMax * 0.46; r < rMax * 0.96; r += 4) {
      ctx.strokeStyle = `rgba(255,248,230,${((r % 12 === 0) ? 0.14 : 0.05)})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
  });

  // 3. Tekstur permukaan Matahari panas (granulasi plasma, oranye-merah-kuning menyala ala buku IPA)
  const sun = makeCanvas(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#c73608');
    g.addColorStop(0.25, '#f26419');
    g.addColorStop(0.5, '#ffae1a');
    g.addColorStop(0.75, '#f26419');
    g.addColorStop(1, '#b82d06');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // sel granulasi plasma panas
    for (let i = 0; i < 420; i++) {
      const x = (i * 97.3) % w, y = (i * 53.7) % h, r = 6 + (i % 18);
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      const hot = i % 3 === 0;
      rg.addColorStop(0, hot ? 'rgba(255,250,190,0.85)' : 'rgba(255,130,20,0.55)');
      rg.addColorStop(0.55, hot ? 'rgba(255,165,25,0.4)' : 'rgba(190,38,8,0.3)');
      rg.addColorStop(1, 'rgba(180,30,5,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // sunspot kecil untuk detail buku sains
    for (let i = 0; i < 9; i++) {
      const x = (i * 131 + 40) % w, y = 45 + ((i * 67) % (h - 90)), r = 4 + (i % 5);
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
      rg.addColorStop(0, 'rgba(95,18,4,0.65)');
      rg.addColorStop(0.5, 'rgba(200,55,10,0.25)');
      rg.addColorStop(1, 'rgba(255,150,20,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill();
    }
  });
  sun.wrapS = THREE.RepeatWrapping;

  // 4. Tekstur Bumi (laut biru + benua hijau-pasir + awan tipis)
  const earth = makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#184e8c';
    ctx.fillRect(0, 0, w, h);
    const blobs = [
      [45, 42, 26, 18, '#3f8f5b'], [72, 68, 22, 24, '#4c9a63'],
      [140, 38, 34, 20, '#4a9358'], [170, 74, 24, 16, '#8da865'],
      [215, 50, 22, 22, '#3d8755'], [115, 92, 20, 12, '#6d9b60'],
    ];
    for (const [x, y, rx, ry, col] of blobs) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2); ctx.fill();
    }
    // awan putih lembut
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath(); ctx.ellipse((i * 43) % w, (i * 19) % h, 14 + (i % 10), 4, 0, 0, Math.PI * 2); ctx.fill();
    }
  });
  earth.wrapS = THREE.RepeatWrapping;

  // 5. Tekstur planet berbatu dalam (Mars/Merkurius hangat)
  const rocky = makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#b95c38';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(235,165,120,0.28)' : 'rgba(90,34,18,0.28)';
      ctx.beginPath(); ctx.arc((i * 57) % w, (i * 31) % h, 4 + (i % 12), 0, Math.PI * 2); ctx.fill();
    }
  });
  rocky.wrapS = THREE.RepeatWrapping;

  cache = { saturn, saturnRing, sun, earth, rocky };
  return cache;
}
