import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ArrowRight, CarFront, CircleAlert, Clock3, KeyRound, MapPin, Plus, Route, Shield, UserRound, X } from 'lucide-react';
import { isBelarusPoint } from '../../config/belarus.mjs';
import { distance, duration, planTrip } from './planner.js';
import PointInput from './components/PointInput.jsx';
import RouteMap from './components/RouteMap.jsx';
import AccountDialog from './components/AccountDialog.jsx';
import SavedTrips from './components/SavedTrips.jsx';
import FavoritePlaces from './components/FavoritePlaces.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import { readDemoKey, storeDemoKey } from './demoKey.js';
import RoadReportDialog from './components/RoadReportDialog.jsx';
import RouteReportWarnings from './components/RouteReportWarnings.jsx';
import { reportsNearRoute, routeReportBounds } from './routeNearby.js';
import { pointLabel, restoreWaypoint } from './courseworkApi.js';
import { useAccount } from './useAccount.js';
import { useFavoritePlaces } from './useFavoritePlaces.js';
import { useRoadReports } from './useRoadReports.js';
import './App.css';

const configuredKey = import.meta.env.VITE_GOOGLE_MAPS_KEY?.trim() || '';
const configuredDemoKey = import.meta.env.VITE_GOOGLE_MAPS_DEMO_KEY?.trim() || '';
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
    <dialog ref={ref} className="key-dialog" aria-labelledby="key-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <button className="dialog-close" type="button" aria-label="Закрыть" onClick={onClose}><X size={20} /></button>
      <span className="dialog-icon"><KeyRound size={23} /></span>
      <h2 id="key-title">Подключить Google Maps</h2>
      <p>Введите Google Maps Demo Key один раз. Планировщик запомнит его в этом браузере.</p>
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
  const [trafficOnRoute, setTrafficOnRoute] = useState(false);
  const [activeId, setActiveId] = useState(1);
  const [picking, setPicking] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [savedDemoKey, setSavedDemoKey] = useState(readDemoKey);
  const [maps, setMaps] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [accountMode, setAccountMode] = useState(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [savedTripsRevision, setSavedTripsRevision] = useState(0);
  const plannerTitle = useRef(null);
  const [reportDraft, setReportDraft] = useState(null);
  const [favoriteDraft, setFavoriteDraft] = useState(null);
  const [reportsVisible, setReportsVisible] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState(null);
  const [focusedReportPoint, setFocusedReportPoint] = useState(null);
  const account = useAccount();
  const userId = account.user?.id;
  const favorites = useFavoritePlaces(userId);
  const activeFavoriteDraft = favoriteDraft?.ownerId === userId ? favoriteDraft : null;
  const activeReportDraft = reportDraft?.ownerId === userId ? reportDraft : null;
  const activePath = results.routes.find((route) => route.id === activeId)?.path;
  const reportBounds = useMemo(() => routeReportBounds(activePath), [activePath]);
  const roadReports = useRoadReports(reportsVisible, reportBounds, userId);
  const nearbyReports = useMemo(() => reportsNearRoute(activePath, roadReports.routeReports),
    [activePath, roadReports.routeReports]);
  const mapReports = useMemo(() => {
    const reports = new globalThis.Map(roadReports.reports.map((report) => [report.id, report]));
    nearbyReports.forEach((report) => reports.set(report.id, report));
    return [...reports.values()];
  }, [nearbyReports, roadReports.reports]);
  const deferredTrip = useRef(null);
  const deferredReport = useRef(false);
  const request = useRef(null);
  const demoKey = configuredDemoKey || (configuredKey ? '' : savedDemoKey);
  const mapsKey = demoKey || configuredKey;
  const usingSavedKey = Boolean(savedDemoKey && !configuredDemoKey && !configuredKey);

  useEffect(() => () => request.current?.abort(), []);

  const clearResults = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setPending(false);
    setResults({ routes: [], fallback: null });
    setSelectedReportId(null);
    setFocusedReportPoint(null);
    setError('');
  }, []);

  const choosePoint = useCallback((kind, point) => {
    if (point && (point.placeId ? point.countryCode !== 'BY' : !isBelarusPoint(point))) {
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

  function connectDemoKey(key) {
    storeDemoKey(key);
    setSavedDemoKey(key);
    setSetupOpen(false);
  }

  function changeDemoKey() {
    storeDemoKey('');
    window.location.reload();
  }

  function pickOnMap(kind) {
    if (!maps) {
      openSetup();
      return;
    }
    setPicking((current) => current === kind ? null : kind);
  }

  function selectRoute(id) {
    setActiveId(id);
    setSelectedReportId(null);
    setFocusedReportPoint(null);
  }

  function focusReport(report) {
    setSelectedReportId(report.id);
    setFocusedReportPoint({ ...report.point });
    setPicking(null);
  }

  function changeFavoriteDraft(draft) {
    setFavoriteDraft(draft ? { ...draft, ownerId: userId } : null);
    if (!draft) setPicking((current) => current === 'favorite' ? null : current);
  }

  function handleMapClick(point) {
    if (!picking) return;
    if (picking === 'report' || picking === 'favorite') {
      if (!isBelarusPoint(point)) {
        setError('Выберите точку в пределах Беларуси.');
        return;
      }
      setError('');
      setPicking(null);
      if (picking === 'report' && userId) setReportDraft({ point, ownerId: userId });
      if (picking === 'favorite' && activeFavoriteDraft) {
        setFavoriteDraft({ ...activeFavoriteDraft, lat: String(point.lat), lng: String(point.lng) });
        document.getElementById('favorite-name')?.focus();
      }
      return;
    }
    choosePoint(picking, { ...point, label: pointLabel(point) });
  }

  function changeTrip(nextTrip) {
    clearResults();
    setPicking(null);
    setTrip(nextTrip);
  }

  function submit(event) {
    event.preventDefault();
    void buildTrip(trip);
  }

  function validateTrip(selectedTrip) {
    const { origin, destination } = selectedTrip;
    if (!origin || !destination) return 'Укажите, откуда и куда хотите поехать.';
    if (origin.lat === destination.lat && origin.lng === destination.lng) {
      return 'Выберите разные точки отправления и прибытия.';
    }
    return '';
  }

  function addTrip() {
    const problem = validateTrip(trip);
    setError(problem);
    if (problem) {
      plannerTitle.current.focus();
      return;
    }
    setAccountMode('save');
  }

  async function buildTrip(selectedTrip) {
    const { origin, destination } = selectedTrip;
    const problem = validateTrip(selectedTrip);
    if (problem) {
      setError(problem);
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
      const response = await planTrip(origin, destination, demoKey, { signal, trafficOnRoute });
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

  async function openSavedTrip(entry, library = maps) {
    if (!library && (entry.origin.placeId || entry.destination.placeId)) {
      deferredTrip.current = entry;
      if (!mapsKey) openSetup();
      return;
    }
    const [origin, destination] = await Promise.all([
      restoreWaypoint(entry.origin, library),
      restoreWaypoint(entry.destination, library),
    ]);
    const nextTrip = { origin, destination };
    changeTrip(nextTrip);
    void buildTrip(nextTrip);
  }

  function prepareReport() {
    if (!maps) {
      deferredReport.current = true;
      openSetup();
      return;
    }
    setError('');
    setReportsVisible(true);
    setPicking((current) => current === 'report' ? null : 'report');
  }

  function startReport() {
    if (account.user) prepareReport();
    else setAccountMode('report');
  }

  function cancelSetup() {
    deferredTrip.current = null;
    deferredReport.current = false;
    setSetupOpen(false);
  }

  function handleMapsReady(library) {
    setMaps(library);
    if (!library) return;
    const queued = deferredTrip.current;
    deferredTrip.current = null;
    if (queued) {
      void openSavedTrip(queued, library).catch((failure) => setError(failure.message));
    }
    if (deferredReport.current && account.user) {
      deferredReport.current = false;
      setReportsVisible(true);
      setPicking('report');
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
              ? usingSavedKey
                ? <button className="connect-link demo-key-button" type="button" onClick={changeDemoKey} aria-label="Сменить демо-ключ">
                  <KeyRound size={16} /> Ключ</button>
                : <span className="connection-state"><span /> Google Maps</span>
              : <button className="connect-link" type="button" onClick={openSetup}><KeyRound size={16} /> Подключить Google</button>}
            <button type="button" className="connect-link account-button" onClick={() => setAccountMode('account')} disabled={account.loading}>
              <UserRound size={17} /> {account.user ? 'Аккаунт' : 'Войти'}
            </button>
            {account.user?.role === 'admin' && (
              <button type="button" className="connect-link admin-button" aria-label="Панель администратора"
                onClick={() => setAdminOpen(true)}><Shield size={17} /><span>Админ</span></button>
            )}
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
              <div className="panel-title"><span><Route size={20} /></span><h2 ref={plannerTitle} tabIndex={-1}>Построить маршрут</h2></div>
              <form className="planner-form" onSubmit={submit}>
                <PointInput kind="origin" label="Откуда" point={trip.origin} maps={maps} picking={picking === 'origin'}
                  favorites={favorites.places} onChoose={chooseOrigin} onClear={() => chooseOrigin(null)} onPick={() => pickOnMap('origin')} />
                <div className="swap-row">
                  <span />
                  <button type="button" className="swap-button" title="Поменять точки местами" aria-label="Поменять точки местами"
                    disabled={!trip.origin && !trip.destination} onClick={() => changeTrip({ origin: trip.destination, destination: trip.origin })}>
                    <ArrowDownUp size={16} />
                  </button>
                </div>
                <PointInput kind="destination" label="Куда" point={trip.destination} maps={maps} picking={picking === 'destination'}
                  favorites={favorites.places} onChoose={chooseDestination} onClear={() => chooseDestination(null)} onPick={() => pickOnMap('destination')} />
                <label className="route-traffic-option">
                  <input type="checkbox" checked={trafficOnRoute} disabled={pending}
                    onChange={(event) => setTrafficOnRoute(event.target.checked)} />
                  Пробки на маршруте
                </label>
                {trafficOnRoute && results.trafficStatus === 'off' && (
                  <p className="route-traffic-hint">Пересчитайте маршрут, чтобы получить данные по участкам.</p>
                )}
                {error && <p className="form-error" role="alert"><CircleAlert size={18} /> {error}</p>}
                <button className="primary-button plan-button" type="submit" disabled={pending}>
                  {pending ? 'Рассчитываем маршрут…' : 'Найти маршруты'} <ArrowRight size={20} />
                </button>
              </form>
              <RouteResults routes={results.routes} fallback={results.fallback} activeId={activeId} onSelect={selectRoute} />
              {activePath && (
                <RouteReportWarnings reports={nearbyReports} pending={roadReports.routePending}
                  error={roadReports.routeError} selectedId={selectedReportId} onSelect={focusReport} />
              )}
            </section>
            <section className="saved-routes-panel" aria-labelledby="saved-routes-title">
              <div className="section-head">
                <h2 id="saved-routes-title">Мои маршруты</h2>
                <button className="connect-link" type="button" onClick={addTrip} disabled={account.loading}>
                  <Plus size={16} /> Добавить маршрут
                </button>
              </div>
              {account.loading ? <p className="saved-routes-note" role="status">Загружаем аккаунт…</p>
                : account.user ? <SavedTrips key={account.user.id} onOpenTrip={openSavedTrip} revision={savedTripsRevision} />
                : <p className="saved-routes-note">Войдите, чтобы сохранять и открывать свои маршруты.</p>}
            </section>
            {account.user && <FavoritePlaces key={userId} favorites={favorites} draft={activeFavoriteDraft}
              picking={picking === 'favorite'} onChange={changeFavoriteDraft} onPick={() => pickOnMap('favorite')} />}
          </aside>
          <RouteMap mapsKey={mapsKey} routes={results.routes} activeId={activeId} trafficStatus={trafficOnRoute ? results.trafficStatus : 'off'}
            trip={trip} picking={picking} onPick={handleMapClick} onSelectRoute={selectRoute} onSetup={openSetup} onMapsReady={handleMapsReady}
            reports={mapReports} reportsError={roadReports.error} selectedReportId={selectedReportId}
            onSelectReport={setSelectedReportId} focusedReportPoint={focusedReportPoint} onRemoveReport={roadReports.removeReport}
            onEditReport={(report) => setReportDraft({ report, ownerId: userId })}
            reportsVisible={reportsVisible} onToggleReports={() => setReportsVisible(!reportsVisible)}
            onStartReport={startReport} />
        </div>
      </main>
      <GoogleKeyDialog open={setupOpen} onClose={cancelSetup} onConnect={connectDemoKey} />
      {adminOpen && account.user?.role === 'admin' && <AdminPanel onClose={() => setAdminOpen(false)} />}
      {accountMode && (
        <AccountDialog account={account} onClose={() => setAccountMode(null)}
          onLogin={accountMode === 'report' ? () => { setAccountMode(null); prepareReport(); } : undefined}
          saveTrip={accountMode === 'save' ? trip : null} onSave={() => { setSavedTripsRevision((current) => current + 1); setAccountMode(null); }} />
      )}
      {activeReportDraft && <RoadReportDialog key={activeReportDraft.report?.id ?? 'new'}
        point={activeReportDraft.point} report={activeReportDraft.report}
        onSave={activeReportDraft.report ? (data) => roadReports.editReport(activeReportDraft.report.id, data) : roadReports.postReport}
        onClose={() => setReportDraft(null)} />}
    </>
  );
}

export default App;
