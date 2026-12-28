import { Fraunces, Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const serif = Fraunces({ subsets: ['latin'], variable: '--serif', axes: ['opsz'] });
const sans = Geist({ subsets: ['latin'], variable: '--sans' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--mono' });

export const metadata = {
  title: 'PindaiUTBK by Arva — AI Scan Soal & Pembahasan Instan',
  description: 'PindaiUTBK by Arva: website AI penjawab soal UTBK, matematika, sains, dan tugas lewat kamera auto-scan, upload PDF/foto, URL website, dan chatbot interaktif dengan tampilan 3D kosmik.',
  authors: [{ name: 'Arva' }],
  creator: 'Arva',
  keywords: ['PindaiUTBK', 'PindaiUTBK by Arva', 'AI jawab soal', 'scan soal UTBK', 'pembahasan soal AI', 'Arva'],
  openGraph: {
    title: 'PindaiUTBK by Arva — AI Scan Soal & Pembahasan Instan',
    description: 'Tunjukkan soal ke kamera, unggah PDF/foto, atau tempel URL — AI langsung membahas lengkap dengan rumus LaTeX. Dibuat oleh Arva.',
    siteName: 'PindaiUTBK by Arva',
    type: 'website',
  },
};

const themeScript = `(function(){var t=localStorage.theme;if(t==='dark')t='saturn';if(t==='light')t='sun';if(t!=='saturn'&&t!=='sun'&&t!=='orbit'){t=matchMedia('(prefers-color-scheme: dark)').matches?'saturn':'sun';}document.documentElement.dataset.theme=t;})()`;

export default function RootLayout({ children }) {
  return (
    <html lang="id" data-theme="saturn" suppressHydrationWarning className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
