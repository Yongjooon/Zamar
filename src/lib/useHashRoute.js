import { useEffect, useState } from 'react';

const routes = {
  positions: '#/',
  setlist: '#/setlist',
  board: '#/board',
  boardWrite: '#/board/write',
  password: '#/password',
  admin: '#/admin',
  account: '#/account',
};

function routeFor(hash) {
  const path = hash.split('?')[0];
  if (path === '#/chat') return 'board';
  return Object.keys(routes).find((route) => routes[route] === path) ?? 'positions';
}

export function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return routeFor(hash);
}
