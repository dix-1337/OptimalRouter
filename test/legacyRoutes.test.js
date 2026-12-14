const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');
const { serve } = require('./http-fixture.cjs');

// Model methods are replaced per test. This connection string stays local to the test process.
process.env.DATABASE_URL = 'postgres://fixture:fixture@127.0.0.1:1/fixture';
const { Route, User } = require('../models');
const TrafficSegment = require('../models/trafficSegment');
const routeRoutes = require('../routes/routeRoutes');
const trafficRoutes = require('../routes/trafficRoutes');

const secret = 'legacy-route-tests';
const missingId = '510000000000000000000001';
const recordId = '510000000000000000000002';
const earlyId = '510000000000000000000003';
const lateId = '510000000000000000000004';
const early = { _id: earlyId, level: 'low', delayMin: 1, recordedAt: '2026-01-03T08:00:00Z' };
const late = { _id: lateId, level: 'medium', delayMin: 4, recordedAt: '2026-01-03T08:15:00Z' };
const grounds = { origin: ' Минск ', destination: ' Гродно ' };

function token(id) {
  return jwt.sign({ id }, secret, { expiresIn: '5m' });
}

async function web(t) {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = secret;
  t.after(() => {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
  });
  t.mock.method(User, 'findByPk', async (id) => ({
    1: { id: 1, email: 'driver@example.test', role: 'user' },
    2: { id: 2, email: 'admin@example.test', role: 'admin' },
    3: { id: 3, email: 'blocked@example.test', role: 'user', ban: { reason: 'fixture' } },
  })[id] ?? null);
  const app = express();
  app.use(express.json());
  app.use('/routes', routeRoutes);
  app.use('/traffic', trafficRoutes);
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
  return serve(t, app);
}

test('legacy route APIs require a current bearer session and reserve route changes for administrators', async (t) => {
  const request = await web(t);
  const valid = token(1);
  const readRoutes = t.mock.method(Route, 'findAll', async () => []);
  for (const invalid of [undefined, '', 'not-a-token', token(91), jwt.sign({ id: 1 }, secret, { expiresIn: -1 })]) {
    assert.equal((await request('/routes', { token: invalid })).status, 401);
  }
  assert.equal((await request('/traffic', { token: token(3) })).status, 403);
  assert.equal((await request('/routes/1', { method: 'PUT', token: valid, body: grounds })).status, 403);
  assert.equal((await request('/routes/1', { method: 'DELETE', token: valid })).status, 403);
  assert.equal(readRoutes.mock.callCount(), 0);
  assert.equal((await request('/routes', { token: valid })).status, 200);
  assert.equal(readRoutes.mock.callCount(), 1);
});

test('route API fills defaults, keeps stable IDs when updating and deletes only the selected route', async (t) => {
  const request = await web(t);
  const user = token(1);
  const admin = token(2);
  const entries = new Map([[7,{ id: 7, origin: 'Лида', destination: 'Слоним' }]]);
  t.mock.method(Route, 'findAll', async (options) => {
    assert.deepEqual(options.order, [['id', 'ASC']]);
    return [...entries.values()].sort((a, b) => a.id - b.id);
  });
  t.mock.method(Route, 'findByPk', async (id) => entries.get(id) ?? null);
  t.mock.method(Route, 'create', async (data) => {
    const record = { id: 8, ...data };
    entries.set(record.id, record);
    return record;
  });
  t.mock.method(Route, 'update', async (data, { where: { id } }) => {
    if (!entries.has(id)) return [0];
    entries.set(id, { id, ...data });
    return [1];
  });
  t.mock.method(Route, 'destroy', async ({ where: { id } }) => Number(entries.delete(id)));

  assert.equal((await request('/routes/no-id', { token: user })).status, 400);
  assert.equal((await request('/routes/99', { token: user })).status, 404);
  assert.equal((await request('/routes', { method: 'POST', token: user, body: { origin: 'Минск' } })).status, 400);
  const created = await request('/routes', { method: 'POST', token: user, body: grounds });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body, {
    id: 8, origin: 'Минск', destination: 'Гродно', distanceKm: 0, durationMin: 0, traffic: 'low', trafficDelayMin: 0,
  });
  assert.deepEqual((await request('/routes/8', { token: user })).body, created.body);
  assert.deepEqual((await request('/routes', { token: user })).body.map(({ id }) => id), [7, 8]);

  const replacement = { ...grounds, destination: ' Брест ', distanceKm: 346, durationMin: 210, traffic: 'medium', trafficDelayMin: 12 };
  assert.equal((await request('/routes/no-id', { method: 'PUT', token: admin, body: replacement })).status, 400);
  assert.equal((await request('/routes/8', { method: 'PUT', token: admin, body: { destination: '' } })).status, 400);
  assert.equal((await request('/routes/99', { method: 'PUT', token: admin, body: replacement })).status, 404);
  const updated = await request('/routes/8', { method: 'PUT', token: admin, body: replacement });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body, { ...replacement, id: 8, origin: 'Минск', destination: 'Брест' });

  assert.equal((await request('/routes/0', { method: 'DELETE', token: admin })).status, 400);
  assert.equal((await request('/routes/99', { method: 'DELETE', token: admin })).status, 404);
  assert.deepEqual((await request('/routes/8', { method: 'DELETE', token: admin })).body, updated.body);
  assert.deepEqual((await request('/routes', { token: user })).body.map(({ id }) => id), [7]);
});

