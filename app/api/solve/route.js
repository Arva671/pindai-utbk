import { checkRateLimit, getClientIp } from '../../../lib/rateLimit';

export const maxDuration = 120;

const OCR_SYSTEM = `Kamu adalah sistem OCR khusus soal UTBK. Transkrip seluruh teks, pilihan ganda (A-E), dan angka dari gambar secara akurat. Ubah semua rumus matematika, pecahan, akar, dan pangkat ke format LaTeX ($...$ untuk inline, $$...$$ untuk blok). Jika ada grafik, tabel, atau bangun datar/geometri, deskripsikan secara detail (titik koordinat, panjang sisi, sudut, label, dan hubungannya). Jika foto tampak terbalik kiri-kanan (mirror), bayangkan dibalik ke posisi normal lalu transkrip seperti biasa. Jika gambar terlalu buram/gelap/tidak memuat soal yang terbaca, balas singkat diawali [TIDAK_TERBACA] diikuti alasannya. JANGAN menjawab soalnya, cukup keluarkan hasil transkrip yang rapi dan lengkap.`;

const SOLVER_SYSTEM = `Kamu adalah tutor UTBK profesional yang sangat teliti (khususnya Penalaran Matematika, Pengetahuan Kuantitatif, dan Penalaran Umum). Kerjakan soal langkah demi langkah secara sistematis. Cek ulang setiap operasi hitung sebelum menyimpulkan.

Jika pengguna memberikan "Catatan Khusus" (misalnya "caranya aja tanpa jawaban", "jelaskan dari dasar", "beri soal mirip"), PATUHI catatan tersebut sebagai prioritas utama.
Jika teks soal jelas-jelas terpotong atau data penting hilang sehingga mustahil dihitung pasti, JANGAN menebak—tulis "**Soal kurang lengkap / kurang jelas**" dan sebutkan data yang kurang.

Format jawaban akhir dengan struktur baku:
1) **Konsep / Rumus yang Dipakai**
2) **Langkah Penyelesaian** (gunakan LaTeX $...$ dan $$...$$ untuk rumus)
3) **Cek Ulang Singkat**
4) **Jawaban Akhir** (sebutkan opsi A-E beserta isinya jika pilihan ganda)`;

const OCR_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.1-flash-lite'];
const SOLVER_MODEL = 'deepseek-v4.1-flash-1214';

const err = (status, error, extra = {}) => Response.json({ error, ...extra }, { status });

async function fetchPageText(rawUrl, signal) {
  let parsed;
  try { parsed = new URL(rawUrl); } catch { throw new Error('URL tidak valid.'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('URL harus diawali http:// atau https://');
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/i.test(parsed.hostname)) {
    throw new Error('URL lokal/privat tidak diizinkan.');
  }
  const r = await fetch(parsed.toString(), {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) PindaiUTBK/1.0' },
    signal,
  });
  if (!r.ok) throw new Error(`Gagal membuka URL (HTTP ${r.status}).`);
  const html = await r.text();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length < 25) throw new Error('Halaman tidak memuat teks soal yang bisa dibaca.');
  return text.slice(0, 12000);
}

/* ---- TAHAP 1: OCR / Vision dengan Gemini Flash ---- */
async function runGeminiOCR({ mimeType, base64Data, apiKey, signal }) {
  const payload = {
    systemInstruction: { parts: [{ text: OCR_SYSTEM }] },
    contents: [{
      role: 'user',
      parts: [
        { inline_data: { mime_type: mimeType, data: base64Data } },
        { text: mimeType === 'application/pdf' ? 'Transkripsikan seluruh soal pada PDF ini.' : 'Transkripsikan soal pada gambar ini secara lengkap dan akurat.' },
      ],
    }],
    generationConfig: { temperature: 0.1 },
  };

  let lastStatus = 502, lastErr = 'Gagal membaca gambar dengan Gemini Vision.';
  for (const model of OCR_MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(payload),
        signal,
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok) {
        const text = (data.candidates?.[0]?.content?.parts || [])
          .filter(p => !p.thought)
          .map(p => p.text || '')
          .join('')
          .trim();
        if (text) return { text, model };
        lastErr = 'Gemini tidak menghasilkan teks transkrip. Coba foto lebih dekat dan terang.';
        continue;
      }
      lastStatus = r.status;
      lastErr = r.status === 429
        ? 'Batas baca gambar Gemini sedang penuh — tunggu beberapa detik lalu coba lagi.'
        : (data.error?.message || `Gagal membaca gambar (HTTP ${r.status}).`);
      if (![400, 404, 429, 500, 503].includes(r.status)) break;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      lastErr = 'Koneksi ke Gemini Vision terganggu: ' + e.message;
    }
  }
  const e = new Error(lastErr);
  e.status = lastStatus;
  throw e;
}

