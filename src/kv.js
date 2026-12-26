// Upstash Redis over HTTP on Vercel, an in-memory stand-in for local runs and tests.
const env = process.env;

export function upstash(url = env.KV_REST_API_URL, token = env.KV_REST_API_TOKEN) {
  return async (commands) => {
    if (!url || !token) throw new Error('KV_REST_API_URL / KV_REST_API_TOKEN missing');
    const res = await fetch(`${url}/multi-exec`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(commands), signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`redis ${res.status}`);
    return (await res.json()).map((x) => {
      if (x.error) throw new Error('redis command failed');
      return x.result;
    });
  };
}

export function memoryKv() {
  const data = new Map();
  const hash = (k) => { if (!data.has(k)) data.set(k, new Map()); return data.get(k); };
  const list = (k) => { if (!data.has(k)) data.set(k, []); return data.get(k); };
  const ops = {
    GET: (k) => data.get(k) ?? null,
    SET: (k, v, ...opt) => { if (opt.includes('NX') && data.has(k)) return null; data.set(k, String(v)); return 'OK'; },
    DEL: (k) => Number(data.delete(k)),
    INCR: (k) => { const n = Number(data.get(k) || 0) + 1; data.set(k, String(n)); return n; },
    EXPIRE: () => 1, PERSIST: () => 1,
    HSET: (k, ...kv) => { let n = 0; for (let i = 0; i < kv.length; i += 2) { n += !hash(k).has(String(kv[i])); hash(k).set(String(kv[i]), String(kv[i + 1])); } return n; },
    HSETNX: (k, f, v) => { if (hash(k).has(f)) return 0; hash(k).set(f, String(v)); return 1; },
    HINCRBY: (k, f, n) => { const v = Number(hash(k).get(f) || 0) + n; hash(k).set(f, String(v)); return v; },
    HGETALL: (k) => [...(data.get(k) || [])].flat(),
    HVALS: (k) => [...(data.get(k)?.values() || [])],
    LREM: (k, _n, v) => { data.set(k, list(k).filter((x) => x !== v)); return 0; },
    LPUSH: (k, v) => list(k).unshift(v),
    LTRIM: (k, a, b) => { data.set(k, list(k).slice(a, b + 1)); return 'OK'; },
    LRANGE: (k, a, b) => (data.get(k) || []).slice(a, b + 1),
  };
  return async (commands) => commands.map(([op, ...args]) => ops[op](...args));
}
