import { useEffect, useState } from 'react';
import { Bookmark, LogOut, MapPin, Pencil, Trash2 } from 'lucide-react';
import { api } from '../courseworkApi.js';
import PanelDialog from './PanelDialog.jsx';

function SavedTrips({ onOpenTrip }) {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState(null);
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    api('/account/trips', { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setTrips(data.trips);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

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
    <section className="saved-trips" aria-label="Сохранённые поездки">
      <h3><Bookmark size={18} /> Сохранённые поездки</h3>
      {loading && <p role="status">Загружаем поездки…</p>}
      {error && <p className="dialog-error" role="alert">{error}</p>}
      {!loading && !error && !trips.length && <p>Постройте маршрут и сохраните поездку.</p>}
      {trips.map((trip) => editing?.id === trip.id ? (
        <form className="trip-rename" key={trip.id} onSubmit={(event) => { event.preventDefault(); void changeTrip(trip.id, 'rename'); }}>
          <label htmlFor="rename-trip">Название поездки</label>
          <input id="rename-trip" value={editing.name} maxLength={100} required onChange={(event) => setEditing({ id: trip.id, name: event.target.value })} />
          <div className="trip-rename-actions">
            <button type="submit" className="small-primary" disabled={pendingId !== null}>Сохранить</button>
            <button type="button" className="connect-link" onClick={() => setEditing(null)} disabled={pendingId !== null}>Отмена</button>
          </div>
        </form>
      ) : (
        <div className="saved-trip-row" key={trip.id}>
          <button type="button" className="saved-trip-name" disabled={pendingId !== null} onClick={() => changeTrip(trip.id, 'open')}>
            <MapPin size={16} /><span>{trip.name}</span>
          </button>
          <button className="icon-inline" type="button" title="Переименовать" aria-label={'Переименовать ' + trip.name} disabled={pendingId !== null}
            onClick={() => setEditing({ id: trip.id, name: trip.name })}><Pencil size={16} /></button>
          <button className="icon-inline danger-icon" type="button" title="Удалить" aria-label={'Удалить ' + trip.name} disabled={pendingId !== null}
            onClick={() => changeTrip(trip.id, 'delete')}><Trash2 size={16} /></button>
        </div>
      ))}
    </section>
  );
}

export default function AccountDialog({ account, onClose, onOpenTrip, saveTrip, onSave, onLogin }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = account.user ? saveTrip ? 'Сохранить поездку' : 'Мой аккаунт' : register ? 'Создать аккаунт' : 'Войти в аккаунт';

  async function perform(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function authenticate(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void perform(async () => {
      await account.signIn(fields.get('email'), fields.get('password'), register);
      onLogin?.();
    });
  }

  function save(event) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get('name').trim();
    void perform(async () => {
      await account.saveTrip(name, saveTrip);
      onSave();
    });
  }

  return (
    <PanelDialog title={title} titleId="account-title" onClose={onClose}>
      {!account.user ? (
        <form className="dialog-form" onSubmit={authenticate}>
          <label htmlFor="account-email">Почта</label>
          <input id="account-email" name="email" type="email" maxLength={254} required autoComplete="email" />
          <label htmlFor="account-password">Пароль</label>
          <input id="account-password" name="password" type="password" minLength={register ? 8 : undefined} required
            autoComplete={register ? 'new-password' : 'current-password'} />
          <button type="submit" className="primary-button" disabled={busy}>{register ? 'Зарегистрироваться' : 'Войти'}</button>
          <button className="text-button" type="button" disabled={busy} onClick={() => { setError(''); setRegister(!register); }}>
            {register ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}
          </button>
        </form>
      ) : saveTrip ? (
        <form className="dialog-form" onSubmit={save}>
          <label htmlFor="save-trip-name">Название</label>
          <input id="save-trip-name" name="name" placeholder="Например, поездка на выходные" required maxLength={100} />
          <button type="submit" className="primary-button" disabled={busy}><Bookmark size={17} /> Сохранить</button>
        </form>
      ) : (
        <>
          <div className="account-summary">
            <span>{account.user.email}</span>
            <button className="connect-link" type="button" onClick={() => perform(account.signOut)} disabled={busy}>
              <LogOut size={15} /> Выйти
            </button>
          </div>
          <SavedTrips onOpenTrip={onOpenTrip} />
        </>
      )}
      {error && <p className="dialog-error" role="alert">{error}</p>}
    </PanelDialog>
  );
}
