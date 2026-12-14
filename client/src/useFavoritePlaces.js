import { useEffect, useState } from 'react';
import { api } from './courseworkApi.js';

const empty = [];
const path = '/account/places';

export function useFavoritePlaces(userId) {
  const [snapshot, setSnapshot] = useState(null);
  const [revision, setRevision] = useState(0);
  const current = snapshot?.userId === userId && snapshot?.revision === revision ? snapshot : null;

  useEffect(() => {
    if (!userId) return undefined;
    const request = new AbortController();
    api(path, { signal: request.signal }).then(({ places }) => {
      if (!request.signal.aborted) setSnapshot({ userId, revision, places });
    }).catch((failure) => {
      if (!request.signal.aborted) setSnapshot({ userId, revision, places: empty, error: failure.message });
    });
    return () => request.abort();
  }, [userId, revision]);

  async function save(id, body) {
    const { place } = await api(id ? `${path}/${id}` : path, { method: id ? 'PUT' : 'POST', body });
    setSnapshot((previous) => previous?.userId === userId && previous.revision === revision ? {
      ...previous,
      places: id ? previous.places.map((item) => item.id === id ? place : item) : [place, ...previous.places],
    } : previous);
  }

  async function remove(id) {
    await api(`${path}/${id}`, { method: 'DELETE' });
    setSnapshot((previous) => previous?.userId === userId && previous.revision === revision ? {
      ...previous,
      places: previous.places.filter((place) => place.id !== id),
    } : previous);
  }

  return {
    places: current?.places ?? empty,
    loading: Boolean(userId && !current),
    error: current?.error,
    retry: () => setRevision((value) => value + 1),
    save,
    remove,
  };
}
