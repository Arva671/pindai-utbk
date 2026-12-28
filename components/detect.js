// Deteksi di browser:
// 1. Wajah: MediaPipe BlazeFace (ML) + cadangan deteksi warna kulit YCbCr di area tengah.
// 2. Soal tajam: menghitung baris yang punya >= 4 transisi stroke huruf tajam (terang-gelap-terang-gelap)
//    pada latar terang — rambut/wajah/baju hanya punya 1-2 tepi sehingga tidak pernah salah dianggap soal.
export const TH = {
  text: 0.14,         // minimal fraksi sel tengah yang berisi baris huruf nyata
  sharp: 58,          // minimal ketajaman (varian Laplacian) agar tidak menjepret soal buram
  dark: 42,           // minimal kecerahan rata-rata
  faceArea: 0.025,    // wajah sekecil 2.5% frame langsung memblokir auto-scan
  skinCenter: 0.16,   // cadangan: >16% piksel warna kulit di tengah frame tanpa teks padat -> blokir
  faceOverride: 0.42, // hanya jika teks soal sangat padat & jelas di tengah, wajah di belakang HP diabaikan
};

let detectorPromise = null;
export function loadFaceDetector() {
  if (detectorPromise) return detectorPromise;
  detectorPromise = (async () => {
    const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks('/mediapipe');
    const make = delegate => FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/face.tflite', delegate },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.35,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })().catch(e => { detectorPromise = null; throw e; });
  return detectorPromise;
}

const W = 400, H = 300, GX = 10, GY = 8;
const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
let ctx = null;
if (cv) { cv.width = W; cv.height = H; ctx = cv.getContext('2d', { willReadFrequently: true }); }
const gray = new Float32Array(W * H);

export function analyzeFrame(video) {
  if (!ctx || !video?.videoWidth) return { text: 0, sharp: 0, light: 0, skin: 0 };
  ctx.drawImage(video, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;

  // Area tengah (margin 10% tepi diabaikan)
  const x0 = Math.floor(W * 0.1), x1 = Math.floor(W * 0.9);
  const y0 = Math.floor(H * 0.1), y1 = Math.floor(H * 0.9);
  const rw = x1 - x0, rh = y1 - y0;
  const cw = rw / GX, ch = rh / GY;

  let skinPx = 0, centerPx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, i = p * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      gray[p] = 0.299 * r + 0.587 * g + 0.114 * b;
      // Cek warna kulit (YCbCr) di area tengah sebagai pengaman tambahan anti-wajah
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        centerPx++;
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && gray[p] > 55) skinPx++;
      }
    }
  }

  // Analisis tiap sel: cari baris yang punya >= 4 transisi stroke huruf (teks cetak/layar HP)
  let textyCells = 0, lapSum = 0, lapSq = 0, lapN = 0, lum = 0;
  for (let cy = 0; cy < GY; cy++) {
    const sy0 = Math.floor(y0 + cy * ch), sy1 = Math.floor(y0 + (cy + 1) * ch);
    for (let cx = 0; cx < GX; cx++) {
      const sx0 = Math.floor(x0 + cx * cw), sx1 = Math.floor(x0 + (cx + 1) * cw);
      let cMin = 255, cMax = 0, strokeRows = 0;

      for (let y = sy0; y < sy1; y++) {
        let transitions = 0, dir = 0;
        for (let x = sx0; x < sx1; x++) {
          const i = y * W + x, g = gray[i];
          lum += g;
          if (g < cMin) cMin = g;
          if (g > cMax) cMax = g;

          // Hitung perubahan arah kecerahan tajam (stroke huruf hitam-putih-hitam)
          const diff = gray[i + 1] - gray[i - 1];
          if (diff > 34 && dir !== 1) { transitions++; dir = 1; }
          else if (diff < -34 && dir !== -1) { transitions++; dir = -1; }

          const lap = gray[i - 1] + gray[i + 1] + gray[i - W] + gray[i + W] - 4 * g;
          lapSum += lap; lapSq += lap * lap; lapN++;
        }
        // Baris huruf nyata minimal punya 4 transisi terang<->gelap dalam 1 sel (lebar 32px)
        if (transitions >= 4) strokeRows++;
      }

      const contrast = cMax - cMin;
      const rowRatio = strokeRows / Math.max(1, sy1 - sy0);
      // Sel teks valid: latar terang (cMax > 130), kontras jelas (> 62), dan minimal 18% barisnya berupa baris huruf
      if (cMax > 130 && contrast > 62 && rowRatio >= 0.18) textyCells++;
    }
  }

  const mean = lapSum / Math.max(1, lapN);
  return {
    text: textyCells / (GX * GY),
    sharp: lapSq / Math.max(1, lapN) - mean * mean,
    light: lum / Math.max(1, lapN),
    skin: skinPx / Math.max(1, centerPx),
  };
}

const tiny = typeof document !== 'undefined' ? document.createElement('canvas') : null;
let tctx = null;
if (tiny) { tiny.width = 48; tiny.height = 36; tctx = tiny.getContext('2d', { willReadFrequently: true }); }
export function signature(video) {
  if (!tctx || !video?.videoWidth) return new Uint8ClampedArray(48 * 36 * 4);
  tctx.drawImage(video, 0, 0, 48, 36);
  return new Uint8ClampedArray(tctx.getImageData(0, 0, 48, 36).data);
}
export function sigDiff(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]);
  return s / (a.length / 4);
}

let lastVideoTs = 0;
export function faceRatio(det, video) {
  const now = Math.max(performance.now(), lastVideoTs + 1);
  lastVideoTs = now;
  const res = det.detectForVideo(video, now);
  let max = 0;
  for (const f of res.detections || []) {
    const b = f.boundingBox; if (!b) continue;
    max = Math.max(max, (b.width * b.height) / (video.videoWidth * video.videoHeight));
  }
  return max;
}
