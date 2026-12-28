// Klien ringan Supabase REST (tanpa ketergantungan paket tambahan) dengan fallback otomatis ke localStorage.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(URL && KEY);

export function getClientId() {
  if (typeof window === 'undefined') return 'server';
  let id = localStorage.getItem('pindai_client_id');
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : 'cid_' + Math.random().toString(36).slice(2) + Date.now());
    localStorage.setItem('pindai_client_id', id);
  }
  return id;
}

const headers = () => ({
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
});

export async function fetchScans() {
  if (!isSupabaseConfigured) return null;
  try {
    const cid = encodeURIComponent(getClientId());
    const r = await fetch(`${URL}/rest/v1/scans?client_id=eq.${cid}&order=created_at.desc&limit=40`, { headers: headers() });
    if (!r.ok) return null;
    const rows = await r.json();
    return rows.map(row => ({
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
    }));
  } catch {
    return null;
  }
}

export async function saveScan(item) {
  if (!isSupabaseConfigured) return false;
  try {
    const r = await fetch(`${URL}/rest/v1/scans`, {
      method: 'POST',
      headers: { ...headers(), Prefer: 'return=minimal' },
      body: JSON.stringify({
        client_id: getClientId(),
        source_type: item.sourceType || 'camera',
        source_title: item.title || '',
        source_url: item.url || '',
        preview_data: (item.img || '').slice(0, 65000),
        answer_md: item.ans || '',
        error_msg: item.err || '',
        status: item.type || 'answer',
        reason: item.reason || '',
      }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function clearScansByStatus(status) {
  if (!isSupabaseConfigured) return false;
  try {
    const cid = encodeURIComponent(getClientId());
    const r = await fetch(`${URL}/rest/v1/scans?client_id=eq.${cid}&status=eq.${encodeURIComponent(status)}`, {
      method: 'DELETE',
      headers: headers(),
    });
    return r.ok;
  } catch {
    return false;
  }
}
