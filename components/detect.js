// Deteksi di browser: wajah (ML, MediaPipe BlazeFace) + analisis teks nyata (transisi garis horizontal kontras tinggi).
export const TH = {
  text: 0.16,         // minimal fraksi sel tengah yang punya pola garis teks kontras tinggi
  sharp: 42,          // minimal ketajaman (varian Laplacian)
  dark: 38,           // minimal kecerahan rata-rata (0-255)
  faceArea: 0.028,    // wajah sekecil 2.8% frame langsung memblokir auto-scan
  faceOverride: 0.52, // hanya teks soal sangat penuh & padat di tengah yang boleh mengabaikan wajah di belakang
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
      minDetectionConfidence: 0.42,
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
  if (!ctx || !video?.videoWidth) return { text: 0, sharp: 0, light: 0 };
  ctx.drawImage(video, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }

  // Fokus area dalam bingkai (margin 10% tepi diabaikan)
  const x0 = Math.floor(W * 0.1), x1 = Math.floor(W * 0.9);
  const y0 = Math.floor(H * 0.1), y1 = Math.floor(H * 0.9);
  const rw = x1 - x0, rh = y1 - y0;
  const cw = rw / GX, ch = rh / GY;

  // Hitung kontras lokal & transisi stroke horizontal per sel (teks punya banyak transisi terang-gelap tajam, wajah/rambut tidak)
  const cellMin = new Float32Array(GX * GY).fill(255);
  const cellMax = new Float32Array(GX * GY).fill(0);
  const cellTrans = new Uint16Array(GX * GY);

  let lapSum = 0, lapSq = 0, n = 0, lum = 0;
  for (let y = y0; y < y1; y++) {
    const cy = Math.min(GY - 1, ((y - y0) / ch) | 0);
    for (let x = x0; x < x1; x++) {
      const i = y * W + x, g = gray[i];
      lum += g;
      const cx = Math.min(GX - 1, ((x - x0) / cw) | 0);
      const c = cy * GX + cx;
      if (g < cellMin[c]) cellMin[c] = g;
      if (g > cellMax[c]) cellMax[c] = g;

      // Transisi stroke huruf tajam: perubahan kecerahan mendadak antar piksel berdekatan (horizontal)
      const dx = Math.abs(gray[i + 1] - gray[i - 1]);
      if (dx > 52) cellTrans[c]++;

      const lap = gray[i - 1] + gray[i + 1] + gray[i - W] + gray[i + W] - 4 * g;
      lapSum += lap; lapSq += lap * lap; n++;
    }
  }

  const cellPx = cw * ch;
  let texty = 0;
  for (let c = 0; c < GX * GY; c++) {
    const contrast = cellMax[c] - cellMin[c];
    const dens = cellTrans[c] / cellPx;
    // Sel teks nyata: kontras cukup tinggi (> 68) DAN kepadatan stroke huruf wajar (0.045..0.48)
    if (contrast > 68 && dens > 0.045 && dens < 0.48) texty++;
  }

  const mean = lapSum / Math.max(1, n);
  return {
    text: texty / (GX * GY),
    sharp: lapSq / Math.max(1, n) - mean * mean,
    light: lum / Math.max(1, n),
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

export function faceRatio(det, video) {
  const res = det.detectForVideo(video, performance.now());
  let max = 0;
  for (const f of res.detections || []) {
    const b = f.boundingBox; if (!b) continue;
    max = Math.max(max, (b.width * b.height) / (video.videoWidth * video.videoHeight));
  }
  return max;
}