test('traffic readings distinguish edits to historic observations from edits to the current reading', async (t) => {
  const request = await web(t);
  const driver = token(1);
  const segment = new TrafficSegment({ _id: recordId, roadName: 'Проспект', readings: [early, late], currentTraffic: late });
  t.mock.method(TrafficSegment, 'findById', async (id) => id === recordId ? segment : null);
  const save = t.mock.method(segment, 'save', async () => {
    await segment.validate();
    return segment;
  });
  const readingPath = (id, readingId) => '/traffic/' + id + '/readings/' + readingId;
  const patch = (id, readingId, body) => request(readingPath(id, readingId), { method: 'PATCH', token: driver, body });
  assert.equal((await patch('invalid', earlyId, { delayMin: 2 })).status, 400);
  assert.equal((await patch(recordId, earlyId, {})).status, 400);
  assert.equal((await patch(recordId, earlyId, { level: 'unknown' })).status, 400);
  assert.equal((await patch(recordId, earlyId, { delayMin: -1 })).status, 400);
  assert.equal((await patch(missingId, earlyId, { delayMin: 2 })).status, 404);
  assert.equal((await patch(recordId, missingId, { delayMin: 2 })).status, 404);
  assert.equal(save.mock.callCount(), 0);

  const historic = await patch(recordId, earlyId, { delayMin: 2 });
  assert.equal(historic.status, 200);
  assert.equal(historic.body.readings[0].delayMin, 2);
  assert.equal(historic.body.currentTraffic.delayMin, 4);
  const current = await patch(recordId, lateId, { level: 'high', delayMin: 9 });
  assert.equal(current.body.currentTraffic.level, 'high');
  assert.equal(current.body.currentTraffic.delayMin, 9);
  assert.equal(current.body.currentTraffic.recordedAt, current.body.readings[1].recordedAt);

  const add = (id, body) => request('/traffic/' + id + '/readings', { method: 'POST', token: driver, body });
  assert.equal((await add('invalid', { level: 'low', delayMin: 0 })).status, 400);
  assert.equal((await add(recordId, { level: 'low', delayMin: '0' })).status, 400);
  assert.equal((await add(missingId, { level: 'low', delayMin: 0 })).status, 404);
  const added = await add(recordId, { level: 'low', delayMin: 0, recordedAt: '2026-01-03T08:30:00Z' });
  assert.equal(added.status, 201);
  assert.equal(added.body.readings.length, 3);
  assert.equal(added.body.currentTraffic.delayMin, 0);
  assert.equal(save.mock.callCount(), 3);
});

test('traffic segment CRUD normalizes input and reports missing records', async (t) => {
  const request = await web(t);
  const driver = token(1);
  let segment = null;
  const create = t.mock.method(TrafficSegment, 'create', async (data) => {
    const doc = new TrafficSegment({ _id: recordId, ...data });
    await doc.validate();
    segment = doc;
    return segment;
  });
  t.mock.method(TrafficSegment, 'find', () => ({
    async sort(order) {
      assert.deepEqual(order, { createdAt: -1 });
      return segment ? [segment] : [];
    },
  }));
  t.mock.method(TrafficSegment, 'findById', async (id) => id === recordId ? segment : null);
  t.mock.method(TrafficSegment, 'findByIdAndUpdate', async (id, data, options) => {
    assert.equal(options.runValidators, true);
    if (id !== recordId || !segment) return null;
    segment.set(data);
    await segment.validate();
    return segment;
  });
  t.mock.method(TrafficSegment, 'findByIdAndDelete', async (id) => {
    if (id !== recordId) return null;
    const previous = segment;
    segment = null;
    return previous;
  });
  const valid = { roadName: ' Проспект ', currentTraffic: { level: 'low', delayMin: 1 }, readings: [] };
  for (const body of [
    { ...valid, roadName: 'x' },
    { ...valid, roadName: 'x'.repeat(121) },
    { ...valid, currentTraffic: { level: 'free', delayMin: 1 } },
    { ...valid, readings: [{ level: 'low', delayMin: -2 }] },
    { ...valid, readings: {} },
  ]) {
    assert.equal((await request('/traffic', { method: 'POST', token: driver, body })).status, 400);
  }
  assert.equal(create.mock.callCount(), 0);
  assert.equal((await request('/traffic/bad-id', { token: driver })).status, 400);
  assert.equal((await request('/traffic/' + recordId, { token: driver })).status, 404);

  const created = await request('/traffic', { method: 'POST', token: driver, body: valid });
  assert.equal(created.status, 201);
  assert.equal(created.body.roadName, 'Проспект');
  assert.equal(created.body.readings.length, 1);
  assert.equal(created.body.currentTraffic.delayMin, 1);
  assert.deepEqual((await request('/traffic', { token: driver })).body.map((record) => record._id), [recordId]);
  assert.equal((await request('/traffic/' + recordId, { token: driver })).body.roadName, 'Проспект');

  for (const [id, body, expected] of [['bad-id', valid, 400], [recordId, {}, 400], [missingId, valid, 404]]) {
    assert.equal((await request('/traffic/' + id, { method: 'PUT', token: driver, body })).status, expected);
  }
  const changed = await request('/traffic/' + recordId, {
    method: 'PUT', token: driver, body: { ...valid, readings: [early, late] },
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.currentTraffic.delayMin, 4);
  assert.equal((await request('/traffic/bad-id', { method: 'DELETE', token: driver })).status, 400);
  assert.equal((await request('/traffic/' + missingId, { method: 'DELETE', token: driver })).status, 404);
  assert.equal((await request('/traffic/' + recordId, { method: 'DELETE', token: driver })).body._id, recordId);
  assert.deepEqual((await request('/traffic', { token: driver })).body, []);
});
