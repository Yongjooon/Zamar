import { useEffect, useState } from 'react';
import { apiRequest } from './session.js';

export function useMembers() {
  const [result, setResult] = useState({ members: null, error: '' });
  useEffect(() => {
    let controller;
    function reload() {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      apiRequest('/api/members', { authorized: true, signal: request.signal })
        .then(({ members }) => { if (!request.signal.aborted) setResult({ members, error: '' }); })
        .catch((error) => { if (!request.signal.aborted) setResult((current) => ({ ...current, error: error.message })); });
    }
    reload();
    const timer = setInterval(reload, 60000);
    window.addEventListener('focus', reload);
    window.addEventListener('zamar:members-changed', reload);
    document.addEventListener('visibilitychange', reload);
    return () => {
      controller?.abort(); clearInterval(timer);
      window.removeEventListener('focus', reload);
      window.removeEventListener('zamar:members-changed', reload);
      document.removeEventListener('visibilitychange', reload);
    };
  }, []);
  return result;
}
