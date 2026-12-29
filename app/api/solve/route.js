import { checkRateLimit, getClientIp } from '../../../lib/rateLimit';

export const maxDuration = 120;

const SYSTEM = `Kamu adalah tutor ahli UTBK & lintas mata pelajaran (Penalaran Matematika, Literasi, Fisika, Kimia, Biologi, Ekonomi, Bahasa, dll) untuk siswa Indonesia.
Sumber soal bisa berupa foto kamera, file gambar/PDF tugas, teks dari halaman website, atau teks soal langsung.

ATURAN PRIORITAS TINGGI:
1. CATATAN PENGGUNA WAJIB DIPATUHI: Jika pengguna menulis "Catatan" khusus (misalnya "caranya aja", "jelaskan dari dasar", "beri soal mirip", "jawab nomor 2 saja"), IKUTI instruksi catatan tersebut sepenuhnya — catatan pengguna mengalahkan format bawaan.
2. DILARANG MENEBAK / MENGARANG (ANTI-HALUSINASI): Jika gambar soal terpotong, kurang lengkap (ada angka, kalimat, pertanyaan, atau data penting yang hilang), atau tulisan terlalu buram sehingga tidak bisa dibaca pasti, JANGAN menebak jawaban. Langsung tulis di baris pertama:
   **Soal kurang lengkap / kurang jelas**
   Lalu jelaskan singkat (1–2 kalimat) bagian mana yang terpotong/buram dan sarankan langkah perbaikan (mis. dekatkan kamera atau tambah cahaya).
3. GAMBAR TERBALIK / MIRROR: Jika foto dari webcam tampak terbalik kiri-kanan (mirror) atau sedikit miring, bayangkan dibalik ke posisi normal dan baca dengan teliti.

FORMAT BAKU UTBK (gunakan jika soal terbaca lengkap):
1. Jika input berupa gambar/PDF/URL, awali dengan blok transkripsi persis soalnya agar pengguna bisa memverifikasi hasil bacaan:
   [SOAL_TERBACA]
   (Transkripsikan teks soal, rumus dalam LaTeX, pilihan A–E, dan deskripsi singkat grafik/tabel jika ada)
   [/SOAL_TERBACA]
2. Setelah itu (atau di baris pertama jika input sudah berupa teks langsung):
   **Jawaban: ...** (untuk pilihan ganda tulis huruf + isinya — kecualikan jika catatan meminta "caranya aja").
3. **Konsep / Rumus:** sebutkan konsep atau rumus inti yang dipakai secara singkat.
4. **Langkah Penyelesaian:** uraikan langkah demi langkah secara runtut, jelas, dan sudah dicek ulang hitungannya.
5. **Trik Cepat / Pengecoh:** berikan trik singkat atau jelaskan jebakan umum/kenapa opsi lain salah.
- Gunakan Markdown dan LaTeX: $...$ untuk rumus inline dan $$...$$ untuk rumus blok.`;

const CHAINS = {
  cepat: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'],
  teliti: ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.1-pro-preview', 'gemini-3.5-flash-lite'],
};

const err = (status, error) => Response.json({ error }, { status });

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
  if (text.length < 25) throw new Error('Halaman tidak memuat teks soal yang bisa dibaca (mungkin butuh login atau dirender JS).');
  return text.slice(0, 14000);
}

