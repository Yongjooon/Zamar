import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from './session.js';
import { subscribeForeground } from './push.js';

export function useNotifications(uid) {
  const [result, setResult] = useState({ notifications: [], unreadCount: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestVersion = useRef(0);
  const feedVersion = useRef(null);
  const refresh = useCallback(async (signal) => {
    const version = ++requestVersion.current;
    const path = '/api/notifications' + (feedVersion.current ? '?version=' + encodeURIComponent(feedVersion.current) : '');
    const next = await apiRequest(path, { authorized: true, signal });
    if (!signal?.aborted && version === requestVersion.current) {
      feedVersion.current = next.version;
      setResult((current) => {
        const notifications = (next.unchanged ? current.notifications : next.notifications).filter((item) => item.expiresAt > Date.now());
        return { notifications, unreadCount: notifications.filter((item) => !item.read).length };
      });
      setError('');
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    function reload() {
      if (document.hidden) return;
      refresh(controller.signal).catch((error) => { if (!controller.signal.aborted) setError(error.message); });
    }
    reload();
    const timer = setInterval(reload, 60000);
    window.addEventListener('focus', reload);
    window.addEventListener('zamar:data-changed', reload);
    document.addEventListener('visibilitychange', reload);
    let unsubscribe;
    let subscriptionVersion = 0;
    function connectPush() {
      const version = ++subscriptionVersion;
      unsubscribe?.();
      subscribeForeground(uid, reload)
        .then((stop) => { if (controller.signal.aborted || version !== subscriptionVersion) stop(); else unsubscribe = stop; })
        .catch((error) => {
          if (!controller.signal.aborted && version === subscriptionVersion) {
            window.dispatchEvent(new CustomEvent('zamar:push-status', { detail: { uid, error: error.message } }));
          }
        });
    }
    connectPush();
    window.addEventListener('zamar:push-changed', connectPush);
    return () => {
      controller.abort(); clearInterval(timer); unsubscribe?.();
      window.removeEventListener('focus', reload);
      window.removeEventListener('zamar:data-changed', reload);
      window.removeEventListener('zamar:push-changed', connectPush);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [refresh, uid]);

  const update = useCallback(async (method, id, all = false) => {
    setBusy(true); setError('');
    try {
      await apiRequest('/api/notifications', { authorized: true, method, data: { id, all } });
      await refresh();
    } catch (error) { setError(error.message); throw error; }
    finally { setBusy(false); }
  }, [refresh]);
  const read = useCallback((id) => update('PATCH', id), [update]);
  return { ...result, error, busy, refresh, read, readAll: () => update('PATCH', undefined, true), remove: (id) => update('DELETE', id), removeAll: () => update('DELETE', undefined, true) };
}
