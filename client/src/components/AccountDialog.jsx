import { useState } from 'react';
import { Eye, EyeOff, LogOut, Plus } from 'lucide-react';
import PanelDialog from './PanelDialog.jsx';

export default function AccountDialog({ account, onClose, saveTrip, onSave, onLogin }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const title = account.user ? saveTrip ? 'Добавить маршрут' : 'Мой аккаунт' : register ? 'Создать аккаунт' : 'Войти в аккаунт';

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
      const email = fields.get('email');
      const password = fields.get('password');
      setNotice('');
      if (register) {
        const result = await account.register(email, password);
        setRegister(false);
        setPasswordVisible(false);
        setNotice(result.message);
      } else {
        await account.signIn(email, password);
        setPasswordVisible(false);
        onLogin?.();
      }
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
          <div className="account-password-field">
            <input key={register ? 'register' : 'login'} id="account-password" name="password"
              type={passwordVisible ? 'text' : 'password'} minLength={register ? 8 : undefined} required
              autoComplete={register ? 'new-password' : 'current-password'} spellCheck={false} autoCapitalize="none" />
            <button className="icon-inline password-toggle" type="button"
              aria-controls="account-password" aria-label={passwordVisible ? 'Скрыть пароль' : 'Показать пароль'}
              onClick={() => setPasswordVisible((visible) => !visible)}>
              {passwordVisible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          <button type="submit" className="primary-button" disabled={busy}>{register ? 'Зарегистрироваться' : 'Войти'}</button>
          <button className="text-button" type="button" disabled={busy} onClick={() => { setError(''); setNotice(''); setPasswordVisible(false); setRegister(!register); }}>
            {register ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}
          </button>
        </form>
      ) : saveTrip ? (
        <form className="dialog-form" onSubmit={save}>
          <label htmlFor="save-trip-name">Название</label>
          <input id="save-trip-name" name="name" placeholder="Например, дорога на работу" required maxLength={100} />
          <button type="submit" className="primary-button" disabled={busy}><Plus size={17} /> Добавить</button>
        </form>
      ) : (
        <div className="account-summary">
          <span>{account.user.email}</span>
          <button className="connect-link" type="button" onClick={() => perform(account.signOut)} disabled={busy}>
            <LogOut size={15} /> Выйти
          </button>
        </div>
      )}
      {notice && !account.user && <p className="account-notice" role="status">{notice}</p>}
      {error && <p className="dialog-error" role="alert">{error}</p>}
    </PanelDialog>
  );
}
