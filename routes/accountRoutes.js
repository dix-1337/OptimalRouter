const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { SavedTrip } = require('../models');
const { publicAccount } = require('../middleware/accountAccess');
const { login, register } = require('../controllers/authController');
const { isBelarusPoint } = require('../config/belarus.mjs');
const { isGooglePlaceId } = require('../config/googleRoutes.mjs');
const {
  sessionCookie, cookieOptions, readSession, requireSession, sameOriginWrites,
} = require('../middleware/courseworkSession');

const router = express.Router();
const limitAuth = rateLimit({
  limit: 12, windowMs: 60_000, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Слишком много попыток. Попробуйте через минуту.' },
});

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

function ownerScope(req) {
  return { id: req.params.id, userId: req.user.id };
}

router.use(sameOriginWrites);
router.get('/session', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const account = await readSession(req);
  if (account?.ban) res.clearCookie(sessionCookie, cookieOptions(req));
  res.json({ user: account && !account.ban ? publicAccount(account) : null });
});

router.post('/register', limitAuth, (req, res, next) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || email.length > 254 ||
      typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: 'Проверьте почту и пароль. В пароле должно быть от 8 символов и до 72 байт.' });
  }
  return register(req, res, next);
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

router.use('/trips', requireSession, (_req, res, next) => {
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
  if (!/^\d{1,10}$/u.test(value) || Number(value) < 1 || Number(value) > 2147483647) {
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

module.exports = router;
