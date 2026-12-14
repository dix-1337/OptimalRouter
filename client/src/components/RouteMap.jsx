import { useEffect, useRef, useState } from 'react';
import { CarFront, CircleAlert, Flag, LocateFixed, MapPin, Pencil, TrafficCone, Trash2, TriangleAlert, X } from 'lucide-react';
import { categories } from '../../../config/roadReports.json';
import { belarusBounds } from '../../../config/belarus.mjs';
import { loadGoogleMaps } from '../googleMaps.js';
import { trafficStyles } from '../routeTraffic.js';
import CountryPreview from './CountryPreview.jsx';

const center = { lat: 53.75, lng: 27.97 };
const startingZoom = 7;
const pickHint = {
  report: 'Укажите место события на карте',
  favorite: 'Укажите избранное место на карте',
  origin: 'Выберите начало поездки на карте',
  destination: 'Выберите конец поездки на карте',
};

function createMapMarker(map, point, element, interactive = false) {
  const { OverlayView } = window.google.maps;
  const marker = new class extends OverlayView {
    onAdd() {
      const panes = this.getPanes();
      if (interactive) {
        OverlayView.preventMapHitsAndGesturesFrom(element);
        panes.overlayMouseTarget.append(element);
      } else {
        panes.markerLayer.append(element);
      }
    }

    draw() {
      const pixel = this.getProjection().fromLatLngToDivPixel(point);
      if (pixel) {
        element.style.left = pixel.x + 'px';
        element.style.top = pixel.y + 'px';
      }
    }

    onRemove() {
      element.remove();
    }
  }();
  marker.setMap(map);
  return marker;
}

function createWaypointMarker(map, point, kind) {
  const dot = document.createElement('span');
  dot.className = 'waypoint-marker ' + kind;
  dot.setAttribute('aria-hidden', 'true');
  return createMapMarker(map, point, dot);
}

function createReportMarker(map, report, onSelect) {
  const pin = document.createElement('button');
  pin.type = 'button';
  pin.className = 'report-marker ' + report.category;
  pin.textContent = '!';
  pin.title = categories[report.category];
  pin.setAttribute('aria-label', categories[report.category]);
  pin.addEventListener('click', () => onSelect(report.id));
  return createMapMarker(map, report.point, pin, true);
}

