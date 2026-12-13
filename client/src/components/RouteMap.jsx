import { useEffect, useRef, useState } from 'react';
import { CarFront, CircleAlert, LocateFixed, MapPin, TrafficCone } from 'lucide-react';
import { belarusBounds } from '../../../config/belarus.mjs';
import { loadGoogleMaps } from '../googleMaps.js';
import CountryPreview from './CountryPreview.jsx';

const center = { lat: 53.75, lng: 27.97 };
const startingZoom = 7;

export default function RouteMap({
  mapsKey, routes, activeId, trip, picking, onPick, onSelectRoute, onSetup, onMapsReady,
}) {
  const canvas = useRef(null);
  const layers = useRef(null);
  const callbacks = useRef({ onPick, onMapsReady, onSelectRoute });
  const [map, setMap] = useState(null);
  const [error, setError] = useState('');
  const [traffic, setTraffic] = useState(false);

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
          gestureHandling: 'cooperative',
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
    const { Circle, LatLngBounds, Polyline } = window.google.maps;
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
      const color = kind === 'origin' ? '#1458dd' : '#102d37';
      return [new Circle({
        map, center: point, radius: 85, strokeColor: '#ffffff', strokeWeight: 3,
        fillColor: color, fillOpacity: 1, clickable: false, zIndex: 20,
      })];
    });

    if (routes.length || (trip.origin && trip.destination)) map.fitBounds(bounds, 48);
    else if (!bounds.isEmpty()) {
      map.panTo(bounds.getCenter());
      map.setZoom(12);
    }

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
    layers.current?.forEach((line, id) => {
      const selected = id === activeId;
      line.setOptions({ strokeOpacity: selected ? 1 : .52, strokeWeight: selected ? 7 : 4, zIndex: selected ? 10 : 1 });
    });
  }, [map, routes, trip, activeId]);

  function resetView() {
    map.fitBounds(belarusBounds, 32);
  }

  return (
    <section className="map-panel" aria-label="Карта маршрутов">
      <div className="map-head">
        <span className="map-caption"><MapPin size={17} /> Беларусь</span>
        <button type="button" className={traffic && !error ? 'traffic-toggle is-active' : 'traffic-toggle'}
          disabled={!map || Boolean(error)} aria-pressed={traffic && !error} onClick={() => setTraffic(!traffic)}>
          <TrafficCone size={17} /> Пробки
        </button>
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
        {picking && map && !error && <div className="pick-banner" role="status">Выберите {picking === 'origin' ? 'начало' : 'конец'} поездки на карте</div>}
      </div>
    </section>
  );
}
