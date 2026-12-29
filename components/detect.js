// Deteksi di browser (khusus area dalam bingkai / Center Crop ROI):
// 1. Wajah: MediaPipe BlazeFace dijalankan HANYA pada potongan tengah bingkai (ROI).
//    Blokir hanya jika luas wajah > 25% area bingkai DAN titik tengah wajah berada di dalam bingkai.
// 2. Soal tajam: menghitung baris dengan >= 4 transisi stroke huruf tajam pada latar terang.
export const TH = {
  text: 0.14,         // minimal fraksi sel tengah yang berisi baris huruf nyata
  sharp: 58,          // minimal ketajaman (varian Laplacian)
  dark: 42,           // minimal kecerahan rata-rata
  faceArea: 0.25,     // blokir HANYA jika luas wajah > 25% dari area bingkai (ROI)
  skinCenter: 0.42,   // cadangan kulit tinggi (>42% ROI tanpa teks) agar tangan/pipi pinggir tidak memblokir
  faceOverride: 0.35, // jika teks soal jelas di dalam bingkai, wajah di belakang tetap diabaikan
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
      minDetectionConfidence: 0.5,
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

// Canvas khusus Center Crop ROI (area 10%..90% bingkai kamera) untuk deteksi wajah
const ROI_W = 320, ROI_H = 240;
const roiCv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
let roiCtx = null;
if (roiCv) { roiCv.width = ROI_W; roiCv.height = ROI_H; roiCtx = roiCv.getContext('2d', { willReadFrequently: true }); }

export function analyzeFrame(video) {
  if (!ctx || !video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return { text: 0, sharp: 0, light: 0, skin: 0 };
  }
  ctx.drawImage(video, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;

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
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        centerPx++;
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && gray[p] > 55) skinPx++;
      }
    }
  }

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

          const diff = gray[i + 1] - gray[i - 1];
          if (diff > 34 && dir !== 1) { transitions++; dir = 1; }
          else if (diff < -34 && dir !== -1) { transitions++; dir = -1; }

          const lap = gray[i - 1] + gray[i + 1] + gray[i - W] + gray[i + W] - 4 * g;
          lapSum += lap; lapSq += lap * lap; lapN++;
        }
        if (transitions >= 4) strokeRows++;
      }

      const contrast = cMax - cMin;
      const rowRatio = strokeRows / Math.max(1, sy1 - sy0);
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
  if (!tctx || !video || video.readyState < 2 || !video.videoWidth) return new Uint8ClampedArray(48 * 36 * 4);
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
  if (!det || !roiCtx || !video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return 0;
  // Potong (Center Crop) HANYA ke area dalam bingkai (margin 10% tepi diabaikan)
  const sx = video.videoWidth * 0.1;
  const sy = video.videoHeight * 0.1;
  const sw = video.videoWidth * 0.8;
  const sh = video.videoHeight * 0.8;
  roiCtx.drawImage(video, sx, sy, sw, sh, 0, 0, ROI_W, ROI_H);

  const now = Math.max(performance.now(), lastVideoTs + 1);
  lastVideoTs = now;
  const res = det.detectForVideo(roiCv, now);
  let max = 0;
  for (const f of res.detections || []) {
    const b = f.boundingBox;
    if (!b || !b.width || !b.height) continue;
    const cx = (b.originX + b.width / 2) / ROI_W;
    const cy = (b.originY + b.height / 2) / ROI_H;
    // Hanya hitung jika titik tengah wajah berada di dalam area bingkai (bukan di pinggir)
    if (cx < 0.15 || cx > 0.85 || cy < 0.15 || cy > 0.85) continue;
    const ratio = (b.width * b.height) / (ROI_W * ROI_H);
    if (ratio > max) max = ratio;
  }
  return max;
}