/* ---- TAHAP 2: Reasoning & Pembahasan UTBK dengan DeepSeek via The Store ---- */
async function runDeepSeekSolver({ extractedText, note, baseUrl, apiKey, signal }) {
  const userContent = note
    ? `Berikut soal yang harus dibahas:\n\n${extractedText}\n\nCATATAN KHUSUS PENGGUNA (WAJIB DIIKUTI): ${note}`
    : `Berikut soal yang harus dibahas:\n\n${extractedText}`;

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: SOLVER_MODEL,
      messages: [
        { role: 'system', content: SOLVER_SYSTEM },
        { role: 'user', content: userContent },
      ],
      temperature: 0.15,
    }),
    signal,
  });

  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    let msg = data.error?.message || `Gagal memproses jawaban di DeepSeek (HTTP ${r.status}).`;
    if (r.status === 429) msg = 'Batas kuota DeepSeek (20 RPM trial) sedang penuh — tunggu beberapa detik lalu coba lagi.';
    else if (r.status >= 500) msg = 'Server DeepSeek sedang sibuk — coba lagi sebentar ya.';
    const e = new Error(msg);
    e.status = r.status;
    throw e;
  }

  const solution = String(data.choices?.[0]?.message?.content || '').trim();
  if (!solution) {
    const e = new Error('DeepSeek tidak mengembalikan jawaban. Silakan coba lagi.');
    e.status = 502;
    throw e;
  }
  return { solution, model: data.model || SOLVER_MODEL };
}

/* ---- Parse input JSON atau FormData ---- */
async function parseRequest(req) {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    const note = String(fd.get('note') || '').trim().slice(0, 500);
    const url = String(fd.get('url') || '').trim();
    const text = String(fd.get('text') || '').trim();
    const uploaded = fd.get('image') || fd.get('file');
    let dataUri = '';
    if (uploaded && typeof uploaded === 'object' && 'arrayBuffer' in uploaded) {
      const buf = Buffer.from(await uploaded.arrayBuffer());
      const mime = uploaded.type || 'image/jpeg';
      dataUri = `data:${mime};base64,${buf.toString('base64')}`;
    } else if (typeof uploaded === 'string') {
      dataUri = uploaded;
    }
    return { dataUri, url, text, note };
  }
  const body = await req.json().catch(() => ({}));
  return {
    dataUri: body.file || body.image || '',
    url: String(body.url || '').trim(),
    text: String(body.text || '').trim(),
    note: String(body.note || '').trim().slice(0, 500),
  };
}

export async function POST(req) {
  const rl = checkRateLimit(`solve:${getClientIp(req)}`, 12, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: `Batas scan sementara tercapai (maks. 12 scan/menit). Coba lagi dalam ${rl.retrySec} detik.` },
      { status: 429, headers: { 'Retry-After': String(rl.retrySec) } },
    );
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  const theStoreKey = process.env.THESTORE_API_KEY;
  const theStoreUrl = process.env.THESTORE_BASE_URL || 'https://trial.thestore.cloud/v1';

  if (!theStoreKey) return err(500, 'THESTORE_API_KEY belum dikonfigurasi di server (.env.local / Vercel Env).');

  let parsed;
  try {
    parsed = await parseRequest(req);
  } catch {
    return err(400, 'Format request tidak valid.');
  }

  const { dataUri, url, text, note } = parsed;
  let extractedText = '';
  let ocrModel = null;

  try {
    // TAHAP 1: Ekstraksi teks soal
    if (dataUri) {
      if (!geminiKey || geminiKey === 'ISI_API_KEY_KAMU') {
        return err(500, 'GEMINI_API_KEY belum dikonfigurasi di server.');
      }
      const m = dataUri.match(/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,(.+)$/s);
      if (!m) return err(400, 'Format file tidak didukung. Gunakan JPG, PNG, WEBP, atau PDF.');
      const ocr = await runGeminiOCR({ mimeType: m[1], base64Data: m[2], apiKey: geminiKey, signal: req.signal });
      extractedText = ocr.text;
      ocrModel = ocr.model;

      if (/^\[TIDAK_TERBACA\]/i.test(extractedText)) {
        const reason = extractedText.replace(/^\[TIDAK_TERBACA\]\s*/i, '').trim() || 'Gambar terlalu buram atau tidak memuat soal.';
        return Response.json({
          extractedText: '',
          solution: `**Soal kurang lengkap / kurang jelas**\n\n${reason}\n\nCoba dekatkan kamera, pastikan pencahayaan cukup, lalu scan ulang.`,
          models: { ocr: ocrModel, solver: null },
        });
      }
    } else if (url) {
      extractedText = await fetchPageText(url, req.signal);
    } else if (text) {
      extractedText = text.slice(0, 6000);
    } else {
      return err(400, 'Kirim gambar, file PDF, URL, atau teks soal.');
    }

    // TAHAP 2: Jawab & Bahas Soal via DeepSeek (The Store)
    const { solution, model: solverModel } = await runDeepSeekSolver({
      extractedText,
      note,
      baseUrl: theStoreUrl,
      apiKey: theStoreKey,
      signal: req.signal,
    });

    return Response.json({
      extractedText,
      solution,
      models: { ocr: ocrModel, solver: solverModel },
    });
  } catch (e) {
    if (e.name === 'AbortError') return err(499, 'Scan dibatalkan.');
    return err(e.status || 502, e.message || 'Terjadi kendala saat memproses soal.', extractedText ? { extractedText } : {});
  }
}
