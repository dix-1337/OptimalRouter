import { useState } from 'react';
import { Crosshair, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';

export default function FavoritePlaces({ favorites, draft, picking, onChange, onPick }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const blocked = pending || favorites.loading || Boolean(favorites.error);

  function open(place) {
    setError('');
    onChange(place ? { id: place.id, name: place.name, lat: String(place.point.lat), lng: String(place.point.lng) }
      : { name: '', lat: '', lng: '' });
  }

  async function change(action) {
    setError('');
    setPending(true);
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const { id, name, lat, lng } = draft;
    void change(async () => {
      await favorites.save(id, {
        name: name.trim(),
        point: { lat: Number(lat.replace(',', '.')), lng: Number(lng.replace(',', '.')) },
      });
      onChange(null);
    });
  }

  return (
    <section className="saved-routes-panel" aria-labelledby="favorite-places-title">
      <div className="section-head">
        <h2 id="favorite-places-title">Избранные места</h2>
        <button className="connect-link" type="button" onClick={() => open()} disabled={blocked || Boolean(draft)}>
          <Plus size={16} /> Добавить место
        </button>
      </div>
      {favorites.loading && <p className="saved-routes-note" role="status">Загружаем места…</p>}
      {favorites.error && <div className="saved-routes-list">
        <p className="dialog-error" role="alert">{favorites.error}</p>
        <button className="connect-link" type="button" onClick={favorites.retry}>Повторить</button>
      </div>}
      {error && <p className="dialog-error" role="alert">{error}</p>}
      {draft && <form className="trip-rename favorite-form" aria-label="Данные избранного места" onSubmit={submit}>
        <label htmlFor="favorite-name">Название места</label>
        <input id="favorite-name" value={draft.name} required maxLength={100}
          onChange={(event) => onChange({ ...draft, name: event.target.value })} />
        <div className="favorite-coordinates">
          <label>Широта <input value={draft.lat} required inputMode="decimal" maxLength={24}
            pattern="-?[0-9]+([.,][0-9]+)?" onChange={(event) => onChange({ ...draft, lat: event.target.value })} /></label>
          <label>Долгота <input value={draft.lng} required inputMode="decimal" maxLength={24}
            pattern="-?[0-9]+([.,][0-9]+)?" onChange={(event) => onChange({ ...draft, lng: event.target.value })} /></label>
        </div>
        <button type="button" className="connect-link" aria-pressed={picking} onClick={onPick} disabled={pending}>
          <Crosshair size={16} /> Указать место на карте
        </button>
        <div className="trip-rename-actions">
          <button type="submit" className="small-primary" disabled={blocked}>Сохранить место</button>
          <button type="button" className="connect-link" disabled={pending} onClick={() => { setError(''); onChange(null); }}>Отмена</button>
        </div>
      </form>}
      <div className="saved-routes-list">
        {!blocked && !draft && !favorites.places.length && <p>Добавьте часто используемые адреса и выбирайте их при построении маршрута.</p>}
        {favorites.places.map((place) => (
          <div className="saved-trip-row" key={place.id}>
            <div className="favorite-place-name">
              <MapPin size={16} /><span><strong>{place.name}</strong><small>{place.point.lat.toFixed(5)}, {place.point.lng.toFixed(5)}</small></span>
            </div>
            <button type="button" className="icon-inline" aria-label={'Изменить место ' + place.name} disabled={blocked || Boolean(draft)}
              onClick={() => open(place)}><Pencil size={16} /></button>
            <button type="button" className="icon-inline danger-icon" aria-label={'Удалить место ' + place.name} disabled={blocked || Boolean(draft)}
              onClick={() => change(() => favorites.remove(place.id))}><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
    </section>
  );
}
