import { useCallback, useEffect, useState } from 'react';

// Advance from the server's clock using monotonic elapsed time on this device.
export function useServerClock() {
  const [clock, setClock] = useState(() => ({ now: Date.now(), receivedAt: performance.now(), elapsed: 0 }));
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock((current) => ({ ...current, elapsed: performance.now() - current.receivedAt }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const syncClock = useCallback((serverNow) => {
    setClock({ now: serverNow, receivedAt: performance.now(), elapsed: 0 });
  }, []);
  return [clock.now + clock.elapsed, syncClock];
}
