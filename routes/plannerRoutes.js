const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { isBelarusPoint } = require('../config/belarus.mjs');
const { fetchGoogleRoutes, isGooglePlaceId } = require('../config/googleRoutes.mjs');

const router = express.Router();
const limit = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Слишком много расчётов. Повторите через минуту.' },
});

function validWaypoint(point) {
  return point?.placeId ? isGooglePlaceId(point.placeId) : isBelarusPoint(point);
}

router.post('/routes', limit, async (req, res) => {
  const { origin, destination, trafficOnRoute } = req.body ?? {};
  if (!validWaypoint(origin) || !validWaypoint(destination)) {
    return res.status(400).json({ error: 'Выберите две точки в пределах Беларуси.' });
  }
  if (origin.placeId && destination.placeId ? origin.placeId === destination.placeId
    : !origin.placeId && !destination.placeId && origin.lat === destination.lat && origin.lng === destination.lng) {
    return res.status(400).json({ error: 'Точки отправления и прибытия должны различаться.' });
  }

  const key = process.env.GOOGLE_ROUTES_KEY;
  if (!key) {
    return res.status(503).json({ error: 'Серверный ключ Google Routes ещё не настроен.' });
  }

  try {
    const wantsTraffic = trafficOnRoute === true;
    const enabled = process.env.GOOGLE_ROUTE_TRAFFIC_ENABLED === 'true';
    const { response, trafficStatus } = await fetchGoogleRoutes(origin, destination, key, {
      signal: AbortSignal.timeout(15_000),
      trafficOnRoute: wantsTraffic && enabled,
    });
    const data = await response.json();
    if (response.status === 429) {
      return res.status(429).json({ error: 'Лимит Google Routes исчерпан. Повторите позже.' });
    }
    if (!response.ok) {
      return res.status(502).json({ error: 'Google отклонил запрос маршрута. Повторите позже.' });
    }
    if (!data.routes?.length) {
      return res.status(404).json({ error: 'Автомобильный маршрут между этими точками не найден.' });
    }
    return res.json({ ...data, trafficStatus: wantsTraffic && !enabled ? 'notConfigured' : trafficStatus });
  } catch {
    return res.status(502).json({ error: 'Google Routes сейчас недоступен. Повторите позже.' });
  }
});

module.exports = router;
