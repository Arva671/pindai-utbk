import { checkRateLimit, getClientIp } from '../../../lib/rateLimit';

export const maxDuration = 120;

const SYSTEM = `Kamu adalah tutor AI interaktif Pindai yang ramah, cerdas, dan ringkas untuk siswa Indonesia.
Jawab pertanyaan pengguna dalam bahasa Indonesia menggunakan Markdown dan LaTeX ($...$ untuk inline, $$...$$ untuk blok).
Jika pengguna bertanya lanjutan tentang soal yang sebelumnya dibahas, rujuk konteks pembahasan tersebut secara langsung.
Jika pengguna meminta cara saja tanpa jawaban akhir, patuhi sepenuhnya.`;

const CHAINS = {
  cepat: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'],
  teliti: ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.1-pro-preview', 'gemini-3.5-flash-lite'],
};

const err = (status, error) => Response.json({ error }, { status });

export async function POST(req) {
  const rl = checkRateLimit(`chat:${getClientIp(req)}`, 25, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: `Terlalu banyak pesan dalam 1 menit. Tunggu ${rl.retrySec} detik lalu kirim lagi.` },
      { status: 429, headers: { 'Retry-After': String(rl.retrySec) } },
    );
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'ISI_API_KEY_KAMU') return err(500, 'GEMINI_API_KEY belum diisi di file .env');

  const { messages = [], context = '', mode = 'cepat' } = await req.json().catch(() => ({}));
  if (!Array.isArray(messages) || !messages.length) return err(400, 'Pesan tidak boleh kosong.');

  const contents = [];
  if (context && String(context).trim()) {
    contents.push({ role: 'user', parts: [{ text: 'Konteks soal & pembahasan terakhir yang sedang dibahas:\n\n' + String(context).slice(0, 6000) }] });
    contents.push({ role: 'model', parts: [{ text: 'Baik, saya paham konteks soal tersebut. Silakan tanyakan bagian mana yang ingin dibahas lebih lanjut.' }] });
  }
  for (const m of messages.slice(-12)) {
    const text = String(m.text || '').trim().slice(0, 3000);
    if (!text) continue;
    contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text }] });
  }
  if (!contents.length) return err(400, 'Pesan tidak valid.');

  const payload = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents,
    generationConfig: { temperature: 0.25, thinkingConfig: { thinkingLevel: mode === 'teliti' ? 'medium' : 'low' } },
  };
  const noThink = { ...payload, generationConfig: { temperature: 0.25 } };

  const models = [...new Set([...(CHAINS[mode] || CHAINS.cepat), process.env.GEMINI_MODEL].filter(Boolean))];
  let lastStatus = 502, lastErr = 'Gagal menghubungi AI.';

  const call = (model, body) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
    signal: req.signal,
  });

  const extractLine = line => {
    if (!line.startsWith('data:')) return { text: '', done: false };
    try {
      const j = JSON.parse(line.slice(5));
      const c = j.candidates?.[0];
      const text = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      return { text, done: Boolean(c?.finishReason) };
    } catch { return { text: '', done: false }; }
  };

  for (const model of models) {
    try {
      let r = await call(model, payload);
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
      if (e.name === 'AbortError') return err(499, 'Dibatalkan.');
      lastErr = 'Gagal menghubungi AI: ' + e.message;
    }
  }
  return err(lastStatus, lastErr);
}
