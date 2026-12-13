import { fetchGoogleRoutes } from '../../config/googleRoutes.mjs';
import { trafficSegments } from './routeTraffic.js';

export const cityPoints = {
  minsk: { label: 'Минск, ж/д вокзал', lat: 53.8907, lng: 27.5502 },
  library: { label: 'Минск, Национальная библиотека', lat: 53.9314, lng: 27.6462 },
  brest: { label: 'Брест, привокзальная площадь', lat: 52.1046, lng: 23.6879 },
  grodno: { label: 'Гродно, Советская площадь', lat: 53.6778, lng: 23.8295 },
  gomel: { label: 'Гомель, площадь Ленина', lat: 52.4237, lng: 31.0166 },
  vitebsk: { label: 'Витебск, площадь Победы', lat: 55.1836, lng: 30.2026 },
  mogilev: { label: 'Могилёв, площадь Славы', lat: 53.8944, lng: 30.3306 },
};

export const quickTrips = [
  { title: 'Вокзал → Библиотека', subtitle: 'По Минску', origin: cityPoints.minsk, destination: cityPoints.library },
  { title: 'Минск → Гродно', subtitle: 'Между городами', origin: cityPoints.minsk, destination: cityPoints.grodno },
  { title: 'Брест → Гомель', subtitle: 'Между городами', origin: cityPoints.brest, destination: cityPoints.gomel },
];

export const routeColors = ['#1458dd', '#7458aa', '#315d71', '#9d4f87'];

export const distance = (meters) => new Intl.NumberFormat('ru-BY', {
  style: 'unit', unit: 'kilometer', maximumFractionDigits: 1,
}).format(meters / 1000);

export function duration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} ч ${minutes % 60} мин` : `${minutes} мин`;
}

export async function planTrip(origin, destination, demoKey, { signal, trafficOnRoute }) {
  const provider = demoKey
    ? await fetchGoogleRoutes(origin, destination, demoKey, { signal, trafficOnRoute })
    : {
        response: await fetch('/api/planner/routes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin, destination, trafficOnRoute }),
          signal,
        }),
      };
  const { response } = provider;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = demoKey
      ? data?.error?.message?.replaceAll(demoKey, '[ключ скрыт]')
      : data?.error;
    throw new Error(message || 'Не удалось рассчитать маршрут. Повторите запрос.');
  }

  const routes = (data?.routes ?? []).flatMap((route) => {
    const coordinates = route.polyline?.geoJsonLinestring?.coordinates;
    const seconds = Number.parseFloat(route.duration);
    const baseSeconds = Number.parseFloat(route.staticDuration);
    if (!Array.isArray(coordinates) || coordinates.length < 2 ||
        !Number.isFinite(seconds) || !Number.isFinite(route.distanceMeters)) return [];
    const path = coordinates.map(([lng, lat]) => ({ lat, lng }));
    return [{
      seconds,
      baseSeconds,
      meters: route.distanceMeters,
      path,
      traffic: trafficSegments(path, route.travelAdvisory?.speedReadingIntervals),
    }];
  }).sort((a, b) => a.seconds - b.seconds || a.meters - b.meters)
    .map((route, index) => ({ ...route, id: index + 1, color: routeColors[index % routeColors.length] }));

  if (!routes.length) throw new Error('Автомобильный маршрут между этими точками не найден.');
  return { routes, fallback: data.fallbackInfo, trafficStatus: provider.trafficStatus ?? data.trafficStatus };
}
