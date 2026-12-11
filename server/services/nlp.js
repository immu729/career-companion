const BASE = () => (process.env.NLP_URL || 'http://127.0.0.1:8009').replace(/\/$/, '');

async function request(path, data, timeout = 9000) {
  const options = { signal: AbortSignal.timeout(timeout) };
  if (data) Object.assign(options, {
    method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' },
  });
  const response = await fetch(BASE() + path, options);
  if (!response.ok) throw new Error('NLP unavailable');
  return response.status === 204 ? null : response.json();
}

async function comparison(payload) {
  if (payload.method === 'keyword') return keyword('Canonical keyword mode was requested.');
  try {
    return await request('/compare', payload);
  } catch {
    return keyword('The local NLP service is unavailable or timed out.');
  }
}

function keyword(reason) {
  return { mode: 'keyword', model: 'Canonical skill dictionary', revision: 'boundary-v2', reason, results: [] };
}

function health() {
  return request('/health', null, 700).catch(() => ({ ready: false, embeddingReady: false, reason: 'The NLP service did not respond.' }));
}

function invalidate(key) {
  return request('/invalidate', { key }, 750).catch(() => null);
}

module.exports = { comparison, health, invalidate, keyword };
