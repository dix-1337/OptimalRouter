import { useEffect, useState } from 'react';
import { api, savedWaypoint } from './courseworkApi.js';

export function useAccount() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const handleBan = () => setUser(null);
    window.addEventListener('coursework:account-banned', handleBan);
    api('/account/session', { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setUser(data.user);
    }).catch(() => {}).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => {
      controller.abort();
      window.removeEventListener('coursework:account-banned', handleBan);
    };
  }, []);

  function register(email, password) {
    return api('/account/register', { method: 'POST', body: { email, password } });
  }

  async function signIn(email, password) {
    const data = await api('/account/login', { method: 'POST', body: { email, password } });
    setUser(data.user);
  }

  async function signOut() {
    await api('/account/logout', { method: 'POST' });
    setUser(null);
  }

  async function saveTrip(name, trip) {
    return api('/account/trips', {
      method: 'POST',
      body: { name, origin: savedWaypoint(trip.origin), destination: savedWaypoint(trip.destination) },
    });
  }

  return { user, loading, register, signIn, signOut, saveTrip };
}
