const base = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export async function api(path, { method = 'GET', data, signal, quiet = false, file = false } = {}) {
  const response = await fetch(base + path, {
    method, signal, credentials: 'same-origin',
    ...(data instanceof FormData ? { body: data } : data === undefined ? {} : {
      body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' },
    }),
  });
  if (!response.ok) {
    if (response.status === 401 && !quiet) window.dispatchEvent(new Event('career-session-expired'));
    const body = await response.json().catch(() => null);
    throw new Error(body?.error?.message || (response.status === 503 ? 'The service is temporarily unavailable.' : 'The request could not be completed.'));
  }
  if (response.status === 204) return null;
  return file ? response.blob() : response.json();
}

export async function download(path, name) {
  const blob = await api(path, { file: true });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
