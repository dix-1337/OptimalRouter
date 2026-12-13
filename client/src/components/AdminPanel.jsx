import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, RefreshCw, Shield, ShieldOff, Trash2 } from 'lucide-react';
import { categories } from '../../../config/roadReports.json';
import { api } from '../courseworkApi.js';
import PanelDialog from './PanelDialog.jsx';
import './AdminPanel.css';

const tabs = [
  { id: 'users', label: 'Пользователи' },
  { id: 'reports', label: 'Дорожные события' },
  { id: 'logs', label: 'Журнал запросов' },
  { id: 'actions', label: 'История блокировок' },
];

const localDate = new Intl.DateTimeFormat('ru-BY', {
  timeZone: 'Europe/Minsk', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function date(value) {
  const item = new Date(value);
  return value && Number.isFinite(item.getTime()) ? localDate.format(item) : '—';
}

function AdminTable({ headings, children }) {
  return (
    <div className="admin-table-scroll">
      <table className="admin-table">
        <thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function UserRows({ items, busy, onBan, onUnban }) {
  return (
    <AdminTable headings={['Почта', 'Роль', 'Состояние', 'Действие']}>
      {items.map((user) => (
        <tr key={user.id}>
          <td>{user.email}</td>
          <td>{user.role === 'admin' ? 'Администратор' : 'Пользователь'}</td>
          <td>
            {user.ban ? (
              <><span className="admin-label blocked">Заблокирован</span><small>{user.ban.reason}</small></>
            ) : <span className="admin-label">Активен</span>}
          </td>
          <td>
            {user.role === 'user' && (user.ban ? (
              <button type="button" className="connect-link" disabled={busy} onClick={() => onUnban(user)}>
                <Shield size={15} /> Разблокировать
              </button>
            ) : (
              <button type="button" className="connect-link danger-icon" disabled={busy} onClick={() => onBan(user)}>
                <ShieldOff size={15} /> Заблокировать
              </button>
            ))}
          </td>
        </tr>
      ))}
    </AdminTable>
  );
}

function ReportRows({ items, busy, onRemove }) {
  return (
    <AdminTable headings={['Событие', 'Описание', 'Создано', 'Действие']}>
      {items.map((report) => (
        <tr key={report.id}>
          <td>{categories[report.category]}</td>
          <td>{report.note || '—'}</td>
          <td>{date(report.createdAt)}</td>
          <td><button type="button" className="connect-link danger-icon" disabled={busy} onClick={() => onRemove(report)}>
            <Trash2 size={15} /> Снять отметку
          </button></td>
        </tr>
      ))}
    </AdminTable>
  );
}

function LogRows({ items }) {
  return (
    <AdminTable headings={['Время', 'Метод', 'Путь', 'Статус', 'Время ответа']}>
      {items.map((record) => (
        <tr key={record.offset}>
          <td>{date(record.at)}</td><td>{record.method || '—'}</td><td><code>{record.path}</code></td>
          <td>{record.status ?? '—'}</td><td>{record.duration === undefined ? '—' : record.duration + ' мс'}</td>
        </tr>
      ))}
    </AdminTable>
  );
}

function ActionRows({ items }) {
  return (
    <AdminTable headings={['Время', 'Администратор', 'Пользователь', 'Действие', 'Причина блокировки']}>
      {items.map((action) => (
        <tr key={action.id}>
          <td>{date(action.createdAt)}</td><td>{action.actorEmail}</td><td>{action.targetEmail}</td>
          <td>{action.action === 'ban' ? 'Блокировка' : 'Разблокировка'}</td><td>{action.reason}</td>
        </tr>
      ))}
    </AdminTable>
  );
}

function AdminList({ tab }) {
  const [filters, setFilters] = useState({});
  const [pages, setPages] = useState([null]);
  const [page, setPage] = useState(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banTarget, setBanTarget] = useState(null);
  const before = pages.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(filters);
    if (before) params.set('before', before);
    setLoading(true);
    setError('');
    api('/admin/' + tab + '?' + params, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setPage(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) {
        setPage(null);
        setError(failure.message);
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [tab, before, filters, revision]);

  function search(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPages([null]);
    setFilters(Object.fromEntries([...fields.entries()].map(([key, value]) => [key, value.trim()]).filter(([, value]) => value)));
  }

  async function mutate(url, options) {
    setBusy(true);
    setError('');
    try {
      await api(url, options);
      setBanTarget(null);
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function submitBan(event) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get('reason').trim();
    void mutate('/admin/users/' + banTarget.id + '/ban', { method: 'PUT', body: { reason } });
  }

  const items = page?.records ?? page?.items ?? [];
  const disabled = busy || loading;
  return (
    <>
      <div className="admin-toolbar">
        {(tab === 'users' || tab === 'logs') && (
          <form onSubmit={search} className="admin-filters">
            <label>{tab === 'users' ? 'Поиск по почте' : 'Поиск по пути'}
              <input name="search" maxLength={100} placeholder={tab === 'users' ? 'name@example.com' : '/api/account'} />
            </label>
            {tab === 'logs' && <label>Статус<input type="number" name="status" min={100} max={599} placeholder="200" /></label>}
            <button type="submit" className="connect-link" disabled={disabled}>Найти</button>
          </form>
        )}
        <button type="button" className="connect-link admin-refresh" disabled={disabled}
          onClick={() => { setPages([null]); setRevision((value) => value + 1); }}>
          <RefreshCw size={15} /> Обновить
        </button>
      </div>
      {banTarget && (
        <form className="admin-ban-form" onSubmit={submitBan}>
          <label htmlFor="ban-reason">Причина блокировки {banTarget.email}</label>
          <input id="ban-reason" name="reason" minLength={3} maxLength={200} required />
          <div>
            <button type="submit" className="primary-button" disabled={busy}>Подтвердить</button>
            <button type="button" className="connect-link" disabled={busy} onClick={() => setBanTarget(null)}>Отмена</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="dialog-error">{error}</p>}
      {loading && <p role="status">Загружаем данные…</p>}
      {!loading && !error && !items.length && <p>Записей пока нет.</p>}
      {items.length > 0 && tab === 'users' && (
        <UserRows items={items} busy={disabled} onBan={setBanTarget}
          onUnban={(user) => mutate('/admin/users/' + user.id + '/ban', { method: 'DELETE' })} />
      )}
      {items.length > 0 && tab === 'reports' && (
        <ReportRows items={items} busy={disabled} onRemove={(report) => mutate('/road-reports/' + report.id, { method: 'DELETE' })} />
      )}
      {items.length > 0 && tab === 'logs' && <LogRows items={items} />}
      {items.length > 0 && tab === 'actions' && <ActionRows items={items} />}
      {(pages.length > 1 || page?.nextBefore) && (
        <div className="admin-pager" aria-label="Страницы">
          <button type="button" className="connect-link" disabled={disabled || pages.length === 1}
            onClick={() => setPages((current) => current.slice(0, -1))}><ArrowLeft size={15} /> Назад</button>
          <span>Страница {pages.length}</span>
          <button type="button" className="connect-link" disabled={disabled || !page?.nextBefore}
            onClick={() => setPages((current) => [...current, page.nextBefore])}>Дальше <ArrowRight size={15} /></button>
        </div>
      )}
    </>
  );
}

export default function AdminPanel({ onClose }) {
  const [tab, setTab] = useState(tabs[0].id);
  return (
    <PanelDialog title="Панель администратора" titleId="admin-title" className="admin-dialog" onClose={onClose}>
      <nav className="admin-tabs" aria-label="Разделы панели">
        {tabs.map((item) => (
          <button key={item.id} type="button" className="connect-link" aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </nav>
      <AdminList key={tab} tab={tab} />
    </PanelDialog>
  );
}
