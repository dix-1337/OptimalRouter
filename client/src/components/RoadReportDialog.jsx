import { useState } from 'react';
import { categories, hoursActive, maxNote } from '../../../config/roadReports.json';
import PanelDialog from './PanelDialog.jsx';

export default function RoadReportDialog({ point, onClose, onPublish }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      await onPublish({ point, category: fields.get('category'), note: fields.get('note').trim() });
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PanelDialog title="Сообщить о дорожном событии" titleId="report-title" onClose={onClose}>
      <p>Отметка будет видна на карте {hoursActive} часа.</p>
      <form className="dialog-form" onSubmit={submit}>
        <label htmlFor="report-category">Тип события</label>
        <select id="report-category" name="category" required>
          {Object.entries(categories).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select>
        <label htmlFor="report-note">Короткое описание</label>
        <input id="report-note" name="note" maxLength={maxNote} placeholder="Например, перекрыта правая полоса" />
        <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Публикуем…' : 'Опубликовать'}</button>
      </form>
      {error && <p className="dialog-error" role="alert">{error}</p>}
    </PanelDialog>
  );
}
