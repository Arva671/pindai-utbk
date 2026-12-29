import Link from 'next/link';

export const metadata = {
  title: 'Kebijakan Privasi — PindaiUTBK by Arva',
  description: 'Kebijakan privasi aplikasi PindaiUTBK by Arva.',
};

export default function PrivacyPage() {
  return (
    <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 20px 60px', lineHeight: 1.75 }}>
      <p style={{ marginBottom: 18 }}>
        <Link href="/" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>← Kembali ke PindaiUTBK</Link>
      </p>
      <h1 className="serif" style={{ fontSize: 34, marginBottom: 8 }}>Kebijakan Privasi</h1>
      <p style={{ color: 'var(--muted)', marginBottom: 24 }}>Terakhir diperbarui: Desember 2026 · PindaiUTBK by Arva</p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>1. Data yang Diproses</h2>
      <p>
        PindaiUTBK memproses gambar soal, file PDF, URL, atau teks yang kamu kirim secara aktif hanya untuk menghasilkan pembahasan soal menggunakan layanan AI.
      </p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>2. Penyimpanan Riwayat &amp; Privasi</h2>
      <p>
        Tanpa login, seluruh riwayat soal dan chat hanya disimpan secara lokal di browser perangkatmu sendiri (<code>localStorage</code>) dan tidak pernah disimpan di server kami.
        Jika kamu memilih login opsional menggunakan Google atau Email melalui Supabase Auth, riwayat soalmu disimpan dengan perlindungan <em>Row Level Security (RLS)</em> ketat sehingga hanya akunmu yang dapat membaca atau menghapus datamu sendiri.
      </p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>3. Statistik Anonim</h2>
      <p>
        Kami hanya mencatat angka penghitung anonim jumlah total soal yang berhasil dibantu, tanpa menyimpan identitas pengguna, foto soal, maupun isi percakapan di dalamnya.
      </p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>4. Kontak</h2>
      <p>
        Jika ada pertanyaan mengenai privasi atau penghapusan data akun, hubungi pengembang di{' '}
        <a href="mailto:arvasetiawan59@gmail.com" style={{ color: 'var(--accent)' }}>arvasetiawan59@gmail.com</a>.
      </p>
    </main>
  );
}
