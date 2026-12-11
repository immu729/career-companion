import { useCallback, useEffect, useState } from 'react';
import { api } from './client';

export function useQuery(path) {
  const [state, setState] = useState({ data: null, error: '', path: null, revision: 0 });
  const [revision, refresh] = useState(0);
  const reload = useCallback(() => refresh((value) => value + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then(
      (data) => setState({ data, error: '', path, revision }),
      (error) => {
        if (!controller.signal.aborted) setState({ data: null, error: error.message, path, revision });
      },
    );
    return () => controller.abort();
  }, [path, revision]);
  return { ...state, loading: Boolean(path && (state.path !== path || state.revision !== revision)), reload };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  async function run(callback, message = '') {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await callback();
      setSuccess(message);
      return result;
    } catch (failure) {
      setError(failure.message || 'The request could not be completed.');
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, success, setError, run };
}