function ReportDetails({ report, onClose, onEdit, onRemove }) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setRemoving(true);
    setError('');
    try {
      await onRemove(report.id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <aside className="map-report-card" aria-label="Дорожное событие">
      <button type="button" className="icon-inline report-close" aria-label="Закрыть событие" onClick={onClose}><X size={17} /></button>
      <strong><TriangleAlert size={18} /> {categories[report.category]}</strong>
      {report.note && <p>{report.note}</p>}
      <small>До {new Intl.DateTimeFormat('ru-BY', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Minsk' }).format(new Date(report.expiresAt))} по Минску</small>
      <div className="report-actions">
        {report.editable && <button type="button" className="text-button" onClick={() => onEdit(report)} disabled={removing}>
          <Pencil size={15} /> Изменить отметку
        </button>}
        {report.manageable && <button type="button" className="text-button danger-icon" onClick={remove} disabled={removing}>
          <Trash2 size={15} /> Снять отметку
        </button>}
      </div>
      {error && <p className="dialog-error" role="alert">{error}</p>}
    </aside>
  );
}

function RouteTrafficLegend({ status, available }) {
  if (status === 'notConfigured') {
    return <p className="route-traffic-message" role="status">Для серверного ключа раскраска маршрута выключена.</p>;
  }
  if (status === 'unavailable') {
    return <p className="route-traffic-message" role="status">Google рассчитал маршрут без данных для раскраски участков.</p>;
  }
  if (status !== 'requested') return null;
  if (!available) {
    return <p className="route-traffic-message" role="status">Для выбранного маршрута нет данных по участкам.</p>;
  }

  return (
    <ul className="route-traffic-legend" aria-label="Загруженность участков маршрута">
      {Object.values(trafficStyles).map(({ label, color }) => (
        <li key={label}><span style={{ backgroundColor: color }} />{label}</li>
      ))}
    </ul>
  );
}

export default function RouteMap({
  mapsKey, routes, activeId, trafficStatus, trip, picking, onPick, onSelectRoute, onSetup, onMapsReady,
  reports, reportsError, selectedReportId, onSelectReport, focusedReportPoint, onEditReport, onRemoveReport,
  reportsVisible, onToggleReports, onStartReport,
}) {
  const canvas = useRef(null);
  const layers = useRef(null);
  const callbacks = useRef({ onPick, onMapsReady, onSelectRoute });
  const [map, setMap] = useState(null);
  const [error, setError] = useState('');
  const [traffic, setTraffic] = useState(false);
  const activeReport = reports.find((report) => report.id === selectedReportId);
  const activeRoute = routes.find((route) => route.id === activeId);
  const colorRoute = trafficStatus === 'requested';

  useEffect(() => {
    callbacks.current = { onPick, onMapsReady, onSelectRoute };
  }, [onPick, onMapsReady, onSelectRoute]);

  useEffect(() => {
    if (!mapsKey) return undefined;
    let active = true;
    setError('');
    function showFailure(message) {
      if (active) {
        setError(message);
        callbacks.current.onMapsReady(null);
      }
    }

    loadGoogleMaps(mapsKey, showFailure)
      .then(async (maps) => {
        const { Map } = await maps.importLibrary('maps');
        if (!active) return;
        const instance = new Map(canvas.current, {
          center, zoom: startingZoom, minZoom: 5, mapTypeControl: false, streetViewControl: false,
          fullscreenControl: false, keyboardShortcuts: true, clickableIcons: false,
          gestureHandling: 'greedy',
        });
        setMap(instance);
        callbacks.current.onMapsReady(maps);
      })
      .catch((reason) => showFailure(reason.message));

    return () => { active = false; };
  }, [mapsKey]);

  useEffect(() => {
    if (!map || error) return undefined;
    const listener = map.addListener('click', (event) => {
      if (event.latLng) callbacks.current.onPick(event.latLng.toJSON());
    });
    map.setOptions({ draggableCursor: picking ? 'crosshair' : null });
    if (picking && window.matchMedia('(max-width: 620px)').matches) {
      canvas.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    return () => listener.remove();
  }, [map, picking, error]);

  useEffect(() => {
    if (!map || !traffic || error) return undefined;
    const layer = new window.google.maps.TrafficLayer();
    layer.setMap(map);
    return () => layer.setMap(null);
  }, [map, traffic, error]);

  useEffect(() => {
    if (!map || error) return undefined;
    const { LatLngBounds, Polyline } = window.google.maps;
    const bounds = new LatLngBounds();
    layers.current = new Map();

    routes.forEach((route) => {
      route.path.forEach((point) => bounds.extend(point));
      const line = new Polyline({ path: route.path, map, strokeColor: route.color });
      line.addListener('click', () => callbacks.current.onSelectRoute(route.id));
      layers.current.set(route.id, line);
    });

    const dots = Object.entries(trip).flatMap(([kind, point]) => {
      if (!point) return [];
      bounds.extend(point);
      return [createWaypointMarker(map, point, kind)];
    });

    if (routes.length) map.fitBounds(bounds, 48);

    const routeLayers = layers.current;
    return () => {
      routeLayers.forEach((line) => {
        window.google.maps.event.clearInstanceListeners(line);
        line.setMap(null);
      });
      dots.forEach((dot) => dot.setMap(null));
      layers.current = null;
    };
  }, [map, routes, trip, error]);

  useEffect(() => {
    routes.forEach((route) => {
      const selected = route.id === activeId;
      layers.current?.get(route.id)?.setOptions({
        strokeColor: selected && colorRoute ? trafficStyles.UNKNOWN.color : route.color,
        strokeOpacity: selected ? 1 : .52,
        strokeWeight: selected ? 7 : 4,
        zIndex: selected ? 10 : 1,
      });
    });
  }, [map, routes, trip, activeId, colorRoute]);

  useEffect(() => {
    if (!map || error || !colorRoute || !activeRoute) return undefined;
    const { Polyline } = window.google.maps;
    const segments = activeRoute.traffic.map((segment) => new Polyline({
      path: segment.path, map, strokeColor: segment.color, strokeOpacity: 1,
      strokeWeight: 7, zIndex: 11, clickable: false,
    }));
    return () => segments.forEach((segment) => segment.setMap(null));
  }, [map, error, colorRoute, activeRoute]);

  useEffect(() => {
    if (!map || error) return undefined;
    const markers = reports.map((report) => createReportMarker(map, report, onSelectReport));
    return () => markers.forEach((marker) => marker.setMap(null));
  }, [map, reports, onSelectReport, error]);

  useEffect(() => {
    if (!map || error || !focusedReportPoint) return;
    map.panTo(focusedReportPoint);
    if (window.matchMedia('(max-width: 620px)').matches) {
      canvas.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [map, focusedReportPoint, error]);

  useEffect(() => {
    if (picking === 'favorite' && map && !error) {
      canvas.current.scrollIntoView({ block: 'nearest' });
    }
  }, [picking, map, error]);

  function resetView() {
    map.fitBounds(belarusBounds, 32);
  }

  return (
    <section className="map-panel" aria-label="Карта маршрутов">
      <div className="map-head">
        <span className="map-caption"><MapPin size={17} /> Беларусь</span>
        <div className="map-actions">
          <button type="button" className={traffic && !error ? 'traffic-toggle is-active' : 'traffic-toggle'}
            disabled={!map || Boolean(error)} aria-pressed={traffic && !error} onClick={() => setTraffic(!traffic)}>
            <TrafficCone size={17} /> Пробки
          </button>
          <button type="button" className={reportsVisible ? 'traffic-toggle is-active' : 'traffic-toggle'}
            disabled={!map || Boolean(error)} aria-pressed={reportsVisible} onClick={onToggleReports}>
            <TriangleAlert size={17} /> Все события
          </button>
          <button type="button" className="traffic-toggle" aria-pressed={picking === 'report'} onClick={onStartReport}>
            <Flag size={17} /> Сообщить
          </button>
        </div>
      </div>
      <div className="map-stage">
        <div ref={canvas} className="map-canvas" hidden={!mapsKey || Boolean(error)} />
        {(!mapsKey || error) && (
          <div className="map-preview">
            <CountryPreview />
            <span className="outline-credit">Границы © Natural Earth, public domain</span>
            <div className="map-connect">
              {error ? <CircleAlert size={20} /> : <CarFront size={21} />}
              <div><strong>{error ? 'Карта недоступна' : 'Интерактивная карта'}</strong>
                <span>{error || 'Подключите Google Maps, чтобы выбирать точки и видеть маршруты.'}</span>
              </div>
              <button type="button" className="small-primary" onClick={error ? () => window.location.reload() : onSetup}>
                {error ? 'Обновить' : 'Подключить'}
              </button>
            </div>
          </div>
        )}
        {mapsKey && !map && !error && <div className="map-loading" role="status">Загружаем карту…</div>}
        {map && !error && (
          <button type="button" className="map-reset" title="Показать всю Беларусь" aria-label="Показать всю Беларусь" onClick={resetView}>
            <LocateFixed size={21} />
          </button>
        )}
        {picking && map && !error && (
          <div className="pick-banner" role="status">
            {pickHint[picking]}
          </div>
        )}
        {reportsVisible && reportsError && <div className="reports-error" role="status">{reportsError}</div>}
        {activeReport && <ReportDetails key={activeReport.id} report={activeReport}
          onClose={() => onSelectReport(null)} onEdit={onEditReport} onRemove={onRemoveReport} />}
      </div>
      {map && !error && activeRoute && <RouteTrafficLegend status={trafficStatus} available={activeRoute.traffic.length > 0} />}
    </section>
  );
}