export async function POST(req) {
  const rl = checkRateLimit(`solve:${getClientIp(req)}`, 12, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: `Batas scan sementara tercapai (maks. 12 scan/menit). Coba lagi dalam ${rl.retrySec} detik.` },
      { status: 429, headers: { 'Retry-After': String(rl.retrySec) } },
    );
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'ISI_API_KEY_KAMU') return err(500, 'GEMINI_API_KEY belum diisi di file .env');

  const body = await req.json().catch(() => ({}));
  const { image = '', file = '', url = '', text = '', note = '', mode = 'cepat' } = body;
  const cleanNote = String(note || '').trim().slice(0, 500);
  const noteBlock = cleanNote ? `\n\nINSTRUKSI KHUSUS PENGGUNA (WAJIB DIIKUTI): ${cleanNote}` : '';

  const parts = [];
  const dataUri = file || image;
  if (dataUri) {
    const m = dataUri.match(/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,(.+)$/s);
    if (!m) return err(400, 'Format file tidak didukung. Gunakan JPG, PNG, WEBP, atau PDF.');
    parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
    parts.push({
      text: (m[1] === 'application/pdf'
        ? 'Transkripsikan lalu jawab soal pada dokumen PDF tugas ini dengan jelas.'
        : 'Transkripsikan lalu jawab soal pada gambar ini jika soalnya lengkap dan terbaca jelas.') + noteBlock,
    });
  } else if (url) {
    try {
      const pageText = await fetchPageText(String(url).trim(), req.signal);
      parts.push({ text: `Berikut teks dari halaman web (${url}):\n\n${pageText}\n\nIdentifikasi soal yang ada pada halaman tersebut lalu jawab dengan jelas.${noteBlock}` });
    } catch (e) {
      return err(400, e.message || 'Gagal membaca URL.');
    }
  } else if (String(text || '').trim()) {
    parts.push({ text: `Jawab soal berikut secara runtut sesuai format UTBK:\n\n${String(text).trim().slice(0, 6000)}${noteBlock}` });
  } else {
    return err(400, 'Kirim gambar, file PDF, URL, atau teks soal.');
  }

  const base = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts }],
  };
  const withThink = { ...base, generationConfig: { temperature: 0.15, thinkingConfig: { thinkingLevel: mode === 'teliti' ? 'medium' : 'low' } } };
  const noThink = { ...base, generationConfig: { temperature: 0.15 } };

  const models = [...new Set([...(CHAINS[mode] || CHAINS.cepat), process.env.GEMINI_MODEL].filter(Boolean))];
  let lastStatus = 502, lastErr = 'Gagal menghubungi AI.';

  const call = (model, payload) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(payload),
    signal: req.signal,
  });

  const extractLine = line => {
    if (!line.startsWith('data:')) return { text: '', done: false };
    try {
      const j = JSON.parse(line.slice(5));
      const c = j.candidates?.[0];
      const t = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      return { text: t, done: Boolean(c?.finishReason) };
    } catch { return { text: '', done: false }; }
  };

  for (const model of models) {
    try {
      let r = await call(model, withThink);
      if (r.status === 400) r = await call(model, noThink);
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        lastStatus = r.status; lastErr = d.error?.message || 'Error dari AI.';
        if (![400, 404, 429, 500, 503].includes(r.status)) break;
        continue;
      }

      const enc = new TextEncoder(), dec = new TextDecoder();
      const reader = r.body.getReader();
      let buf = '';
      const stream = new ReadableStream({
        async pull(ctrl) {
          const { done, value } = await reader.read();
          if (done) {
            if (buf.trim()) {
              const tail = extractLine(buf.trim());
              if (tail.text) ctrl.enqueue(enc.encode(tail.text));
            }
            return ctrl.close();
          }
          buf += dec.decode(value, { stream: true });
          const lines = buf.split('\n'); buf = lines.pop();
          for (const l of lines) {
            const parsed = extractLine(l.trim());
            if (parsed.text) ctrl.enqueue(enc.encode(parsed.text));
            if (parsed.done) {
              reader.cancel().catch(() => {});
              return ctrl.close();
            }
          }
        },
        cancel() { reader.cancel().catch(() => {}); },
      });
      return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Model': model } });
    } catch (e) {
      if (e.name === 'AbortError') return err(499, 'Scan dibatalkan.');
      lastErr = 'Gagal menghubungi AI: ' + e.message;
    }
  }
  return err(lastStatus, lastErr);
}
