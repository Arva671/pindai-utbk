// Rate limiter ringan berbasis sliding window per IP untuk melindungi kuota API key.
const buckets = new Map();

export function getClientIp(req) {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'local';
}

export function checkRateLimit(key, limit, windowMs = 60_000) {
  const now = Date.now();
  const cutoff = now - windowMs;
  let hits = buckets.get(key);
  if (!hits) {
    hits = [];
    buckets.set(key, hits);
  }
  while (hits.length && hits[0] <= cutoff) hits.shift();

  if (hits.length >= limit) {
    const retrySec = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retrySec };
  }
  hits.push(now);

  // Bersihkan map jika terlalu besar agar memori tetap kecil
  if (buckets.size > 500) {
    for (const [k, v] of buckets) {
      if (!v.length || v[v.length - 1] <= cutoff) buckets.delete(k);
    }
  }
  return { allowed: true, remaining: limit - hits.length, retrySec: 0 };
}
