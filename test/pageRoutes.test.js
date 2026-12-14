const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const express = require('express');
const pageRoutes = require('../routes/pageRoutes');
const { serve } = require('./http-fixture.cjs');

const dataFile = path.resolve(__dirname, '../data/routes.json');
const form = {
  origin: ' Минск ', destination: ' Брест ', distanceKm: '350.2',
  durationMin: '210', traffic: 'medium', trafficDelayMin: '12',
};

async function pages(t, fixture = '[]') {
  let contents = fixture;
  const { readFile, writeFile } = fs;
  t.mock.method(fs, 'readFile', async (file, ...options) => file === dataFile ? contents : readFile(file, ...options));
  const write = t.mock.method(fs, 'writeFile', async (file, value, ...options) => {
    if (file !== dataFile) return writeFile(file, value, ...options);
    contents = value;
  });
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.resolve(__dirname, '../views'));
  app.use(express.json(), express.urlencoded({ extended: true }), pageRoutes);
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
  const request = await serve(t, app);
  return { request, write, records: () => JSON.parse(contents) };
}

function submit(request, values, auth = '') {
  return request('/add' + auth, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(values).toString(),
  });
}

test('route pages store normalized form data and keep links in the selected display mode', async (t) => {
  const { request, records } = await pages(t);
  const sampleTime = Date.UTC(2026, 0, 3, 10, 0);
  t.mock.method(Date, 'now', () => sampleTime);

  assert.match((await request('/')).body, /Маршрутов пока нет/);
  const add = await request('/add?auth=1');
  assert.equal(add.status, 200);
  assert.match(add.body, /action="\/add\?auth=1"/);
  assert.match(add.body, /Авторизованный пользователь/);

  const created = await submit(request, form, '?auth=1');
  assert.equal(created.status, 302);
  assert.equal(created.headers.get('location'), '/?auth=1');
  assert.deepEqual(records(), [{
    id: 1, origin: 'Минск', destination: 'Брест', distanceKm: 350.2, durationMin: 210,
    traffic: 'medium', trafficDelayMin: 12, createdAt: new Date(sampleTime).toISOString(),
  }]);

  const second = await submit(request, { ...form, destination: 'Гродно' });
  assert.equal(second.headers.get('location'), '/');
  assert.equal(records()[1].id, 2);
  assert.equal(records()[1].createdAt, new Date(sampleTime + 1).toISOString());

  assert.match((await request('/?auth=1')).body, /href="\/item\/1\?auth=1"/);
  assert.match((await request('/item/2')).body, /Минск → Гродно/);
  assert.equal((await request('/item/99')).status, 404);
});

test('route form returns every validation error without writing data', async (t) => {
  const { request, write, records } = await pages(t);
  const invalid = await submit(request, {
    origin: ' ', destination: 'А', distanceKm: '350.25', durationMin: '2.5',
    traffic: 'unknown', trafficDelayMin: '-1',
  });
  assert.equal(invalid.status, 400);
  for (const message of [/не может быть пустым/, /от 2 до 40 символов/, /кратно шагу/, /целое число/, /не может быть меньше 0/, /допустимый уровень пробок/]) {
    assert.match(invalid.body, message);
  }
  const invalidTypes = await request('/add', { method: 'POST', body: {
    destination: 'Минск@', distanceKm: { value: 1 }, durationMin: 'none', traffic: 'low',
  } });
  assert.equal(invalidTypes.status, 400);
  for (const message of [/обязательно для заполнения/, /недопустимые символы/, /Расстояние» должно содержать число/,
    /Продолжительность» должно содержать число/, /Задержка из-за пробок» обязательно/]) {
    assert.match(invalidTypes.body, message);
  }
  assert.equal(write.mock.callCount(), 0);
  assert.deepEqual(records(), []);
});

test('route pages reject a data file that is not an array', async (t) => {
  const broken = await pages(t, '{"not":"an array"}');
  assert.equal((await broken.request('/')).status, 500);
  assert.equal((await broken.request('/item/1')).status, 500);
  assert.equal((await submit(broken.request, form)).status, 500);
  assert.equal(broken.write.mock.callCount(), 0);
});

test('route form reports a failed write without reporting a successful submission', async (t) => {
  const valid = await pages(t, '[]');
  const currentWrite = fs.writeFile;
  t.mock.method(fs, 'writeFile', async (file, ...options) => {
    if (file === dataFile) throw new Error('Storage write failed');
    return currentWrite(file, ...options);
  });
  const failure = await submit(valid.request, form);
  assert.deepEqual(failure.body, { error: 'Storage write failed' });
  assert.equal(failure.status, 500);
  assert.deepEqual(valid.records(), []);
});
