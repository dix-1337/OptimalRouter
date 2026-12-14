const express = require('express');
const limitAuth = require('../middleware/authRateLimit');
const { confirmRegistration } = require('../services/emailVerification');
const { FavoritePlace, SavedTrip } = require('../models');
const { publicAccount } = require('../middleware/accountAccess');
const { login, register } = require('../controllers/authController');
const { isBelarusPoint } = require('../config/belarus.mjs');
const { isGooglePlaceId } = require('../config/googleRoutes.mjs');
const {
  sessionCookie, cookieOptions, readSession, requireSession, sameOriginWrites,
} = require('../middleware/courseworkSession');

const router = express.Router();

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= maxLength && !/[\u0000-\u001f\u007f]/u.test(text) ? text : null;
}

function waypoint(value) {
  if (isGooglePlaceId(value?.placeId)) {
    return { placeId: value.placeId };
  }
  if (!isBelarusPoint(value)) return null;
  return { lat: value.lat, lng: value.lng };
}

function tripFields(trip) {
  const { id, name, origin, destination } = trip;
  return { id, name, origin, destination };
}

function placeFields({ id, name, point }) {
  return { id, name, point };
}

function ownerScope(req, id = req.params.id) {
  return { id, userId: req.user.id };
}

function validId(value) {
  return /^\d{1,10}$/u.test(value) && Number(value) >= 1 && Number(value) <= 2147483647;
}

function placeValues({ name, point }) {
  const cleanName = cleanText(name, 100);
  if (!cleanName || !isBelarusPoint(point)) return null;
  return { name: cleanName, point: { lat: point.lat, lng: point.lng } };
}

router.use(sameOriginWrites);
router.get('/session', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const account = await readSession(req);
  if (account?.ban) res.clearCookie(sessionCookie, cookieOptions(req));
  res.json({ user: account && !account.ban ? publicAccount(account) : null });
});

router.post('/register', limitAuth, register);

router.post('/confirm-email', limitAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!await confirmRegistration(req.body?.token)) {
    return res.status(400).json({ error: 'Ссылка недействительна или устарела. Если аккаунт ещё не создан, повторите регистрацию.' });
  }
  res.sendStatus(204);
});

router.post('/login', limitAuth, (req, res, next) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || email.length > 254 ||
      typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: 'Проверьте почту и пароль.' });
  }
  return login(req, res, next, (token, user) => {
    res.cookie(sessionCookie, token, cookieOptions(req));
    res.set('Cache-Control', 'no-store');
    return res.json({ user });
  });
});

router.post('/logout', (req, res) => {
  res.clearCookie(sessionCookie, cookieOptions(req));
  res.sendStatus(204);
});

router.use(['/trips', '/places'], requireSession, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/trips', async (req, res) => {
  const trips = await SavedTrip.findAll({ where: { userId: req.user.id }, order: [['createdAt', 'DESC'], ['id', 'DESC']] });
  res.json({ trips: trips.map(tripFields) });
});

router.post('/trips', async (req, res) => {
  const data = req.body ?? {};
  const name = cleanText(data.name, 100);
  const origin = waypoint(data.origin);
  const destination = waypoint(data.destination);
  if (!name || !origin || !destination || JSON.stringify(origin) === JSON.stringify(destination)) {
    return res.status(400).json({ error: 'Укажите название до 100 символов и две разные точки поездки.' });
  }
  const trip = await SavedTrip.create({ name, origin, destination, userId: req.user.id });
  res.status(201).json({ trip: tripFields(trip) });
});

router.param('id', (req, res, next, value) => {
  if (!validId(value)) {
    return res.status(404).json({ error: 'Поездка не найдена.' });
  }
  next();
});

router.patch('/trips/:id', async (req, res) => {
  const name = cleanText(req.body?.name, 100);
  if (!name) return res.status(400).json({ error: 'Введите название до 100 символов.' });
  const [, trips] = await SavedTrip.update({ name }, { where: ownerScope(req), returning: true });
  if (!trips.length) return res.status(404).json({ error: 'Поездка не найдена.' });
  res.json({ trip: tripFields(trips[0]) });
});

router.delete('/trips/:id', async (req, res) => {
  if (!await SavedTrip.destroy({ where: ownerScope(req) })) {
    return res.status(404).json({ error: 'Поездка не найдена.' });
  }
  res.sendStatus(204);
});

const invalidPlace = 'Укажите название до 100 символов и точку в пределах Беларуси.';
const missingPlace = 'Избранное место не найдено.';

router.param('placeId', (_req, res, next, value) => {
  if (!validId(value)) return res.status(404).json({ error: missingPlace });
  next();
});

router.get('/places', async (req, res) => {
  const places = await FavoritePlace.findAll({
    where: { userId: req.user.id },
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
  });
  res.json({ places: places.map(placeFields) });
});

router.post('/places', async (req, res) => {
  const values = placeValues(req.body ?? {});
  if (!values) return res.status(400).json({ error: invalidPlace });
  const place = await FavoritePlace.create({ ...values, userId: req.user.id });
  res.status(201).json({ place: placeFields(place) });
});

router.put('/places/:placeId', async (req, res) => {
  const values = placeValues(req.body ?? {});
  if (!values) return res.status(400).json({ error: invalidPlace });
  const where = ownerScope(req, req.params.placeId);
  const [, places] = await FavoritePlace.update(values, { where, returning: true });
  if (!places.length) return res.status(404).json({ error: missingPlace });
  res.json({ place: placeFields(places[0]) });
});

router.delete('/places/:placeId', async (req, res) => {
  if (!await FavoritePlace.destroy({ where: ownerScope(req, req.params.placeId) })) {
    return res.status(404).json({ error: missingPlace });
  }
  res.sendStatus(204);
});

module.exports = router;
