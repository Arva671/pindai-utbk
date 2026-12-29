'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { TH, analyzeFrame, faceRatio, loadFaceDetector, sigDiff, signature } from './detect';
import CropModal from './CropModal';
import {
  clearUserScansByStatus, consumeOAuthHash, fetchUserScans, getTotalSolved, incrementSolved,
  isSupabaseConfigured, saveUserScan, signInWithEmail, signInWithGoogle, signOutUser, signUpWithEmail, supabase, updateUserNickname, updateUserScanMessages,
} from '../lib/supabase';

const Scene = dynamic(() => import('./Scene'), { ssr: false });
const MiniOrb = dynamic(() => import('./MiniOrb'), { ssr: false });

const MODES = [
  { id: 'saturn', label: 'Saturnus', title: 'Mode Malam · Planet Saturnus 3D' },
  { id: 'sun', label: 'Matahari', title: 'Mode Terang · Matahari Panas 3D' },
  { id: 'orbit', label: 'Tata Surya', title: 'Mode Cahaya Alami · 3 Planet Mengorbit' },
];

const QUICK_CHIPS = [
  { label: 'Caranya aja', value: 'jangan kasih jawaban langsung, jelaskan langkah caranya saja' },
  { label: 'Jelaskan dari dasar', value: 'jelaskan konsepnya pelan-pelan dari dasar agar mudah dipahami' },
  { label: 'Beri soal mirip', value: 'setelah membahas, berikan 1 soal latihan mirip beserta kunci singkatnya' },
];

const SAMPLE_QUESTIONS = [
  {
    tag: 'Penalaran Matematika',
    title: 'Contoh UTBK · Penalaran Matematika',
    text: 'Diketahui fungsi kuadrat $f(x) = x^2 - 6x + 5$. Jika $x_1$ dan $x_2$ adalah akar-akar persamaan $f(x) = 0$ dengan $x_1 > x_2$, maka nilai dari $2x_1 - x_2$ adalah ...\nA. 5\nB. 7\nC. 9\nD. 11\nE. 13',
  },
  {
    tag: 'Literasi Bahasa',
    title: 'Contoh UTBK · Literasi Bahasa',
    text: 'Bacalah teks berikut:\n"Peningkatan suhu rata-rata permukaan laut sebesar 1°C dalam dua dekade terakhir memicu pemutihan terumbu karang secara luas di perairan tropis. Akibatnya, populasi ikan karang menurun hingga 35%, yang secara langsung menekan pendapatan nelayan tradisional di wilayah pesisir."\n\nBerdasarkan teks di atas, simpulan yang PALING TEPAT adalah ...\nA. Nelayan tradisional menjadi penyebab utama rusaknya terumbu karang.\nB. Kenaikan suhu laut berdampak berantai terhadap ekosistem karang dan ekonomi pesisir.\nC. Semua spesies ikan di laut tropis akan punah dalam dua dekade mendatang.\nD. Pemutihan terumbu karang hanya terjadi di luar perairan tropis.\nE. Pendapatan nelayan meningkat seiring kenaikan suhu laut.',
  },
];

const ETA_DEFAULT = { cepat: 4.5, teliti: 11 };
const readEta = m => { try { const a = JSON.parse(localStorage['eta_' + m] || '[]'); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : ETA_DEFAULT[m]; } catch { return ETA_DEFAULT[m]; } };
const pushEta = (m, s) => { try { const a = JSON.parse(localStorage['eta_' + m] || '[]'); a.push(s); localStorage['eta_' + m] = JSON.stringify(a.slice(-5)); } catch {} };
const readHist = () => { try { return JSON.parse(localStorage.hist || '[]'); } catch { return []; } };
const makeId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `h_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
const histKey = x => x.id || x.t;
const isIncompleteAns = s => /soal kurang lengkap|kurang jelas/i.test(String(s || '').slice(0, 160));
const histType = x => x.type || (x.err || isIncompleteAns(x.ans) ? 'error' : 'answer');

const readFavs = () => { try { return new Set(JSON.parse(localStorage.pindai_favs || '[]')); } catch { return new Set(); } };
const writeFavs = set => { try { localStorage.pindai_favs = JSON.stringify([...set].slice(-100)); } catch {} };

function getTimeGreeting() {
  const h = new Date().getHours();
  if (h >= 4 && h < 11) return 'Selamat pagi';
  if (h >= 11 && h < 15) return 'Selamat siang';
  if (h >= 15 && h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function defaultNickname(u) {
  if (!u) return '';
  if (u.user_metadata?.nickname) return String(u.user_metadata.nickname).trim();
  const raw = u.user_metadata?.full_name || u.user_metadata?.name || (u.email || '').split('@')[0] || '';
  const first = String(raw).trim().split(/\s+/)[0] || '';
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : '';
}

function makeSmartTitle(ans, fallback = 'Soal') {
  const s = String(ans || '');
  const mSoal = s.match(/\[SOAL_TERBACA\]([\s\S]*?)\[\/SOAL_TERBACA\]/i);
  const src = mSoal ? mSoal[1] : s.replace(/^\*\*Jawaban[\s\S]*?(?:\n|$)/i, '');
  const line = src
    .split('\n')
    .map(l => l.replace(/[*#>`_~[\]$\\]/g, '').replace(/^(Konsep\s*\/\s*Rumus|Langkah Penyelesaian|Pembahasan|Soal|Diketahui)\s*:\s*/i, '').trim())
    .find(l => l.length >= 8);
  if (!line) return fallback;
  return line.length > 44 ? line.slice(0, 43).trim() + '…' : line;
}

const GENERIC_TITLES = /^(scan kamera|auto-jepret|auto-scan|soal tersimpan|koreksi soal)$/i;
function displayTitle(item) {
  if (item.title && !GENERIC_TITLES.test(item.title.trim())) return item.title;
  return makeSmartTitle(item.ans, item.title || 'Soal');
}

function normalizeMath(md) {
  return String(md || '')
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `$$${m}$$`)
    .replace(/\\\((.+?)\\\)/g, (_, m) => `$${m}$`);
}

function parseAnswer(raw) {
  let rest = String(raw || '').trim();
  let transcribed = '';
  const mSoal = rest.match(/\[SOAL_TERBACA\]([\s\S]*?)\[\/SOAL_TERBACA\]/i);
  if (mSoal) {
    transcribed = mSoal[1].trim();
    rest = rest.replace(mSoal[0], '').trim();
  } else if (/^\[SOAL_TERBACA\]/i.test(rest)) {
    transcribed = rest.replace(/^\[SOAL_TERBACA\]\s*/i, '');
    rest = '';
  }

  let finalAns = '';
  // Potong HANYA pada baris pertama yang diawali Jawaban: agar tidak pernah menarik Konsep / Rumus ke kotak emas
  const lines = rest.split('\n');
  const firstIdx = lines.findIndex(l => l.trim().length > 0);
  if (firstIdx !== -1) {
    const first = lines[firstIdx].trim();
    const mLine = first.match(/^(?:\*\*)?Jawaban\s*:\s*(.*)$/i);
    if (mLine) {
      let val = mLine[1].trim();
      // Bersihkan ** tak berpasangan di awal/akhir baris hasil format "**Jawaban:** B. ..." atau "**Jawaban: B. ...**"
      val = val.replace(/^\*+\s*/, '').replace(/\s*\*+$/, '').trim();
      // Jika masih ada tanda ** ganjil, hapus tanda ** liar agar tidak tampil mentah
      if (((val.match(/\*\*/g) || []).length % 2) !== 0) val = val.replace(/\*\*/g, '').trim();
      finalAns = val;
      rest = lines.slice(firstIdx + 1).join('\n').trim();
    }
  }
  return { transcribed, finalAns, body: rest };
}

function friendlyError(raw) {
  const m = String(raw || '');
  if (/429|batas scan|terlalu banyak|quota|resource_exhausted/i.test(m)) {
    return m.includes('detik') ? m : 'Batas scan sementara tercapai — tunggu beberapa detik lalu coba lagi.';
  }
  if (/503|unavailable|overloaded|sibuk/i.test(m)) return 'Server AI sedang sibuk — coba scan lagi sebentar ya.';
  if (/failed to fetch|network|econnreset|timeout/i.test(m)) return 'Koneksi internet terganggu — periksa jaringanmu lalu coba lagi.';
  if (/gambar tidak valid|format file/i.test(m)) return 'Format gambar/file belum didukung — gunakan JPG, PNG, WEBP, atau PDF.';
  return m || 'Terjadi kendala saat memproses soal. Coba foto ulang lebih dekat & terang.';
}

