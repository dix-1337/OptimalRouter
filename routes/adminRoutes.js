const express = require('express');
const { Op } = require('sequelize');
const { sequelize, User, UserBan, AdminAction } = require('../models');
const RoadReport = require('../models/mongo/roadReport');
const { requireSession, sameOriginWrites } = require('../middleware/courseworkSession');
const isAdmin = require('../middleware/isAdmin');
const { logFile } = require('../middleware/requestLogger');
const readRequestLogs = require('../utils/requestLogReader');

const router = express.Router();
const pageSize = 40;

function positiveId(value, max = 2147483647) {
  if (typeof value !== 'string' || !/^\d+$/u.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= max ? number : null;
}

function readSearch(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function pageBefore(req, res, next) {
  if (req.query.before !== undefined) {
    req.before = positiveId(req.query.before, req.path === '/logs' ? Number.MAX_SAFE_INTEGER : 2147483647);
    if (!req.before) return res.status(400).json({ error: 'Неверный номер страницы журнала.' });
  }
  next();
}

function pageRows(rows) {
  const items = rows.slice(0, pageSize);
  return { items, nextBefore: rows.length > pageSize ? items[items.length - 1].id : null };
}

router.use(sameOriginWrites, requireSession, isAdmin, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/users', pageBefore, async (req, res) => {
  const where = req.before ? { id: { [Op.lt]: req.before } } : {};
  const search = readSearch(req.query.search, 100);
  if (search) where.email = { [Op.iLike]: '%' + search.replace(/[\\%_]/gu, '\\$&') + '%' };
  const rows = await User.findAll({
    where, attributes: ['id', 'email', 'role', 'createdAt'],
    include: [{ association: 'ban', attributes: ['reason', 'createdAt'] }],
    order: [['id', 'DESC']], limit: pageSize + 1,
  });
  res.json(pageRows(rows));
});

router.param('userId', (req, res, next, value) => {
  req.targetUserId = positiveId(value);
  if (!req.targetUserId) return res.status(404).json({ error: 'Пользователь не найден.' });
  next();
});

async function changeBan(req, res, reason) {
  const outcome = await sequelize.transaction(async (transaction) => {
    const options = { transaction };
    const user = await User.findByPk(req.targetUserId, { ...options, lock: transaction.LOCK.UPDATE });
    if (!user) return { status: 404, error: 'Пользователь не найден.' };
    if (user.role === 'admin') return { status: 403, error: 'Блокировка доступна для обычных пользователей.' };
    const ban = await UserBan.findByPk(user.id, options);
    if (Boolean(reason) === Boolean(ban)) return null;

    if (reason) await UserBan.create({ userId: user.id, reason }, options);
    else await ban.destroy(options);

    await AdminAction.create({
      action: reason ? 'ban' : 'unban',
      actorEmail: req.user.email,
      targetEmail: user.email,
      reason: reason || ban.reason,
    }, options);
    return null;
  });
  if (outcome) return res.status(outcome.status).json({ error: outcome.error });
  return res.sendStatus(204);
}

router.put('/users/:userId/ban', (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3 || reason.length > 200 || /[\u0000-\u001f\u007f]/u.test(reason)) {
    return res.status(400).json({ error: 'Укажите причину блокировки от 3 до 200 символов.' });
  }
  return changeBan(req, res, reason);
});

router.delete('/users/:userId/ban', (req, res) => changeBan(req, res, null));

router.get('/actions', pageBefore, async (req, res) => {
  const where = req.before ? { id: { [Op.lt]: req.before } } : {};
  const rows = await AdminAction.findAll({ where, order: [['id', 'DESC']], limit: pageSize + 1 });
  res.json(pageRows(rows));
});

router.get('/reports', async (req, res) => {
  const { before } = req.query;
  if (before !== undefined && (typeof before !== 'string' || !/^[a-f\d]{24}$/iu.test(before))) {
    return res.status(400).json({ error: 'Неверный номер страницы событий.' });
  }
  const filter = { expiresAt: { $gt: new Date() } };
  if (before) filter._id = { $lt: before };
  const rows = await RoadReport.find(filter).sort({ _id: -1 }).limit(pageSize + 1)
    .select('category note userId createdAt expiresAt').lean();
  res.json(pageRows(rows.map(({ _id, ...report }) => ({ id: String(_id), ...report }))));
});

router.get('/logs', pageBefore, async (req, res) => {
  const status = positiveId(req.query.status, 599);
  if (req.query.status !== undefined && (!status || status < 100)) {
    return res.status(400).json({ error: 'Неверный код ответа.' });
  }
  const result = await readRequestLogs(logFile, {
    limit: pageSize, before: req.before, search: readSearch(req.query.search, 100), status,
  });
  res.json(result);
});

module.exports = router;
