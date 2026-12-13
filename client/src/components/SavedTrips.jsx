import { useEffect, useState } from 'react';
import { MapPin, Pencil, Trash2 } from 'lucide-react';
import { api } from '../courseworkApi.js';

export default function SavedTrips({ onOpenTrip, revision }) {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState(null);
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api('/account/trips', { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setTrips(data.trips);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [revision]);

  async function changeTrip(id, action) {
    setPendingId(id);
    setError('');
    try {
      if (action === 'open') {
        await onOpenTrip(trips.find((trip) => trip.id === id));
      } else if (action === 'delete') {
        await api('/account/trips/' + id, { method: 'DELETE' });
        setTrips((current) => current.filter((trip) => trip.id !== id));
      } else {
        const data = await api('/account/trips/' + id, { method: 'PATCH', body: { name: editing.name.trim() } });
        setTrips((current) => current.map((trip) => trip.id === id ? data.trip : trip));
        setEditing(null);
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="saved-routes-list">
      {loading && <p role="status">Загружаем поездки…</p>}
      {error && <p className="dialog-error" role="alert">{error}</p>}
      {!loading && !error && !trips.length && <p>Здесь появятся добавленные маршруты.</p>}
      {trips.map((trip) => editing?.id === trip.id ? (
        <form className="trip-rename" key={trip.id} onSubmit={(event) => { event.preventDefault(); void changeTrip(trip.id, 'rename'); }}>
          <label htmlFor="rename-trip">Название маршрута</label>
          <input id="rename-trip" value={editing.name} maxLength={100} required onChange={(event) => setEditing({ id: trip.id, name: event.target.value })} />
          <div className="trip-rename-actions">
            <button type="submit" className="small-primary" disabled={loading || pendingId !== null}>Сохранить</button>
            <button type="button" className="connect-link" onClick={() => setEditing(null)} disabled={loading || pendingId !== null}>Отмена</button>
          </div>
        </form>
      ) : (
        <div className="saved-trip-row" key={trip.id}>
          <button type="button" className="saved-trip-name" disabled={loading || pendingId !== null} onClick={() => changeTrip(trip.id, 'open')}>
            <MapPin size={16} /><span>{trip.name}</span>
          </button>
          <button className="icon-inline" type="button" title="Переименовать" aria-label={'Переименовать ' + trip.name} disabled={loading || pendingId !== null}
            onClick={() => setEditing({ id: trip.id, name: trip.name })}><Pencil size={16} /></button>
          <button className="icon-inline danger-icon" type="button" title="Удалить" aria-label={'Удалить ' + trip.name} disabled={loading || pendingId !== null}
            onClick={() => changeTrip(trip.id, 'delete')}><Trash2 size={16} /></button>
        </div>
      ))}
    </div>
  );
}
