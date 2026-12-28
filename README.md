# PindaiUTBK — by Arva

**PindaiUTBK** adalah aplikasi web AI penjawab & pembahas soal UTBK, matematika, sains, dan tugas sekolah secara cepat dan interaktif, dilengkapi visualisasi 3D kosmik (Three.js / React Three Fiber), deteksi wajah anti-salah-scan (MediaPipe ML), pembaca PDF/URL, chatbot lanjutan, dan penyimpanan cloud Supabase.

## Fitur Utama
- **Scan Kamera & Auto-scan Pintar:** Mendeteksi wajah dengan MediaPipe BlazeFace langsung di browser agar wajah tidak ikut terscan, dan otomatis memotret saat tulisan soal tajam.
- **Upload PDF / Foto & Baca Soal dari URL:** Mendukung dokumen PDF tugas, gambar soal, maupun tautan halaman web.
- **Switch Panel `Kamera` ↔ `Lihat Soal`:** Beralih antara tampilan kamera 3D interaktif dan penampil soal/dokumen tersimpan.
- **Chatbot di Container Jawaban:** Tanyakan pembahasan lanjutan atau ketik soal langsung dengan dukungan rumus LaTeX (KaTeX).
- **3 Mode 3D Kosmik:** **Saturnus** (malam), **Matahari** (terang), dan **Tata Surya** (3 planet mengorbit dengan cahaya alami) yang berputar lebih cepat saat AI berpikir, plus mode **✦ Lihat Kosmos** layar penuh.
- **Riwayat Terpisah & 100% Privat:** Riwayat **Jawaban** dan **Eror** dipisahkan dan hanya disimpan secara lokal di perangkat masing-masing pengguna (tidak dikirim ke server/database).

## Tech Stack
- **Frontend:** Next.js 15 (App Router), React 19, Three.js, `@react-three/fiber`, `@react-three/drei`, KaTeX, `react-markdown`
- **AI & Computer Vision:** Gemini API (streaming), MediaPipe Tasks Vision (BlazeFace)
- **Database:** Supabase (Postgres + Row Level Security)

## Menjalankan Lokal
```bash
npm install --legacy-peer-deps
```
Salin `.env.example` menjadi `.env` lalu isi:
```env
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.5-flash
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```
Jalankan `supabase/schema.sql` di Supabase SQL Editor, lalu:
```bash
npm run dev
```

---
Dibuat oleh **Arva** (`@arva671`).
