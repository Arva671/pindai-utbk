'use client';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(URL && KEY);
export const supabase = isSupabaseConfigured
  ? createClient(URL, KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export async function consumeOAuthHash() {
  if (!supabase || typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  if (!hash.includes('access_token=')) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token || !refresh_token) return null;
  const { data } = await supabase.auth.setSession({ access_token, refresh_token });
  // Bersihkan #access_token=... dari address bar setelah sesi berhasil dipasang
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return data?.session?.user || null;
}

/* ---- Statistik Anonim (hanya angka total, tanpa isi soal/chat) ---- */
export async function getTotalSolved() {
  if (!supabase) return null;
  const { data, error } = await supabase.from('stats').select('total_solved').eq('id', 1).maybeSingle();
  if (error || !data) return null;
  return Number(data.total_solved) || 0;
}

export async function incrementSolved() {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('increment_solved');
  if (error) return null;
  return Number(data) || null;
}

/* ---- Riwayat Privat per Akun (RLS: auth.uid() = user_id) ---- */
export async function fetchUserScans() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('user_scans')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(40);
  if (error || !data) return [];
  return data.map(row => ({
    id: row.id,
    t: new Date(row.created_at).getTime(),
    sourceType: row.source_type,
    title: row.source_title,
    url: row.source_url,
    img: row.preview_data,
    ans: row.answer_md,
    err: row.error_msg,
    type: row.status,
    reason: row.reason,
    messages: Array.isArray(row.messages) ? row.messages : [],
  }));
}

export async function saveUserScan(userId, item) {
  if (!supabase || !userId) return false;
  const payload = {
    user_id: userId,
    source_type: item.sourceType || 'camera',
    source_title: item.title || '',
    source_url: item.url || '',
    preview_data: (item.img || '').slice(0, 65000),
    answer_md: item.ans || '',
    error_msg: item.err || '',
    status: item.type || 'answer',
    reason: item.reason || '',
    messages: Array.isArray(item.messages) ? item.messages : [],
  };
  if (item.id && /^[0-9a-f-]{36}$/i.test(item.id)) payload.id = item.id;
  const { error } = await supabase.from('user_scans').insert(payload);
  if (error) {
    // Fallback jika kolom messages belum dimigrasi di DB
    delete payload.messages;
    const retry = await supabase.from('user_scans').insert(payload);
    return !retry.error;
  }
  return true;
}

export async function updateUserScanMessages(userId, scanId, messages) {
  if (!supabase || !userId || !scanId || !/^[0-9a-f-]{36}$/i.test(String(scanId))) return false;
  const { error } = await supabase
    .from('user_scans')
    .update({ messages: Array.isArray(messages) ? messages : [], updated_at: new Date().toISOString() })
    .eq('id', scanId)
    .eq('user_id', userId);
  return !error;
}

export async function clearUserScansByStatus(userId, status) {
  if (!supabase || !userId) return false;
  const { error } = await supabase.from('user_scans').delete().eq('user_id', userId).eq('status', status);
  return !error;
}

/* ---- Auth (Google OAuth + Email/Password) ---- */
export async function signInWithGoogle() {
  if (!supabase) return { error: { message: 'Supabase belum dikonfigurasi.' } };
  const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
  return supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
}

export async function signInWithEmail(email, password) {
  if (!supabase) return { error: { message: 'Supabase belum dikonfigurasi.' } };
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUpWithEmail(email, password) {
  if (!supabase) return { error: { message: 'Supabase belum dikonfigurasi.' } };
  const emailRedirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
  return supabase.auth.signUp({ email, password, options: { emailRedirectTo } });
}

export async function updateUserNickname(nickname) {
  if (!supabase) return { error: null };
  return supabase.auth.updateUser({ data: { nickname: String(nickname || '').trim().slice(0, 32) } });
}

export async function signOutUser() {
  if (!supabase) return;
  try { await supabase.auth.signOut({ scope: 'global' }); } catch {}
  try { await supabase.auth.signOut({ scope: 'local' }); } catch {}
  if (typeof window !== 'undefined') {
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('sb-') && k.endsWith('-auth-token')) localStorage.removeItem(k);
      }
      sessionStorage.clear();
    } catch {}
  }
}
