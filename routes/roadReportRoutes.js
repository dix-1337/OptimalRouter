const express = require('express');
const { rateLimit } = require('express-rate-limit');
const RoadReport = require('../models/mongo/roadReport');
const { categories, hoursActive, maxNote } = require('../config/roadReports.json');
const { isBelarusPoint } = require('../config/belarus.mjs');
const { readSession, requireSession, sameOriginWrites } = require('../middleware/courseworkSession');

const reportLimit = rateLimit({
  limit: 5, windowMs: 60_000, keyGenerator: (req) => String(req.user.id),
  standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Подождите минуту перед отправкой следующего сообщения.' },
});

function parseBounds(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split(',');
  if (parts.length !== 4 || parts.some((part) => !part.trim())) return null;
  const [south, west, north, east] = parts.map(Number);
  if ([south, west, north, east].some((coordinate) => !Number.isFinite(coordinate)) ||
      south < -90 || north > 90 || west < -180 || east > 180 || south >= north || west >= east) return null;
  return { 'point.lat': { $gte: south, $lte: north }, 'point.lng': { $gte: west, $lte: east } };
}

function publicReport(row, viewer) {
  const author = viewer?.id === row.userId;
  return {
    id: String(row._id),
    category: row.category,
    note: row.note,
    point: row.point,
    expiresAt: row.expiresAt,
    editable: author,
    manageable: viewer?.role === 'admin' || author,
  };
}

function validCategory(category) {
  return typeof category === 'string' && Object.hasOwn(categories, category);
}

function validNote(note) {
  return typeof note === 'string' && note.trim().length <= maxNote && !/[\u0000-\u001f\u007f]/u.test(note.trim());
}

function validReportId(id) {
  return /^[a-f\d]{24}$/iu.test(id);
}

module.exports = function createRoadReportRoutes(namespace) {
  const router = express.Router();
  router.use(sameOriginWrites);

  async function sendReports(req, res, pointFilter, limit) {
    const account = await readSession(req);
    const viewer = account?.ban ? null : account;
    const query = RoadReport.find({ expiresAt: { $gt: new Date() }, ...pointFilter }).sort({ createdAt: -1 });
    if (limit) query.limit(limit);
    const reports = await query.lean();
    res.set('Cache-Control', 'no-store');
    return res.json({ reports: reports.map((row) => publicReport(row, viewer)) });
  }

  router.get('/', (req, res) => sendReports(req, res, {}, 200));
  router.post('/nearby', (req, res) => {
    const pointFilter = parseBounds(req.body?.bounds);
    if (!pointFilter) return res.status(400).json({ error: 'Границы области событий заданы неверно.' });
    return sendReports(req, res, pointFilter);
  });

  router.post('/', requireSession, reportLimit, async (req, res) => {
    const { category, point, note = '' } = req.body ?? {};
    if (!isBelarusPoint(point) || !validCategory(category) || !validNote(note)) {
      return res.status(400).json({ error: 'Выберите тип события, точку в Беларуси и описание до 280 символов.' });
    }
    const report = await RoadReport.create({
      userId: req.user.id, category, point: { lat: point.lat, lng: point.lng },
      note: note.trim(), expiresAt: new Date(Date.now() + hoursActive * 60 * 60 * 1000),
    });
    namespace.emit('reports:changed');
    res.status(201).json({ report: publicReport(report.toObject(), req.user) });
  });

  router.patch('/:id', requireSession, reportLimit, async (req, res) => {
    if (!validReportId(req.params.id)) return res.status(404).json({ error: 'Активное сообщение не найдено.' });
    const { category, note } = req.body ?? {};
    if ((category === undefined && note === undefined) ||
        (category !== undefined && !validCategory(category)) ||
        (note !== undefined && !validNote(note))) {
      return res.status(400).json({ error: 'Укажите тип события или описание до 280 символов.' });
    }
    const changes = {};
    if (category !== undefined) changes.category = category;
    if (note !== undefined) changes.note = note.trim();
    const report = await RoadReport.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id, expiresAt: { $gt: new Date() } },
      { $set: changes },
      { new: true, runValidators: true },
    ).lean();
    if (!report) return res.status(404).json({ error: 'Активное сообщение не найдено.' });
    namespace.emit('reports:changed');
    res.json({ report: publicReport(report, req.user) });
  });

  router.delete('/:id', requireSession, async (req, res) => {
    if (!validReportId(req.params.id)) return res.status(404).json({ error: 'Сообщение не найдено.' });
    const filter = { _id: req.params.id };
    if (req.user.role !== 'admin') filter.userId = req.user.id;
    if (!(await RoadReport.deleteOne(filter)).deletedCount) {
      return res.status(404).json({ error: 'Сообщение не найдено.' });
    }
    namespace.emit('reports:changed');
    res.sendStatus(204);
  });

  return router;
};
