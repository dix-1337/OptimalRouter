import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import config from '../../../config/realtime.json';
import './TrafficLive.css';

const LEVELS = { low: 'Свободно', medium: 'Умеренно', high: 'Плотно' };
const EMPTY_MESSAGE = { roadName: '', text: '', level: 'medium', delayMin: '0' };

function mergeMessages(current, incoming) {
  return [...new Map([...current, ...incoming].map((message) => [message.id, message])).values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .slice(-config.historyLimit);
}

export default function TrafficLive() {
  const [name, setName] = useState('');
  const [sessionName, setSessionName] = useState('');
  const [roomId, setRoomId] = useState(config.rooms[0].id);
  const [status, setStatus] = useState('Не подключено');
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState([]);
  const [users, setUsers] = useState([]);
  const [notices, setNotices] = useState([]);
  const [form, setForm] = useState(EMPTY_MESSAGE);
  const socketRef = useRef(null);
  const desiredRoom = useRef(roomId);
  const joinRef = useRef(null);
  const roomGeneration = useRef(0);

  useEffect(() => {
    if (!sessionName) return undefined;
    const socket = io({ auth: { name: sessionName }, autoConnect: false });
    socketRef.current = socket;
    let active = true;

    async function join(room) {
      const generation = ++roomGeneration.current;
      desiredRoom.current = room;
      setReady(false);
      setMessages([]);
      setUsers([]);
      setNotices([]);
      setError('');
      setStatus('Загружаем канал…');
      try {
        const reply = await socket.timeout(10000).emitWithAck('room:join', { roomId: room });
        if (!active || generation !== roomGeneration.current || !socket.connected) return;
        if (!reply.ok) throw new Error(reply.error);
        // Live messages may arrive while MongoDB history is being loaded.
        setMessages((current) => mergeMessages(reply.messages, current));
        setUsers(reply.users);
        setStatus('В сети');
        setReady(true);
      } catch (failure) {
        if (!active || generation !== roomGeneration.current) return;
        setStatus('Канал недоступен');
        setError(failure.message === 'operation has timed out'
          ? 'Сервер не ответил. Нажмите «Повторить подключение».' : failure.message);
      }
    }

    joinRef.current = join;
    socket.on('connect', () => join(desiredRoom.current));
    socket.on('disconnect', () => {
      ++roomGeneration.current;
      setReady(false);
      setSending(false);
      setUsers([]);
      setStatus('Связь потеряна · переподключение…');
    });
    socket.on('connect_error', (failure) => {
      setReady(false);
      setStatus('Нет соединения');
      setError(failure.message === 'xhr poll error'
        ? 'Сервер недоступен. Проверьте, что он запущен.' : failure.message);
    });
    socket.on('traffic:message', (message) => {
      if (message.roomId !== desiredRoom.current) return;
      setMessages((current) => mergeMessages(current, [message]));
    });
    socket.on('room:members', (event) => {
      if (event.roomId === desiredRoom.current) setUsers(event.users);
    });
    socket.on('room:presence', (event) => {
      if (event.roomId !== desiredRoom.current) return;
      setNotices((current) => [...current, {
        id: crypto.randomUUID(),
        text: `${event.name} ${event.action === 'join' ? 'подключился к каналу' : 'вышел из канала'}`,
        at: event.at,
      }].slice(-8));
    });
    setStatus('Подключение…');
    socket.connect();

    return () => {
      active = false;
      joinRef.current = null;
      socketRef.current = null;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [sessionName]);

  function connect(event) {
    event.preventDefault();
    const normalized = name.trim();
    if (normalized.length < config.nameMin || normalized.length > config.nameMax) {
      setError(`Введите имя от ${config.nameMin} до ${config.nameMax} символов.`);
      return;
    }
    setError('');
    setSessionName(normalized);
  }

  function changeRoom(event) {
    const nextRoom = event.target.value;
    setRoomId(nextRoom);
    desiredRoom.current = nextRoom;
    if (socketRef.current?.connected) joinRef.current?.(nextRoom);
  }

  async function send(event) {
    event.preventDefault();
    const socket = socketRef.current;
    if (!socket?.connected || !ready || sending) return;
    const generation = roomGeneration.current;
    const payload = {
      roadName: form.roadName.trim(), text: form.text.trim(),
      level: form.level, delayMin: Number(form.delayMin),
    };
    if (payload.roadName.length < config.roadMin || payload.text.length < config.textMin ||
        form.delayMin.trim() === '' || !Number.isFinite(payload.delayMin) ||
        payload.delayMin < 0 || payload.delayMin > config.delayMax) {
      setError('Заполните дорогу и сообщение, укажите допустимую задержку.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const reply = await socket.timeout(10000).emitWithAck('traffic:send', payload);
      if (socketRef.current !== socket || generation !== roomGeneration.current) return;
      if (!reply.ok) throw new Error(reply.error);
      if (reply.message.roomId === desiredRoom.current) {
        setMessages((current) => mergeMessages(current, [reply.message]));
      }
      setForm((current) => ({ ...current, text: '' }));
    } catch (failure) {
      if (socketRef.current !== socket || generation !== roomGeneration.current) return;
      setError(failure.message === 'operation has timed out'
        ? 'Подтверждение не получено. Проверьте историю канала перед повторной отправкой.'
        : failure.message);
    } finally {
      if (socketRef.current === socket && generation === roomGeneration.current) setSending(false);
    }
  }

  function updateForm(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function disconnect() {
    setSessionName('');
    setSending(false);
    setReady(false);
    setUsers([]);
    setMessages([]);
    setNotices([]);
    setStatus('Не подключено');
    setError('');
  }

  return (
    <section className="live-panel" aria-labelledby="live-title">
      <div className="live-heading">
        <div>
          <p className="eyebrow">Обстановка на дорогах</p>
          <h1 id="live-title">Дорожные сообщения</h1>
          <p>Делитесь наблюдениями с водителями вашего района.</p>
        </div>
        <span className={`live-status${ready ? ' live-status--online' : ''}`} role="status">{status}</span>
      </div>

      {!sessionName ? (
        <form className="live-connect" onSubmit={connect}>
          <label className="form-field">
            <span>Ваше имя в канале</span>
            <input value={name} onChange={(event) => setName(event.target.value)}
              minLength={config.nameMin} maxLength={config.nameMax} required placeholder="Например, Анатолий" />
          </label>
          <button className="button button--primary" type="submit">Подключиться</button>
        </form>
      ) : (
        <>
          <div className="live-toolbar">
            <label className="form-field">
              <span>Канал</span>
              <select value={roomId} onChange={changeRoom} disabled={!ready || sending}>
                {config.rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
              </select>
            </label>
            <span>Вы: <strong>{sessionName}</strong></span>
            {!ready && <button className="button button--secondary" type="button" onClick={() => {
              if (socketRef.current?.connected) joinRef.current?.(desiredRoom.current);
              else socketRef.current?.connect();
            }}>Повторить подключение</button>}
            <button className="button button--secondary" type="button" onClick={disconnect}>Отключиться</button>
          </div>

          <div className="live-layout">
            <div className="live-feed">
              <div className="live-feed__heading">
                <h2>Сообщения канала</h2>
                <span>Последние {config.historyLimit} сообщений</span>
              </div>
              <div className="live-messages" role="log" aria-label="Дорожные сообщения" aria-live="polite">
                {messages.length === 0 && <p className="live-empty">
                  {ready ? 'В этом канале пока нет сообщений. Поделитесь первым наблюдением.' : 'Ожидаем подключения к каналу…'}
                </p>}
                {messages.map((message) => (
                  <article className="live-message" key={message.id}>
                    <div className="live-message__meta">
                      <strong>{message.author}</strong>
                      <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString('ru-RU')}</time>
                    </div>
                    <h3>{message.roadName}</h3>
                    <p>{message.text}</p>
                    <span className={`live-level live-level--${message.level}`}>
                      {LEVELS[message.level]} · задержка {message.delayMin} мин
                    </span>
                  </article>
                ))}
              </div>

              <form className="live-compose" onSubmit={send}>
                <fieldset disabled={!ready || sending}>
                  <legend>Сообщить об обстановке</legend>
                  <label className="form-field live-compose__wide">
                    <span>Улица или участок дороги</span>
                    <input name="roadName" value={form.roadName} onChange={updateForm} required
                      minLength={config.roadMin} maxLength={config.roadMax} placeholder="Проспект Независимости, площадь Победы" />
                  </label>
                  <label className="form-field">
                    <span>Уровень пробок</span>
                    <select name="level" value={form.level} onChange={updateForm}>
                      {Object.entries(LEVELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Задержка, мин</span>
                    <input name="delayMin" type="number" value={form.delayMin} onChange={updateForm}
                      min="0" max={config.delayMax} step="0.1" required />
                  </label>
                  <label className="form-field live-compose__wide">
                    <span>Что происходит</span>
                    <textarea name="text" value={form.text} onChange={updateForm} required rows="3"
                      minLength={config.textMin} maxLength={config.textMax} placeholder="Движение затруднено из-за дорожных работ." />
                  </label>
                  <button className="button button--primary live-compose__wide" type="submit">
                    {sending ? 'Сохраняем и отправляем…' : 'Отправить сообщение'}
                  </button>
                </fieldset>
              </form>
            </div>

            <aside className="live-sidebar">
              <h2>В канале: {users.length}</h2>
              <ul className="live-users">
                {users.map((user) => <li key={user.id}>{user.name}</li>)}
              </ul>
              <h2>События подключения</h2>
              <ul className="live-notices" aria-live="polite">
                {notices.map((notice) => <li key={notice.id}>
                  <time>{new Date(notice.at).toLocaleTimeString('ru-RU')}</time> {notice.text}
                </li>)}
              </ul>
            </aside>
          </div>
        </>
      )}
      {error && <p className="storage-error live-error" role="alert">{error}</p>}
    </section>
  );
}
