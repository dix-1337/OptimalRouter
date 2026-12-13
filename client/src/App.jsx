import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownUp, ArrowRight, CarFront, ChevronRight, CircleAlert, Clock3, KeyRound, Map, MapPin, Route, X } from 'lucide-react';
import { isBelarusPoint } from '../../config/belarus.mjs';
import { distance, duration, planTrip, quickTrips } from './planner.js';
import PointInput from './components/PointInput.jsx';
import RouteMap from './components/RouteMap.jsx';
import './App.css';

const configuredKey = import.meta.env.VITE_GOOGLE_MAPS_KEY?.trim() || '';
const emptyTrip = { origin: null, destination: null };

function GoogleKeyDialog({ open, onClose, onConnect }) {
  const ref = useRef(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function submit(event) {
    event.preventDefault();
    const key = value.trim();
    if (!key) return;
    setValue('');
    onConnect(key);
  }

  return (
    <dialog ref={ref} className="key-dialog" onClose={onClose} aria-labelledby="key-title">
      <button className="dialog-close" type="button" aria-label="Закрыть" onClick={onClose}><X size={20} /></button>
      <span className="dialog-icon"><KeyRound size={23} /></span>
      <h2 id="key-title">Подключить Google Maps</h2>
      <p>Введите Google Maps Demo Key. Ключ используется до обновления страницы.</p>
      <form onSubmit={submit}>
        <label htmlFor="demo-key">Google Maps Demo Key</label>
        <input id="demo-key" type="password" value={value} onChange={(event) => setValue(event.target.value)}
          required autoComplete="off" spellCheck={false} />
        <button type="submit" className="primary-button">Подключить карту <ArrowRight size={18} /></button>
      </form>
      <a href="https://developers.google.com/maps/demo-key" target="_blank" rel="noreferrer">Как получить ключ</a>
    </dialog>
  );
}

function RouteResults({ routes, fallback, activeId, onSelect }) {
  const active = routes.find((route) => route.id === activeId);
  if (!routes.length) return null;
  return (
    <section className="route-results" aria-label="Варианты маршрута">
      <div className="section-head"><h2>Варианты маршрута</h2><span>{routes.length}</span></div>
      {fallback && <p className="fallback-note">Google применил запасной режим расчёта. Время с учётом текущих пробок может быть недоступно.</p>}
      <div className="route-options">
        {routes.map((route) => (
          <button type="button" key={route.id} className={'route-option' + (route.id === activeId ? ' selected' : '')}
            aria-pressed={route.id === activeId} onClick={() => onSelect(route.id)}>
            <span className="route-swatch" style={{ backgroundColor: route.color }} />
            <span className="route-summary">
              <strong>{duration(route.seconds)}</strong>
              <span>{route.id === 1 ? 'Самый быстрый из найденных' : 'Маршрут ' + route.id}</span>
            </span>
            <span className="route-length">{distance(route.meters)}</span>
          </button>
        ))}
      </div>
      {active && Number.isFinite(active.baseSeconds) && (
        <p className="base-time"><Clock3 size={15} /> Базовое время — {duration(active.baseSeconds)}</p>
      )}
    </section>
  );
}

function App() {
  const [trip, setTrip] = useState(emptyTrip);
  const [results, setResults] = useState({ routes: [], fallback: null });
  const [activeId, setActiveId] = useState(1);
  const [picking, setPicking] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [demoKey, setDemoKey] = useState('');
  const [maps, setMaps] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const request = useRef(null);
  const mapsKey = configuredKey || demoKey;

  useEffect(() => () => request.current?.abort(), []);

  const clearResults = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setPending(false);
    setResults({ routes: [], fallback: null });
    setError('');
  }, []);

  const choosePoint = useCallback((kind, point) => {
    if (point && !isBelarusPoint(point)) {
      setError('Выберите точку в пределах Беларуси.');
      return;
    }
    clearResults();
    setTrip((current) => ({ ...current, [kind]: point }));
    setPicking(null);
  }, [clearResults]);

  const chooseOrigin = useCallback((point) => choosePoint('origin', point), [choosePoint]);
  const chooseDestination = useCallback((point) => choosePoint('destination', point), [choosePoint]);
  const openSetup = () => setSetupOpen(true);

  function pickOnMap(kind) {
    if (!maps) {
      openSetup();
      return;
    }
    setPicking((current) => current === kind ? null : kind);
  }

  function handleMapClick(point) {
    if (!picking) return;
    const label = `Точка на карте · ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
    choosePoint(picking, { ...point, label });
  }

  function changeTrip(nextTrip) {
    clearResults();
    setPicking(null);
    setTrip(nextTrip);
  }

  async function submit(event) {
    event.preventDefault();
    if (!trip.origin || !trip.destination) {
      setError('Укажите, откуда и куда хотите поехать.');
      return;
    }
    if (trip.origin.lat === trip.destination.lat && trip.origin.lng === trip.destination.lng) {
      setError('Выберите разные точки отправления и прибытия.');
      return;
    }
    if (!mapsKey) {
      openSetup();
      return;
    }

    clearResults();
    setPicking(null);
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(17_000)]);
      const response = await planTrip(trip.origin, trip.destination, demoKey, signal);
      if (request.current !== controller) return;
      setResults(response);
      setActiveId(response.routes[0].id);
    } catch (reason) {
      if (request.current === controller) {
        setError(reason.name === 'TimeoutError'
          ? 'Google не ответил вовремя. Повторите запрос.'
          : reason.message || 'Не удалось рассчитать маршрут.');
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="/" aria-label="Маршрут.бай, начальная страница">
            <span className="brand-icon"><Route size={23} strokeWidth={2.2} /></span>
            <span>Маршрут<span className="brand-domain">.бай</span></span>
          </a>
          <div className="header-actions">
            <span className="country-label"><MapPin size={16} /> Беларусь</span>
            {mapsKey
              ? <span className="connection-state"><span /> Google Maps</span>
              : <button className="connect-link" type="button" onClick={openSetup}><KeyRound size={16} /> Подключить Google</button>}
          </div>
        </div>
      </header>
      <main className="main-content">
        <div className="workspace-title">
          <div><h1>Планировщик поездок</h1><p>Автомобильные маршруты по Беларуси с учётом пробок.</p></div>
          <span className="travel-mode"><CarFront size={19} /> Автомобиль</span>
        </div>
        <div className="workspace">
          <aside className="sidebar">
            <section className="planner-panel" aria-label="Параметры маршрута">
              <div className="panel-title"><span><Route size={20} /></span><h2>Построить маршрут</h2></div>
              <form className="planner-form" onSubmit={submit}>
                <PointInput kind="origin" label="Откуда" point={trip.origin} maps={maps} picking={picking === 'origin'}
                  onChoose={chooseOrigin} onClear={() => chooseOrigin(null)} onPick={() => pickOnMap('origin')} />
                <div className="swap-row">
                  <span />
                  <button type="button" className="swap-button" title="Поменять точки местами" aria-label="Поменять точки местами"
                    disabled={!trip.origin && !trip.destination} onClick={() => changeTrip({ origin: trip.destination, destination: trip.origin })}>
                    <ArrowDownUp size={16} />
                  </button>
                </div>
                <PointInput kind="destination" label="Куда" point={trip.destination} maps={maps} picking={picking === 'destination'}
                  onChoose={chooseDestination} onClear={() => chooseDestination(null)} onPick={() => pickOnMap('destination')} />
                {error && <p className="form-error" role="alert"><CircleAlert size={18} /> {error}</p>}
                <button className="primary-button plan-button" type="submit" disabled={pending}>
                  {pending ? 'Рассчитываем маршрут…' : 'Найти маршруты'} <ArrowRight size={20} />
                </button>
              </form>
              <RouteResults routes={results.routes} fallback={results.fallback} activeId={activeId} onSelect={setActiveId} />
            </section>
            {!results.routes.length && (
              <section className="quick-trips">
                <div className="section-head"><h2>Готовые поездки</h2></div>
                {quickTrips.map(({ title, subtitle, origin, destination }) => (
                  <button className="quick-trip" key={title} type="button" onClick={() => changeTrip({ origin, destination })}>
                    <span className="quick-icon"><Map size={17} /></span>
                    <span><strong>{title}</strong><small>{subtitle}</small></span>
                    <ChevronRight className="quick-chevron" size={18} />
                  </button>
                ))}
              </section>
            )}
          </aside>
          <RouteMap mapsKey={mapsKey} routes={results.routes} activeId={activeId}
            trip={trip} picking={picking} onPick={handleMapClick} onSelectRoute={setActiveId} onSetup={openSetup} onMapsReady={setMaps} />
        </div>
      </main>
      <GoogleKeyDialog open={setupOpen} onClose={() => setSetupOpen(false)} onConnect={(key) => { setDemoKey(key); setSetupOpen(false); }} />
    </>
  );
}

export default App;
