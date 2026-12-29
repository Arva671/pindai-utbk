import Link from 'next/link';

export const metadata = {
  title: 'Ketentuan Layanan — PindaiUTBK by Arva',
  description: 'Ketentuan penggunaan aplikasi PindaiUTBK by Arva.',
};

export default function TermsPage() {
  return (
    <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 20px 60px', lineHeight: 1.75 }}>
      <p style={{ marginBottom: 18 }}>
        <Link href="/" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>← Kembali ke PindaiUTBK</Link>
      </p>
      <h1 className="serif" style={{ fontSize: 34, marginBottom: 8 }}>Ketentuan Layanan</h1>
      <p style={{ color: 'var(--muted)', marginBottom: 24 }}>Terakhir diperbarui: Desember 2026 · PindaiUTBK by Arva</p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>1. Tujuan Penggunaan</h2>
      <p>
        PindaiUTBK disediakan gratis sebagai alat bantu belajar mandiri untuk persiapan UTBK dan pemahaman konsep pelajaran. Pengguna bertanggung jawab untuk tetap memverifikasi jawaban AI dan menggunakannya secara etis.
      </p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>2. Batas Penggunaan Wajar</h2>
      <p>
        Demi menjaga kelancaran layanan bagi semua pelajar, sistem menerapkan pembatasan kecepatan permintaan (<em>rate limiting</em>) agar kuota API tetap tersedia secara adil.
      </p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>3. Ketersediaan Layanan</h2>
      <p>
        Layanan disediakan sebagaimana adanya (<em>as-is</em>) tanpa jaminan ketersediaan 100%. Pengembang dapat memperbarui fitur atau ketentuan sewaktu-waktu demi peningkatan kualitas belajar.
      </p>

      <h2 style={{ fontSize: 18, margin: '22px 0 8px' }}>4. Kontak</h2>
      <p>
        Pertanyaan terkait layanan dapat dikirim ke{' '}
        <a href="mailto:arvasetiawan59@gmail.com" style={{ color: 'var(--accent)' }}>arvasetiawan59@gmail.com</a>.
      </p>
    </main>
  );
}