export default function App() {
  const [theme, setTheme] = useState('saturn');
  const [camHidden, setCamHidden] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [leftTab, setLeftTab] = useState('camera'); // 'camera' | 'doc'
  const [activeDoc, setActiveDoc] = useState(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [cropDraft, setCropDraft] = useState(null); // { src, sourceType, title }

  const [status, setStatus] = useState('idle'); // idle | scanning | streaming | done | error
  const [live, setLive] = useState(false);
  const [torchCap, setTorchCap] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [badge, setBadge] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [auto, setAuto] = useState(false);
  const [careful, setCareful] = useState(false);
  const [vfState, setVfState] = useState('');
  const [alertBox, setAlertBox] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [expected, setExpected] = useState(4.5);

  const [editingSoal, setEditingSoal] = useState(false);
  const [soalDraft, setSoalDraft] = useState('');
  const [activeHistId, setActiveHistId] = useState(null);
  const [favs, setFavs] = useState(() => new Set());
  const [profileMenu, setProfileMenu] = useState(false);
  const [nickname, setNickname] = useState('');
  const [nickBanner, setNickBanner] = useState(false);
  const [editingNick, setEditingNick] = useState(false);
  const [nickDraft, setNickDraft] = useState('');
  const [greeting, setGreeting] = useState('Selamat datang');

  const [hist, setHist] = useState([]);
  const [histTab, setHistTab] = useState('answer');
  const [histQuery, setHistQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [user, setUser] = useState(null);
  const [totalSolved, setTotalSolved] = useState(null);
  const [copied, setCopied] = useState(false);
  const [flipX, setFlipX] = useState(false);
  const [pressed3d, setPressed3d] = useState(false);
  const [frozenImg, setFrozenImg] = useState('');
  const [flash, setFlash] = useState(false);

  const [chatMsgs, setChatMsgs] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  const video = useRef(), canvas = useRef(), stream = useRef(), card = useRef(), ansBody = useRef(), bottomRef = useRef(), chatInputRef = useRef(), fileInputRef = useRef();
  const nearBottomRef = useRef(true);
  const activeHistIdRef = useRef(null); activeHistIdRef.current = activeHistId;
  const facing = useRef('user'), busyRef = useRef(false), ignoreUntil = useRef(0);
  const abortRef = useRef(null), tStart = useRef(0), alertTimer = useRef();
  const noteRef = useRef(''); noteRef.current = note;
  const carefulRef = useRef(false); carefulRef.current = careful;
  const flipRef = useRef(false); flipRef.current = flipX;
  const chatBusyRef = useRef(false); chatBusyRef.current = chatBusy;
  const userRef = useRef(null); userRef.current = user;
  const unfreezeTimer = useRef();

  const showAlert = useCallback((a, ttl) => {
    setAlertBox(a);
    clearTimeout(alertTimer.current);
    if (a && ttl) alertTimer.current = setTimeout(() => setAlertBox(null), ttl);
  }, []);

  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    setTheme(t === 'sun' || t === 'orbit' ? t : 'saturn');
    setHist(readHist());
    setFavs(readFavs());
    setGreeting(getTimeGreeting());
    setFlipX(localStorage.flipX === '1');
    if (matchMedia('(pointer: coarse)').matches) facing.current = 'environment';

    const syncUser = u => {
      setUser(u);
      if (u) {
        const nick = localStorage.getItem(`nick_${u.id}`) || defaultNickname(u);
        setNickname(nick);
        const confirmed = localStorage.getItem(`nick_ok_${u.id}`) === '1' || Boolean(u.user_metadata?.nickname);
        setNickBanner(!confirmed && Boolean(nick));
        fetchUserScans().then(rows => setHist(rows));
      } else {
        setNickname('');
        setNickBanner(false);
        setHist(readHist());
      }
    };

    if (isSupabaseConfigured && supabase) {
      getTotalSolved().then(n => { if (n !== null) setTotalSolved(n); });
      (async () => {
        const fromHash = await consumeOAuthHash();
        if (fromHash) {
          syncUser(fromHash);
          return;
        }
        const { data: sData } = await supabase.auth.getSession();
        if (sData?.session?.user) {
          syncUser(sData.session.user);
        } else {
          const { data: uData } = await supabase.auth.getUser();
          syncUser(uData?.user || null);
        }
      })();
      const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => {
        syncUser(session?.user || null);
        if (session && typeof window !== 'undefined' && window.location.hash.includes('access_token=')) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      });
      return () => sub?.subscription?.unsubscribe();
    }
  }, []);

  const selectTheme = id => {
    document.documentElement.dataset.theme = id;
    localStorage.theme = id;
    setTheme(id);
  };

  const toggleFlip = () => {
    setFlipX(v => {
      const next = !v;
      localStorage.flipX = next ? '1' : '0';
      return next;
    });
  };

  /* ---- kamera (resolusi tinggi 1920x1080 + dukungan Flash/Torch) ---- */
  const startCam = useCallback(async () => {
    setCamErr('');
    setTorchOn(false);
    setTorchCap(false);
    try {
      stream.current?.getTracks().forEach(t => t.stop());
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing.current, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      video.current.srcObject = stream.current;
      await video.current.play();
      const track = stream.current.getVideoTracks()[0];
      const caps = track?.getCapabilities ? track.getCapabilities() : {};
      setTorchCap(Boolean(caps?.torch));
      setLive(true);
      setBadge(`${video.current.videoWidth}×${video.current.videoHeight}`);
    } catch (e) {
      setCamErr(e.name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Izinkan lewat ikon gembok di address bar.'
        : `Kamera tidak bisa dibuka (${e.name}). Pakai tab "Upload" atau "URL".`);
    }
  }, []);

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks?.()[0];
    if (!track || !torchCap) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchCap(false);
    }
  };

  const stopCam = useCallback(() => {
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setLive(false);
    setTorchOn(false);
    setTorchCap(false);
    setAuto(false);
    setFrozenImg('');
    setBadge('');
    setVfState('');
    showAlert(null);
  }, [showAlert]);

  const snapFreeze = useCallback((img) => {
    clearTimeout(unfreezeTimer.current);
    setFrozenImg(img);
    setFlash(true);
    setTimeout(() => setFlash(false), 260);
  }, []);

  const flipCam = () => {
    facing.current = facing.current === 'environment' ? 'user' : 'environment';
    if (facing.current === 'user') setAuto(false); // kamera depan: matikan auto-scan agar lebih aman
    startCam();
  };
  useEffect(() => () => {
    stream.current?.getTracks().forEach(t => t.stop());
    abortRef.current?.abort();
  }, []);

  const draw = (src, w, h, max = 1440) => {
    const s = Math.min(1, max / Math.max(w, h)), c = canvas.current, ctx = c.getContext('2d');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (src === video.current && flipRef.current) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(src, 0, 0, c.width, c.height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return c.toDataURL('image/jpeg', 0.85);
  };
  const grab = () => draw(video.current, video.current.videoWidth, video.current.videoHeight);

  const thumb = url => new Promise(res => {
    const i = new Image();
    i.onload = () => { const c = document.createElement('canvas'); c.width = 160; c.height = 120; c.getContext('2d').drawImage(i, 0, 0, 160, 120); res(c.toDataURL('image/jpeg', 0.65)); };
    i.onerror = () => res('');
    i.src = url;
  });

  const onAnsScroll = () => {
    const el = ansBody.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = dist < 100;
    setShowScrollDown(dist > 150);
  };

  const scrollToBottom = (smooth = true) => {
    bottomRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    nearBottomRef.current = true;
    setShowScrollDown(false);
  };

  const updateHistoryMessages = useCallback((id, msgs) => {
    if (!id) return;
    const clean = (msgs || []).map(m => ({ role: m.role, text: m.text }));
    setHist(prev => {
      const next = prev.map(x => (histKey(x) === id ? { ...x, messages: clean } : x));
      if (!userRef.current) {
        try { localStorage.hist = JSON.stringify(next.slice(0, 40)); } catch {}
      }
      return next;
    });
    if (userRef.current) {
      updateUserScanMessages(userRef.current.id, id, clean);
    }
  }, []);
  const pushHist = useCallback((item) => {
    const entry = { id: item.id || makeId(), messages: item.messages || [], ...item };
    const u = userRef.current;
    if (u) {
      setHist(prev => [entry, ...prev].slice(0, 40));
      saveUserScan(u.id, entry);
    } else {
      const h = [entry, ...readHist()];
      try { localStorage.hist = JSON.stringify(h.slice(0, 40)); } catch { localStorage.hist = JSON.stringify(h.slice(0, 12)); }
      setHist(readHist());
    }
    if (entry.type === 'answer' && isSupabaseConfigured) {
      incrementSolved().then(n => { if (n !== null) setTotalSolved(n); });
    }
    return entry.id;
  }, []);

  /* ---- solve (kamera, foto, PDF, URL, atau teks soal) ---- */
  const cancelSolve = () => { abortRef.current?.abort(); };

  const solveSource = useCallback(async ({ image, file, url, text, sourceType = 'camera', title = '', previewImg = '', force = false }) => {
    if (busyRef.current) {
      if (!force) return;
      abortRef.current?.abort();
    }
    busyRef.current = true;
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    // Auto-collapse kamera di layar HP agar area JAWABAN & CHAT langsung menguasai layar!
    if (typeof window !== 'undefined' && window.innerWidth <= 860) {
      setCamHidden(true);
    }

    const t0 = performance.now(); tStart.current = t0;
    const mode = carefulRef.current ? 'teliti' : 'cepat';
    setExpected(readEta(mode)); setElapsed(0); showAlert(null);
    setEditingSoal(false); setActiveHistId(null);
    setStatus('scanning'); setError(''); setAnswer(''); setChatMsgs([]);
    setBadge(sourceType === 'pdf' ? 'Membaca PDF…' : sourceType === 'url' ? 'Membaca halaman…' : 'Membaca rumus…');

    let acc = '';
    let idleTimer = null;
    const armIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { if (acc.trim()) ctrl.abort('stream-idle'); }, 4500);
    };

    try {
      const r = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image, file, url, text, note: noteRef.current, mode }),
        signal: ctrl.signal,
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error || 'Terjadi kesalahan pada server.');
      }
      const reader = r.body.getReader(), dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!acc) {
          setStatus('streaming');
          setBadge(`Menyusun langkah · ${((performance.now() - t0) / 1000).toFixed(1)}s`);
        }
        acc += dec.decode(value, { stream: true });
        setAnswer(acc);
        if (nearBottomRef.current && ansBody.current) {
          ansBody.current.scrollTop = ansBody.current.scrollHeight;
        }
        armIdle();
      }
      clearTimeout(idleTimer);
      if (!acc.trim()) throw new Error('AI tidak mengembalikan jawaban. Coba ulang.');
      const dur = (performance.now() - t0) / 1000;
      setStatus('done');
      pushEta(mode, dur);
      setBadge(`Selesai · ${dur.toFixed(1)} detik`);
      const t = previewImg ? await thumb(previewImg) : (image ? await thumb(image) : '');
      const inc = isIncompleteAns(acc);
      const smartTitle = !GENERIC_TITLES.test(title) && title ? title : makeSmartTitle(acc, title || 'Soal');
      const ts = Date.now(), hid = makeId();
      setActiveHistId(hid);
      pushHist({
        id: hid, t: ts, sourceType: sourceType === 'text' ? 'camera' : sourceType, title: smartTitle, url: url || '', img: t, ans: acc,
        messages: [], type: inc ? 'error' : 'answer', reason: inc ? 'Kurang lengkap' : '',
      });
    } catch (e) {
      clearTimeout(idleTimer);
      if (ctrl.signal.reason === 'stream-idle' && acc.trim()) {
        const dur = (performance.now() - t0) / 1000;
        setStatus('done');
        setBadge(`Selesai · ${dur.toFixed(1)} detik`);
        const t = previewImg ? await thumb(previewImg) : (image ? await thumb(image) : '');
        const inc = isIncompleteAns(acc);
        const smartTitle = !GENERIC_TITLES.test(title) && title ? title : makeSmartTitle(acc, title || 'Soal');
        const ts = Date.now(), hid = makeId();
        setActiveHistId(hid);
        pushHist({ id: hid, t: ts, sourceType: sourceType === 'text' ? 'camera' : sourceType, title: smartTitle, url: url || '', img: t, ans: acc, messages: [], type: inc ? 'error' : 'answer', reason: inc ? 'Kurang lengkap' : '' });
      } else if (e.name === 'AbortError') {
        if (abortRef.current === ctrl) { setStatus('idle'); setBadge('Dibatalkan'); }
      } else {
        const nice = friendlyError(e.message);
        setError(nice); setStatus('error'); setBadge('Gagal');
        const t = image ? await thumb(image).catch(() => '') : '';
        pushHist({ t: Date.now(), sourceType: sourceType === 'text' ? 'camera' : sourceType, title, url: url || '', img: t, ans: '', err: nice, type: 'error', reason: 'Eror' });
      }
    } finally {
      clearTimeout(idleTimer);
      if (abortRef.current === ctrl) {
        busyRef.current = false;
        abortRef.current = null;
        ignoreUntil.current = performance.now() + 1800;
        clearTimeout(unfreezeTimer.current);
        unfreezeTimer.current = setTimeout(() => setFrozenImg(''), 2200);
      }
    }
  }, [showAlert, pushHist]);

  /* ---- hitung mundur estimasi ---- */
  useEffect(() => {
    if (status !== 'scanning' && status !== 'streaming') return;
    const id = setInterval(() => setElapsed((performance.now() - tStart.current) / 1000), 100);
    return () => clearInterval(id);
  }, [status]);

  // Jepret manual -> buka Crop & Rotate dulu agar soal nomor lain bisa dibuang!
  const shoot = useCallback(() => {
    if (!(stream.current && live)) return;
    const img = grab();
    setCropDraft({ src: img, sourceType: 'camera', title: 'Scan Kamera' });
  }, [live]);

  const confirmCrop = useCallback((croppedDataUrl) => {
    const draft = cropDraft;
    setCropDraft(null);
    if (!draft) return;
    if (draft.sourceType === 'camera') snapFreeze(croppedDataUrl);
    setActiveDoc({ kind: 'image', title: draft.title, preview: croppedDataUrl });
    if (draft.sourceType !== 'camera') setLeftTab('doc');
    solveSource({ image: croppedDataUrl, sourceType: draft.sourceType, title: draft.title, previewImg: croppedDataUrl, force: true });
  }, [cropDraft, snapFreeze, solveSource]);

  useEffect(() => {
    const k = e => {
      if (e.code === 'Space' && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName) && !camHidden && !zenMode && !cropDraft && leftTab === 'camera') {
        e.preventDefault();
        shoot();
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [shoot, camHidden, zenMode, cropDraft, leftTab]);

  /* ---- upload PDF atau Foto (Foto otomatis masuk Crop & Rotate) ---- */
  const onFile = e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';
    if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
      if (f.size > 12 * 1024 * 1024) {
        setError('Ukuran PDF maksimal 12 MB.'); setStatus('error'); return;
      }
      const blobUrl = URL.createObjectURL(f);
      const fr = new FileReader();
      fr.onload = () => {
        setActiveDoc({ kind: 'pdf', title: f.name, blobUrl });
        setLeftTab('doc');
        solveSource({ file: fr.result, sourceType: 'pdf', title: f.name, force: true });
      };
      fr.readAsDataURL(f);
      return;
    }
    const i = new Image();
    i.onload = () => {
      const dataUrl = draw(i, i.width, i.height, 1600);
      setCropDraft({ src: dataUrl, sourceType: 'image', title: f.name });
    };
    i.src = URL.createObjectURL(f);
  };

  /* ---- baca soal dari URL website ---- */
  const submitUrl = e => {
    e.preventDefault();
    const u = urlInput.trim();
    if (!u) return;
    setActiveDoc({ kind: 'url', title: u.replace(/^https?:\/\//, '').slice(0, 48), url: u });
    setLeftTab('doc');
    setUrlOpen(false);
    solveSource({ url: u, sourceType: 'url', title: u, force: true });
  };

  /* ---- coba contoh soal UTBK (1 klik) ---- */
  const trySample = s => {
    setActiveDoc({ kind: 'text', title: s.title, text: s.text });
    solveSource({ text: s.text, sourceType: 'text', title: s.title, force: true });
  };

  /* ---- edit & kirim ulang "Soal yang terbaca" ---- */
  const resubmitEditedSoal = e => {
    e.preventDefault();
    const t = soalDraft.trim();
    if (!t) return;
    setEditingSoal(false);
    solveSource({ text: t, sourceType: 'text', title: 'Koreksi Soal', force: true });
  };

  /* ---- chatbot di container Jawaban (simpan thread ke Riwayat + Smart Auto-Scroll) ---- */
  const sendChat = async e => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatBusy || status === 'scanning' || status === 'streaming') return;
    setChatInput('');
    const nextMsgs = [...chatMsgs, { role: 'user', text: q }];
    const withPlaceholder = [...nextMsgs, { role: 'assistant', text: '' }];
    setChatMsgs(withPlaceholder);
    setChatBusy(true);
    setStatus('streaming');

    // Jika user langsung chat tanpa scan soal dulu, buatkan entri riwayat baru agar diskusi ikut tersimpan
    let threadId = activeHistIdRef.current;
    if (!threadId) {
      threadId = pushHist({
        t: Date.now(),
        sourceType: 'camera',
        title: q.length > 42 ? q.slice(0, 41).trim() + '…' : q,
        ans: '',
        messages: nextMsgs,
        type: 'answer',
      });
      setActiveHistId(threadId);
    } else {
      updateHistoryMessages(threadId, nextMsgs);
    }
    setTimeout(() => scrollToBottom(true), 40);

    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMsgs,
          context: answer,
          mode: carefulRef.current ? 'teliti' : 'cepat',
        }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error || 'Gagal menghubungi chatbot.');
      }
      const reader = r.body.getReader(), dec = new TextDecoder();
      let acc = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setChatMsgs([...nextMsgs, { role: 'assistant', text: acc }]);
        if (nearBottomRef.current && ansBody.current) {
          ansBody.current.scrollTop = ansBody.current.scrollHeight;
        }
      }
      const finalMsgs = [...nextMsgs, { role: 'assistant', text: acc }];
      setChatMsgs(finalMsgs);
      updateHistoryMessages(threadId, finalMsgs);
      setStatus('done');
    } catch (err) {
      const errMsgs = [...nextMsgs, { role: 'assistant', text: `**Gagal:** ${friendlyError(err.message)}` }];
      setChatMsgs(errMsgs);
      updateHistoryMessages(threadId, errMsgs);
      setStatus('error');
    } finally {
      setChatBusy(false);
    }
  };

  /* ---- auto scan: tunggu deteksi wajah siap + gambar diam stabil ~1 detik (4 tick x 250ms) ---- */
  useEffect(() => {
    if (!auto || !live || camHidden || zenMode || cropDraft || leftTab !== 'camera') { setAlertBox(null); setVfState(''); return; }
    let dead = false, det = null, detReady = false, face = 0, lastFaceAt = 0, prev = null, last = null, stable = 0, lastHint = '';
    const hint = (msg, st, al) => {
      const key = msg + '|' + (al?.msg || '');
      if (key !== lastHint) { lastHint = key; setBadge(al ? '' : msg); setVfState(st); setAlertBox(al || null); }
    };
    hint('Menyiapkan deteksi wajah…', 'wait');
    loadFaceDetector()
      .then(d => { if (!dead) { det = d; detReady = true; hint('Arahkan kamera ke soal…', 'wait'); } })
      .catch(() => { if (!dead) { detReady = true; hint('Arahkan kamera ke soal…', 'wait'); } });

    const faceId = setInterval(() => {
      const v = video.current;
      if (det && v && v.readyState >= 2 && v.videoWidth && !busyRef.current) {
        try {
          const r = faceRatio(det, v);
          face = r;
          if (r > TH.faceArea) lastFaceAt = performance.now();
        } catch {
          face = 0; // cegah alert wajah nyangkut jika ada error sementara
        }
      }
    }, 280);

    const id = setInterval(() => {
      const v = video.current;
      if (dead || !v || v.readyState < 2 || !v.videoWidth || busyRef.current || chatBusyRef.current || performance.now() < ignoreUntil.current) { prev = null; stable = 0; return; }
      if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
        stable = 0;
        return hint('Auto-scan jeda saat mengetik…', 'wait');
      }
      if (!detReady) { stable = 0; return hint('Menyiapkan deteksi wajah…', 'wait'); }

      const sig = signature(v);
      const moving = prev ? sigDiff(sig, prev) > 4.5 : true;
      prev = sig;
      const { text, sharp, light, skin } = analyzeFrame(v);
      const faceActive = face > TH.faceArea || (performance.now() - lastFaceAt < 900) || (skin > TH.skinCenter && text < 0.22);

      if (faceActive && text < TH.faceOverride) {
        stable = 0;
        return hint('', 'face', { type: 'danger', msg: 'Wajah di dalam bingkai — Auto-scan ditahan', tip: 'Arahkan bingkai ke soal, atau tekan tombol foto bulat secara manual.' });
      }
      if (light < TH.dark) {
        stable = 0;
        return hint('', 'wait', { type: 'warn', msg: 'Terlalu gelap', tip: 'Tambah cahaya atau nyalakan Flash agar soal terbaca.' });
      }
      if (text < TH.text) {
        stable = 0;
        return hint('', 'wait', { type: 'warn', msg: 'Soal belum terdeteksi', tip: 'Dekatkan soal ke dalam bingkai kamera sampai teks jelas.' });
      }
      if (moving) { stable = 0; return hint('Tahan stabil…', 'wait'); }
      if (sharp < TH.sharp) {
        stable = 0;
        return hint('', 'wait', { type: 'warn', msg: 'Tulisan belum tajam / buram', tip: 'Tahan stabil & sesuaikan jarak sampai tulisan fokus.' });
      }
      if (last && sigDiff(sig, last) < 10) return hint('Soal sudah terjepret — ganti soal berikutnya', 'wait');
      hint('Stabil & tajam · menjepret…', 'ready');
      // 4 tick x 250ms = ~1 detik stabil sebelum auto-jepret
      if (++stable >= 4) {
        stable = 0; last = sig;
        const img = grab();
        snapFreeze(img);
        setActiveDoc({ kind: 'image', title: 'Hasil Auto-jepret', preview: img });
        solveSource({ image: img, sourceType: 'camera', title: 'Auto-jepret' });
      }
    }, 250);

    return () => { dead = true; clearInterval(id); clearInterval(faceId); setBadge(''); setVfState(''); setAlertBox(null); };
  }, [auto, live, camHidden, zenMode, cropDraft, leftTab, solveSource, snapFreeze]);

  /* ---- tilt 3D frame interaktif ---- */
  const tilt = e => {
    const el = card.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5));
    const y = Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / r.height - 0.5));
    const z = pressed3d ? -10 : 0;
    el.style.transform = `translateZ(${z}px) rotateY(${x * 13}deg) rotateX(${-y * 13}deg)`;
    el.style.setProperty('--mx', `${(x + 0.5) * 100}%`);
    el.style.setProperty('--my', `${(y + 0.5) * 100}%`);
  };
  const untilt = () => {
    setPressed3d(false);
    if (card.current) {
      card.current.style.transform = '';
      card.current.style.setProperty('--mx', '50%');
      card.current.style.setProperty('--my', '15%');
    }
  };

  const openHistItem = (x, switchToDoc = false) => {
    setChatMsgs(Array.isArray(x.messages) ? x.messages : []);
    setEditingSoal(false);
    setActiveHistId(histKey(x));
    setShowScrollDown(false);
    if (x.err && !x.ans) { setAnswer(''); setError(x.err); setStatus('error'); }
    else { setError(''); setAnswer(x.ans || ''); setStatus('done'); }
    const label = displayTitle(x);
    if (x.img) setActiveDoc({ kind: 'image', title: label, preview: x.img });
    else if (x.url) setActiveDoc({ kind: 'url', title: label, url: x.url });
    else if (x.sourceType === 'pdf') setActiveDoc({ kind: 'pdf', title: label, blobUrl: '' });
    if (switchToDoc && (x.img || x.url || x.sourceType === 'pdf')) setLeftTab('doc');
    setDrawer(false);
  };

  const copy = async () => { await navigator.clipboard.writeText(answer.replace(/\[\/?SOAL_TERBACA\]/gi, '').trim()); setCopied(true); setTimeout(() => setCopied(false), 1200); };

  const toggleFav = (id = activeHistId) => {
    if (!id) return;
    setFavs(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      writeFavs(next);
      return next;
    });
  };

  const confirmNickname = async (val) => {
    const clean = String(val || nickname || '').trim().slice(0, 32);
    if (!clean) return;
    setNickname(clean);
    setNickBanner(false);
    setEditingNick(false);
    if (user) {
      localStorage.setItem(`nick_${user.id}`, clean);
      localStorage.setItem(`nick_ok_${user.id}`, '1');
      await updateUserNickname(clean);
    }
  };

  const handleLogout = async () => {
    setProfileMenu(false);
    setAuthOpen(false);
    await signOutUser();
    setUser(null);
    setNickname('');
    setNickBanner(false);
    setHist([]);
    setAnswer('');
    setActiveDoc(null);
    setChatMsgs([]);
    // Hard redirect agar seluruh memori React, cache Next.js, dan sisa riwayat akun bersih 100%
    window.location.replace('/');
  };

  const askPart = () => {
    setChatInput('Jelaskan lebih detail bagian langkah penyelesaiannya: ');
    chatInputRef.current?.focus();
  };

  const isBusy = status === 'scanning' || status === 'streaming' || chatBusy;
  const showBigOrb = status === 'scanning' && !answer && !chatMsgs.length;
  const remain = Math.max(0, expected - elapsed);
  const etaText = status === 'streaming'
    ? (remain > 0.5 ? `Menyusun langkah · ≈ ${remain.toFixed(1)} dtk` : 'Menyusun langkah…')
    : remain > 0.5 ? `Membaca rumus · ≈ ${remain.toFixed(1)} dtk` : 'Hampir selesai…';
  const stage = status === 'streaming' ? 2 : elapsed < 0.7 ? 0 : 1;
  const pct = Math.min(95, (elapsed / Math.max(expected, 1)) * 100);
  const parsed = parseAnswer(answer);
  const isIncomplete = isIncompleteAns(parsed.body || answer);
  const ansHist = hist.filter(x => histType(x) === 'answer');
  const errHist = hist.filter(x => histType(x) === 'error');
  const baseShown = histTab === 'answer' ? ansHist : errHist;
  const qNorm = histQuery.trim().toLowerCase();
  const shownHist = baseShown.filter(x => {
    if (favOnly && !favs.has(histKey(x))) return false;
    if (!qNorm) return true;
    const hay = `${displayTitle(x)} ${x.ans || ''} ${x.err || ''}`.toLowerCase();
    return hay.includes(qNorm);
  });
  const hasSavedOrDoc = Boolean(activeDoc || ansHist.length > 0);

  const clearCurrentTab = () => {
    const keep = hist.filter(x => histType(x) !== histTab);
    setHist(keep);
    if (user) clearUserScansByStatus(user.id, histTab);
    else localStorage.hist = JSON.stringify(keep);
  };

  const handleAuthSubmit = async e => {
    e.preventDefault();
    setAuthMsg(''); setAuthBusy(true);
    const fn = authMode === 'signup' ? signUpWithEmail : signInWithEmail;
    const { data, error: err } = await fn(authEmail.trim(), authPass);
    setAuthBusy(false);
    if (err) return setAuthMsg(err.message);
    if (authMode === 'signup' && !data?.session) {
      setAuthMsg('Akun dibuat! Cek emailmu untuk konfirmasi, lalu masuk.');
    } else {
      setAuthOpen(false); setAuthEmail(''); setAuthPass('');
    }
  };

  const handleGoogleAuth = async () => {
    setAuthMsg(''); setAuthBusy(true);
    const { error: err } = await signInWithGoogle();
    if (err) { setAuthBusy(false); setAuthMsg(err.message); }
  };

  return (
    <>
      <div className="bg"><Scene status={status} mode={theme} /></div>
      <div className="ambient" />
      <div className="grain" />

      {/* Dock mengambang saat Mode Kosmos (tanpa kamera & jawaban) */}
      <div className={`zen-dock glass ${zenMode ? 'show' : ''}`}>
        <div className="mode-bar">
          {MODES.map(m => (
            <button key={m.id} className={theme === m.id ? 'active' : ''} onClick={() => selectTheme(m.id)}>
              <span className={`dot dot-${m.id}`} />{m.label}
            </button>
          ))}
        </div>
        <button className="primary sm-btn" onClick={() => setZenMode(false)}>Kembali ke PindaiUTBK</button>
      </div>

      <div className={`page ${zenMode ? 'zen' : ''}`}>
        <header className="top">
          <div className="brand-wrap">
            <div className="brand">
              <b>PindaiUTBK</b>
              <span className="by-arva">by Arva</span>
            </div>
          </div>

          <div className="actions">
            <div className="menu-wrap">
              <button
                className={`icon ${menuOpen ? 'on-pill' : ''}`}
                onClick={() => setMenuOpen(v => !v)}
                title="Pengaturan Tema Kosmos & Info"
                aria-label="Pengaturan Tema Kosmos & Info"
                aria-expanded={menuOpen}
              >
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
              {menuOpen && (
                <>
                  <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
                  <div className="menu-pop glass" role="menu">
                    <span className="m-label">Tema 3D Kosmos</span>
                    <div className="m-modes">
                      {MODES.map(m => (
                        <button key={m.id} className={theme === m.id ? 'active' : ''} onClick={() => selectTheme(m.id)} title={m.title}>
                          <span className={`dot dot-${m.id}`} />{m.label}
                        </button>
                      ))}
                    </div>
                    <div className="m-div" />
                    <button className="m-item" onClick={() => { setMenuOpen(false); setZenMode(true); }}>
                      <span>✦ Lihat Kosmos</span><small>Layar penuh 3D</small>
                    </button>
                    <button className="m-item" onClick={() => { setMenuOpen(false); setAboutOpen(true); }}>
                      <span>ⓘ Tentang &amp; Study Case</span><small>Info pembuat</small>
                    </button>
                  </div>
                </>
              )}
            </div>
            <button className={`ghost sm ${drawer ? 'on-pill' : ''}`} onClick={() => setDrawer(v => !v)}>Riwayat <span>{hist.length}</span></button>
            {isSupabaseConfigured && (
              user ? (
                <div className="menu-wrap">
                  <button className={`ghost sm user-pill ${profileMenu ? 'on-pill' : ''}`} onClick={() => setProfileMenu(v => !v)} title={`Akun: ${user.email}`}>
                    <span className="u-dot" />{(nickname || defaultNickname(user) || 'Akun').slice(0, 12)} ▾
                  </button>
                  {profileMenu && (
                    <>
                      <div className="menu-backdrop" onClick={() => { setProfileMenu(false); setEditingNick(false); }} />
                      <div className="menu-pop glass profile-pop" role="menu">
                        <span className="m-label">Akun Tersambung</span>
                        <div className="p-email">{user.email}</div>
                        {editingNick ? (
                          <form className="nick-inline" onSubmit={e => { e.preventDefault(); confirmNickname(nickDraft); }}>
                            <input value={nickDraft} onChange={e => setNickDraft(e.target.value)} placeholder="Nama panggilan…" maxLength={24} autoFocus />
                            <button type="submit" className="primary sm-btn">Simpan</button>
                          </form>
                        ) : (
                          <button className="m-item" onClick={() => { setNickDraft(nickname); setEditingNick(true); }}>
                            <span>✎ Ubah Nama Panggilan</span><small>{nickname || '-'}</small>
                          </button>
                        )}
                        <div className="m-div" />
                        <button className="m-item danger-item" onClick={handleLogout}>
                          <span>⎋ Logout</span><small>Keluar bersih</small>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <button className="auth-cta" onClick={() => { setAuthMsg(''); setAuthMode('login'); setAuthOpen(true); }} title="Opsional: masuk atau daftar akun untuk sinkron riwayat antar perangkat">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  Masuk / Daftar
                </button>
              )
            )}
          </div>
        </header>

        {nickBanner && user && (
          <div className="nick-banner glass" role="status">
            {editingNick ? (
              <form className="nick-banner-form" onSubmit={e => { e.preventDefault(); confirmNickname(nickDraft); }}>
                <span>Panggil aku:</span>
                <input value={nickDraft} onChange={e => setNickDraft(e.target.value)} maxLength={24} placeholder="Nama panggilanmu…" autoFocus />
                <button type="submit" className="primary sm-btn">Simpan</button>
                <button type="button" className="ghost sm" onClick={() => setEditingNick(false)}>Batal</button>
              </form>
            ) : (
              <>
                <span>👋 Enaknya aku panggil <b>{nickname}</b> ya?</span>
                <div className="row">
                  <button className="primary sm-btn" onClick={() => confirmNickname(nickname)}>Ya, lanjut</button>
                  <button className="ghost sm" onClick={() => { setNickDraft(nickname); setEditingNick(true); }}>Ubah nama</button>
                </div>
              </>
            )}
          </div>
        )}

        <main className={`workspace ${camHidden ? 'cam-hidden' : ''}`}>
          {/* Bar tipis di atas jawaban saat kamera dilipat (menampilkan thumbnail soal + Scan Baru) */}
          <div className={`cam-reopen glass ${camHidden && !zenMode ? 'show' : ''}`}>
            <div className="reopen-left" onClick={() => setCamHidden(false)} role="button" tabIndex={0}>
              {activeDoc?.preview ? (
                <img className="reopen-thumb" src={activeDoc.preview} alt="" />
              ) : (
                <span className="reopen-ic">📷</span>
              )}
              <div className="reopen-meta">
                <b>{activeDoc?.title || 'Panel Kamera'}</b>
                <small>{isBusy ? etaText : 'Ketuk untuk scan soal baru'}</small>
              </div>
            </div>
            <button className="primary sm-btn" onClick={() => { setCamHidden(false); setLeftTab('camera'); }}>Scan Baru</button>
          </div>

          <section className="scanner" aria-hidden={camHidden}>
            <div className="scanner-inner">
              {/* Navigasi 1 baris ringkas: Kamera | Upload | URL (+ Lihat Soal jika sudah ada soal) */}
              <div className="nav-seg glass" role="tablist">
                <button role="tab" aria-selected={leftTab === 'camera' && !urlOpen} className={leftTab === 'camera' && !urlOpen ? 'active' : ''} onClick={() => { setLeftTab('camera'); setUrlOpen(false); }}>
                  📷 Kamera
                </button>
                <button type="button" onClick={() => fileInputRef.current?.click()}>
                  📄 Upload
                </button>
                <button type="button" className={urlOpen ? 'active' : ''} onClick={() => setUrlOpen(v => !v)}>
                  🔗 URL
                </button>
                {hasSavedOrDoc && (
                  <button role="tab" aria-selected={leftTab === 'doc' && !urlOpen} className={leftTab === 'doc' && !urlOpen ? 'active' : ''} onClick={() => { setLeftTab('doc'); setUrlOpen(false); }}>
                    📑 Soal {ansHist.length > 0 && <span>{ansHist.length}</span>}
                  </button>
                )}
                <input ref={fileInputRef} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={onFile} />
              </div>

              {urlOpen && (
                <form className="url-bar glass" onSubmit={submitUrl}>
                  <input type="url" required value={urlInput} onChange={e => setUrlInput(e.target.value)} placeholder="Tempel link halaman soal (https://...)" />
                  <button type="submit" className="primary sm-btn" disabled={isBusy}>Baca</button>
                </form>
              )}

              <div
                className="stage"
                onPointerMove={tilt}
                onPointerLeave={untilt}
                onPointerDown={() => setPressed3d(true)}
                onPointerUp={() => setPressed3d(false)}
              >
                <div className={`vf-bezel ${pressed3d ? 'pressed' : ''}`} ref={card}>
                  <div className="vf-border-glow" />
                  <div className="vf-rim" />
                  <button
                    className="cam-edge-toggle"
                    onClick={e => { e.stopPropagation(); setCamHidden(true); }}
                    onPointerDown={e => e.stopPropagation()}
                    title="Lipat panel kamera"
                    aria-label="Lipat panel kamera"
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="15 6 9 12 15 18" />
                    </svg>
                  </button>

                  {/* VIEW 1: KAMERA */}
                  <div data-st={vfState} className={`vf ${live ? 'live' : ''} ${isBusy ? 'busy' : ''} ${leftTab !== 'camera' ? 'hidden-view' : ''}`}>
                    <video ref={video} playsInline muted style={{ transform: flipX ? 'scaleX(-1)' : 'none' }} />
                    {frozenImg && <img className="frozen-snap" src={frozenImg} alt="Soal terjepret" />}
                    {flash && <div className="cam-flash" />}
                    {frozenImg && (
                      <div className="snap-pill">
                        <span>✓ Terjepret! HP boleh diturunkan</span>
                        <button onClick={() => setFrozenImg('')}>Lanjut kamera</button>
                      </div>
                    )}
                    <div className="frame"><i /><i /><i /><i /></div>
                    {live && !frozenImg && !isBusy && <div className="crop-guide"><span>Posisikan teks soal di dalam bingkai</span></div>}
                    <div className="scanline" />
                    {!live && (
                      <div className="empty">
                        <p className="serif">Arahkan kamera ke soal.</p>
                        <button className="primary" onClick={startCam}>Nyalakan kamera</button>
                        {camErr && <small>{camErr}</small>}
                      </div>
                    )}
                    {live && (
                      <button className={`mirror ${flipX ? 'on' : ''}`} onClick={toggleFlip} aria-pressed={flipX} title="Balik kiri-kanan jika teks terlihat mirror">
                        ⇆ {flipX ? 'Teks Dibalik' : 'Normal'}
                      </button>
                    )}
                    {badge && <div className="badge">{badge}</div>}
                    {alertBox && (
                      <div className={`alert ${alertBox.type}`} role="alert">
                        <span className="ic">{alertBox.type === 'danger' ? '✕' : '!'}</span>
                        <div><b>{alertBox.msg}</b><small>{alertBox.tip}</small></div>
                      </div>
                    )}
                  </div>

                  {/* VIEW 2: LIHAT SOAL */}
                  {leftTab === 'doc' && (
                    <div className="vf doc-view">
                      {!activeDoc && (
                        <div className="empty">
                          <p className="serif">Belum ada soal dibuka.</p>
                          <button className="primary" onClick={() => fileInputRef.current?.click()}>Upload PDF / Foto</button>
                        </div>
                      )}
                      {activeDoc?.kind === 'image' && <img className="doc-img" src={activeDoc.preview} alt={activeDoc.title} />}
                      {activeDoc?.kind === 'pdf' && (
                        activeDoc.blobUrl
                          ? <iframe className="doc-pdf" src={activeDoc.blobUrl} title={activeDoc.title} />
                          : <div className="empty"><p className="serif">{activeDoc.title}</p><small>Pratinjau PDF hanya tersedia selama sesi ini.</small></div>
                      )}
                      {activeDoc?.kind === 'url' && (
                        <div className="empty"><p className="serif">Soal dari Website</p><a className="doc-link" href={activeDoc.url} target="_blank" rel="noreferrer">{activeDoc.url}</a></div>
                      )}
                      {activeDoc?.kind === 'text' && (
                        <div className="doc-text-view md"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{normalizeMath(activeDoc.text)}</ReactMarkdown></div>
                      )}
                      {activeDoc && <div className="badge">{activeDoc.title}</div>}
                    </div>
                  )}
                </div>
              </div>

              {leftTab === 'camera' ? (
                /* Kontainer Glass Card gelap agar seluruh kontrol & teks selalu kontras di atas Saturnus/Matahari */
                <div className="ctrl-card glass">
                  {/* Progressive Disclosure: tombol shutter, flash, ganti & matikan kamera hanya muncul saat kamera menyala */}
                  {live && (
                    <div className="controls">
                      <button className="shutter" onClick={shoot} aria-label="Jepret & Crop soal"><span /></button>
                      <div className="side">
                        <label className="toggle"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /><span className="sw" /><span>Auto-scan <em>stabil ~1 dtk, abaikan wajah</em></span></label>
                        <label className="toggle"><input type="checkbox" checked={careful} onChange={e => setCareful(e.target.checked)} /><span className="sw" /><span>Mode teliti <em>lebih akurat, lebih lambat</em></span></label>
                        <div className="row">
                          {torchCap && (
                            <button className={`ghost sm ${torchOn ? 'on-pill' : ''}`} onClick={toggleTorch}>⚡ Flash {torchOn ? 'ON' : 'OFF'}</button>
                          )}
                          <button className="ghost sm" onClick={flipCam}>Ganti kamera</button>
                          <button className="ghost sm danger-btn" onClick={stopCam}>Matikan</button>
                        </div>
                      </div>
                    </div>
                  )}

                  {!live && (
                    <div className="ctrl-row-compact">
                      <label className="toggle"><input type="checkbox" checked={careful} onChange={e => setCareful(e.target.checked)} /><span className="sw" /><span>Mode teliti</span></label>
                      <span className="hint">Nyalakan kamera di atas untuk mulai scan</span>
                    </div>
                  )}

                  <input className="note-in" value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder='Catatan ke AI, mis. "caranya aja"' />

                  <div className="chips">
                    {QUICK_CHIPS.map(ch => {
                      const active = note === ch.value;
                      return (
                        <button key={ch.label} type="button" className={`chip ${active ? 'active' : ''}`} onClick={() => setNote(active ? '' : ch.value)}>
                          {ch.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Quick Switcher SOAL TERSIMPAN selalu mudah dijangkau di bawah kamera tanpa buka drawer Riwayat */}
              {ansHist.length > 0 && (
                <div className="saved-strip glass">
                  <div className="s-head"><span className="label">Soal Tersimpan</span><span className="db-pill">{user ? '☁ Sinkron · Privat' : '🔒 Privat · Lokal'}</span></div>
                  <div className="s-list">
                    {ansHist.slice(0, 8).map(x => {
                      const k = histKey(x);
                      return (
                        <button key={k} className={`s-chip ${activeHistId === k ? 'active-chip' : ''}`} onClick={() => openHistItem(x, true)}>
                          {x.img ? <img src={x.img} alt="" /> : <span className="s-badge">{x.sourceType === 'pdf' ? 'PDF' : x.sourceType === 'url' ? 'URL' : 'TXT'}</span>}
                          <span className="s-title">{favs.has(k) ? '★ ' : ''}{displayTitle(x)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="answer glass">
            <div className="a-head">
              <span className="label">Jawaban &amp; Chat</span>
              {!showBigOrb && <div className="mini-orb"><MiniOrb status={status} mode={theme} /></div>}
              {isBusy && <span className="eta-s">{etaText}</span>}
              {!isBusy && answer && !isIncomplete && <span className="saved-pill">✓ Tersimpan</span>}
              {!isBusy && isIncomplete && <span className="warn-pill">Soal kurang lengkap</span>}
              <span className="grow" />
              {isBusy && !chatBusy && <button className="ghost sm" onClick={cancelSolve}>Batal</button>}
              {answer && !isBusy && <button className="ghost sm" onClick={copy}>{copied ? 'Tersalin' : 'Salin'}</button>}
            </div>

            <div className="a-body" ref={ansBody} onScroll={onAnsScroll}>
              {showBigOrb && (
                <div className="thinking">
                  <div className="big-orb"><MiniOrb status={status} mode={theme} /></div>
                  <p className="serif eta">{etaText}</p>
                  <ol className="steps">
                    {['Membaca rumus', 'Menganalisis soal', 'Menyusun langkah'].map((s, i) => (
                      <li key={s} className={i < stage ? 'done' : i === stage ? 'now' : ''}>{s}</li>
                    ))}
                  </ol>
                  <div className="bar"><i style={{ width: pct + '%' }} /></div>
                  <div className="skel-wrap" aria-hidden="true">
                    <div className="skel" style={{ width: '58%', height: 18 }} />
                    <div className="skel" style={{ width: '92%' }} />
                    <div className="skel" style={{ width: '78%' }} />
                  </div>
                </div>
              )}

              {status === 'error' && !chatMsgs.length && <p className="err"><b>Gagal:</b> {error}</p>}

              {!isBusy && status !== 'error' && !answer && !chatMsgs.length && (
                <div className="placeholder">
                  <p className="serif">{greeting}{nickname ? `, ${nickname}` : ''}!</p>
                  <p>Siap taklukkan soal UTBK apa hari ini? Mulai langsung lewat kamera atau coba contoh soal:</p>
                  <div className="sample-grid">
                    <button className="sample-btn primary-sample" onClick={() => { setCamHidden(false); setLeftTab('camera'); if (!live) startCam(); }}>
                      <span>📷 Mulai Cepat</span>
                      <b>Scan Kamera</b>
                    </button>
                    {SAMPLE_QUESTIONS.map(s => (
                      <button key={s.tag} className="sample-btn" onClick={() => trySample(s)}>
                        <span>✦ Coba Contoh</span>
                        <b>{s.tag}</b>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Kotak Verifikasi "Soal yang Terbaca" + Edit & Kirim Ulang */}
              {parsed.transcribed && (
                <div className="transcribed-box">
                  <div className="t-head">
                    <span className="m-label">Soal yang Terbaca</span>
                    {!isBusy && !editingSoal && (
                      <button className="link-btn" style={{ fontSize: 12 }} onClick={() => { setSoalDraft(parsed.transcribed); setEditingSoal(true); }}>
                        ✎ Edit &amp; Kirim Ulang
                      </button>
                    )}
                  </div>
                  {editingSoal ? (
                    <form className="t-edit" onSubmit={resubmitEditedSoal}>
                      <textarea rows={4} value={soalDraft} onChange={e => setSoalDraft(e.target.value)} />
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="ghost sm" onClick={() => setEditingSoal(false)}>Batal</button>
                        <button type="submit" className="primary sm-btn">Kirim Ulang ke AI</button>
                      </div>
                    </form>
                  ) : (
                    <div className="t-body md"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{normalizeMath(parsed.transcribed)}</ReactMarkdown></div>
                  )}
                </div>
              )}

              {/* Kotak Highlight Khusus "Jawaban Akhir" agar langsung tertangkap dalam 1 detik */}
              {parsed.finalAns && (
                <div className="final-ans-box">
                  <span className="m-label">Jawaban Akhir</span>
                  <div className="final-ans-val md"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{normalizeMath(parsed.finalAns)}</ReactMarkdown></div>
                </div>
              )}

              {parsed.body && (
                <div className="md ans-steps">
                  <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{normalizeMath(parsed.body)}</ReactMarkdown>
                </div>
              )}

              {/* Bar Aksi di bawah jawaban AI */}
              {answer && !isBusy && (
                <div className="ans-actions">
                  <button className="ghost sm" onClick={copy}>{copied ? '✓ Tersalin' : 'Salin'}</button>
                  {activeHistId && (
                    <button className={`ghost sm ${favs.has(activeHistId) ? 'on-pill' : ''}`} onClick={() => toggleFav(activeHistId)}>
                      {favs.has(activeHistId) ? '★ Ditandai Favorit' : '☆ Tandai Favorit'}
                    </button>
                  )}
                  <button className="ghost sm" onClick={askPart}>Tanya Bagian Ini</button>
                </div>
              )}

              {chatMsgs.length > 0 && (
                <div className="chat-thread">
                  {chatMsgs.map((m, i) => (
                    <div key={i} className={`bubble ${m.role}`}>
                      <span className="b-who">{m.role === 'user' ? 'Kamu' : 'PindaiUTBK AI'}</span>
                      <div className="md">
                        {m.text
                          ? <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{normalizeMath(m.text)}</ReactMarkdown>
                          : <span className="hint">Mengetik…</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {showScrollDown && (
              <button
                type="button"
                className={`scroll-down-btn ${isBusy ? 'pulsing' : ''}`}
                onClick={() => scrollToBottom(true)}
                title="Gulir ke bawah"
                aria-label="Gulir ke pesan terbaru"
              >
                ↓
              </button>
            )}

            <form className="chat-bar" onSubmit={sendChat}>
              <input
                ref={chatInputRef}
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                placeholder={answer ? 'Tanya lanjutan tentang soal ini…' : 'Ketik pertanyaan atau soal langsung di sini…'}
                disabled={isBusy}
                maxLength={1200}
              />
              <button type="submit" className="primary sm-btn" disabled={isBusy || !chatInput.trim()}>Kirim</button>
            </form>
          </section>
        </main>

        <footer className="site-foot">
          <span>
            <b>PindaiUTBK</b> — AI Scan Soal UTBK, PDF, URL &amp; Chatbot
            {totalSolved !== null && <> · <b className="stat-num">{totalSolved.toLocaleString('id-ID')}</b> soal telah dibantu</>}
          </span>
          <span>Dibuat oleh <b>Arva</b> · <a className="link-btn" href="https://github.com/Arva671" target="_blank" rel="noreferrer">GitHub @arva671</a> · <button className="link-btn" onClick={() => setAboutOpen(true)}>Panduan &amp; Info</button></span>
        </footer>
      </div>

      {cropDraft && (
        <CropModal src={cropDraft.src} onCancel={() => setCropDraft(null)} onConfirm={confirmCrop} />
      )}

      {aboutOpen && (
        <div className="modal-bg" onClick={() => setAboutOpen(false)}>
          <div className="modal glass" onClick={e => e.stopPropagation()} role="dialog" aria-label="Tentang PindaiUTBK by Arva">
            <div className="d-head">
              <div>
                <b className="serif" style={{ fontSize: 26 }}>PindaiUTBK</b>
                <span className="by-arva" style={{ marginLeft: 10 }}>by Arva</span>
              </div>
              <button className="icon" onClick={() => setAboutOpen(false)} aria-label="Tutup">✕</button>
            </div>
            <p className="about-lead">
              <b>PindaiUTBK</b> adalah asisten belajar AI untuk menjawab dan membahas soal UTBK, matematika, fisika, kimia, biologi, penalaran, hingga tugas sekolah secara cepat dan akurat dengan rumus LaTeX.
            </p>
            <ul className="about-list">
              <li><b>Kamera HD, Crop &amp; Flash:</b> Potong &amp; putar 90° sebelum dikirim, plus deteksi wajah ML agar Auto-scan tidak memotret wajah.</li>
              <li><b>Verifikasi Soal Terbaca:</b> Koreksi angka/rumus yang terbaca AI langsung lewat tombol <em>Edit &amp; Kirim Ulang</em> tanpa foto ulang.</li>
              <li><b>Format Baku UTBK:</b> Highlight Jawaban Akhir terpisah, Konsep/Rumus, Langkah Penyelesaian LaTeX, serta Trik Cepat &amp; Pengecoh.</li>
              <li><b>Privasi 100% Terjaga:</b> Tanpa login, riwayat hanya tersimpan lokal. Dengan login opsional, riwayat disinkronkan dengan Supabase RLS ketat.</li>
            </ul>
            <div className="study-case">
              <span className="m-label">Arsitektur &amp; Study Case</span>
              <p>Client Crop/Rotate &amp; Compression (1440px JPEG 0.85) + MediaPipe ML → Rate-Limited Next.js API Route → Vision AI SSE Streaming → Transkripsi/LaTeX Renderer &amp; Supabase Auth/RLS.</p>
            </div>
            {totalSolved !== null && (
              <div className="about-credit">
                <span>Statistik Anonim</span>
                <b>{totalSolved.toLocaleString('id-ID')} soal terjawab</b>
              </div>
            )}
            <div className="about-credit">
              <span>Pembuat &amp; Repo</span>
              <a className="gh-link" href="https://github.com/Arva671/pindai-utbk" target="_blank" rel="noreferrer">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.26 5.67.42.36.79 1.06.79 2.14v3.17c0 .31.21.66.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>
                <b>Arva · github.com/Arva671/pindai-utbk</b>
              </a>
            </div>
          </div>
        </div>
      )}

      {authOpen && (
        <div className="modal-bg" onClick={() => setAuthOpen(false)}>
          <div className="modal glass" onClick={e => e.stopPropagation()} role="dialog" aria-label="Akun PindaiUTBK">
            <div className="d-head">
              <b className="serif" style={{ fontSize: 24 }}>{user ? 'Akun Tersambung' : authMode === 'login' ? 'Masuk ke PindaiUTBK' : 'Daftar Akun'}</b>
              <button className="icon" onClick={() => setAuthOpen(false)} aria-label="Tutup">✕</button>
            </div>
            {user ? (
              <>
                <p className="about-lead">Masuk sebagai <b>{user.email}</b>. Riwayat soalmu otomatis tersinkron aman antar HP &amp; laptop dan dilindungi RLS ketat.</p>
                <button className="ghost danger-btn" onClick={handleLogout}>Keluar dari akun</button>
              </>
            ) : (
              <>
                <p className="hint">Opsional — tanpa login aplikasi tetap 100% bisa dipakai gratis &amp; privat lokal. Login hanya jika ingin sinkron riwayat antar perangkat.</p>
                <button className="google-btn" onClick={handleGoogleAuth} disabled={authBusy}>
                  <svg viewBox="0 0 24 24" width="18" height="18"><path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"/><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"/><path fill="#FBBC05" d="M5.3 14.8c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L1.6 7.4C.6 9.3 0 11.4 0 13.5s.6 4.2 1.6 6.1l3.7-2.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5L1.6 17.1C3.5 21 7.4 24 12 24z"/></svg>
                  Lanjutkan dengan Google
                </button>
                <div className="auth-sep"><span>atau email</span></div>
                <form className="auth-form" onSubmit={handleAuthSubmit}>
                  <input type="email" required placeholder="Email kamu" value={authEmail} onChange={e => setAuthEmail(e.target.value)} />
                  <input type="password" required minLength={6} placeholder="Password (min. 6 karakter)" value={authPass} onChange={e => setAuthPass(e.target.value)} />
                  <button type="submit" className="primary" disabled={authBusy}>{authBusy ? 'Memproses…' : authMode === 'login' ? 'Masuk' : 'Daftar'}</button>
                </form>
                {authMsg && <p className="hint" style={{ color: 'var(--accent)' }}>{authMsg}</p>}
                <p className="hint" style={{ textAlign: 'center' }}>
                  {authMode === 'login' ? 'Belum punya akun? ' : 'Sudah punya akun? '}
                  <button className="link-btn" onClick={() => { setAuthMode(m => m === 'login' ? 'signup' : 'login'); setAuthMsg(''); }}>
                    {authMode === 'login' ? 'Daftar di sini' : 'Masuk di sini'}
                  </button>
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* Sidebar Riwayat */}
      <aside className={`drawer glass ${drawer ? 'open' : ''}`} aria-hidden={!drawer}>
        <button className="hist-edge-toggle" onClick={() => setDrawer(v => !v)} title={drawer ? 'Sembunyikan riwayat' : 'Buka riwayat'} aria-label={drawer ? 'Sembunyikan riwayat' : 'Buka riwayat'}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            {drawer ? <polyline points="9 6 15 12 9 18" /> : <polyline points="15 6 9 12 15 18" />}
          </svg>
        </button>
        <div className="drawer-scroll">
          <div className="d-head">
            <div>
              <b className="serif">Riwayat</b>
              <span className="db-pill" style={{ marginLeft: 8 }}>{user ? '☁ Sinkron · Privat' : '🔒 Privat · Lokal'}</span>
            </div>
            <span>
              {shownHist.length > 0 && <button className="ghost sm" onClick={clearCurrentTab}>Hapus {histTab === 'answer' ? 'jawaban' : 'eror'}</button>}
              {' '}
              <button className="icon" onClick={() => setDrawer(false)} aria-label="Tutup">✕</button>
            </span>
          </div>
          <div className="h-tabs" role="tablist">
            <button role="tab" aria-selected={histTab === 'answer'} className={histTab === 'answer' ? 'active' : ''} onClick={() => setHistTab('answer')}>
              Jawaban <span>{ansHist.length}</span>
            </button>
            <button role="tab" aria-selected={histTab === 'error'} className={histTab === 'error' ? 'active err-tab' : ''} onClick={() => setHistTab('error')}>
              Eror <span>{errHist.length}</span>
            </button>
          </div>
          <div className="h-search">
            <input
              value={histQuery}
              onChange={e => setHistQuery(e.target.value)}
              placeholder="Cari soal di riwayat…"
            />
            {histTab === 'answer' && (
              <button type="button" className={`ghost sm ${favOnly ? 'on-pill' : ''}`} onClick={() => setFavOnly(v => !v)} title="Filter hanya favorit">
                ★
              </button>
            )}
          </div>
          {!shownHist.length && <p className="hint">{histQuery || favOnly ? 'Tidak ada soal yang cocok.' : histTab === 'answer' ? 'Belum ada riwayat jawaban.' : 'Belum ada riwayat eror.'}</p>}
          {shownHist.map(x => {
            const k = histKey(x);
            const isErr = histType(x) === 'error';
            const preview = x.err ? x.err : (x.ans || '').replace(/\[\/?SOAL_TERBACA\]|[*#$]/gi, '').slice(0, 140);
            const chatCount = Array.isArray(x.messages) ? x.messages.length : 0;
            return (
              <div key={k} className={`h-item ${isErr ? 'is-err' : ''}`} onClick={() => openHistItem(x)}>
                {x.img ? <img src={x.img} alt="" /> : <div className="h-thumb-tag">{x.sourceType === 'pdf' ? 'PDF' : x.sourceType === 'url' ? 'URL' : 'TXT'}</div>}
                <div>
                  <div className="h-meta">
                    <small>{new Date(x.t).toLocaleString('id-ID')}</small>
                    {favs.has(k) && <span className="h-fav">★ Favorit</span>}
                    {chatCount > 0 && <span className="h-chat">💬 {chatCount}</span>}
                    {isErr && <span className="h-tag">{x.reason || (x.err ? 'Eror' : 'Kurang lengkap')}</span>}
                  </div>
                  <p><b>{displayTitle(x)}</b>{preview ? ` — ${preview}` : ''}</p>
                </div>
              </div>
            );
          })}
        </div>
      </aside>
      <canvas ref={canvas} hidden />
    </>
  );
}
