import { useState } from 'react';
import { ArrowRight, MailCheck } from 'lucide-react';
import { api } from '../courseworkApi.js';
import './EmailConfirmation.css';

export default function EmailConfirmation() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const validLink = /^[\w-]{43}$/u.test(token);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await api('/account/confirm-email', { method: 'POST', body: { token } });
      window.history.replaceState(null, '', window.location.pathname);
      setConfirmed(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="email-confirmation">
      <section className="email-confirmation-card" aria-labelledby="email-confirmation-title">
        <span className="dialog-icon"><MailCheck size={24} /></span>
        <h1 id="email-confirmation-title">Подтверждение почты</h1>
        {confirmed ? <p role="status">Почта подтверждена. Теперь можно войти в аккаунт.</p>
          : validLink ? <p>Подтвердите адрес, чтобы завершить регистрацию.</p>
            : <p role="alert">Ссылка недействительна. Откройте ссылку из письма или повторите регистрацию.</p>}
        {error && <p className="dialog-error" role="alert">{error}</p>}
        <div className="email-confirmation-actions">
          {validLink && !confirmed && (
            <button type="button" className="primary-button" disabled={busy} onClick={confirm}>
              {busy ? 'Подтверждаем…' : 'Подтвердить почту'}
            </button>
          )}
          <a className="connect-link" href="/">На главную <ArrowRight size={16} /></a>
        </div>
      </section>
    </main>
  );
}