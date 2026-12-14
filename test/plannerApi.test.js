const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const { serve } = require('./http-fixture.cjs');

const origin = { lat: 53.91, lng: 27.55 };
const destination = { lat: 53.91, lng: 27.63 };
const endpoint = '/api/planner/routes';
const directions = { origin, destination, trafficOnRoute: true };

test('server planner validates waypoints and maps provider results, quota and errors to API responses', async (t) => {
  const keyBefore = process.env.GOOGLE_ROUTES_KEY;
  const enabledBefore = process.env.GOOGLE_ROUTE_TRAFFIC_ENABLED;
  t.after(() => {
    if (keyBefore === undefined) delete process.env.GOOGLE_ROUTES_KEY;
    else process.env.GOOGLE_ROUTES_KEY = keyBefore;
    if (enabledBefore === undefined) delete process.env.GOOGLE_ROUTE_TRAFFIC_ENABLED;
    else process.env.GOOGLE_ROUTE_TRAFFIC_ENABLED = enabledBefore;
  });
  delete process.env.GOOGLE_ROUTES_KEY;
  delete process.env.GOOGLE_ROUTE_TRAFFIC_ENABLED;
  const app = express();
  app.use(express.json());
  app.use('/api/planner', require('../routes/plannerRoutes'));
  const request = await serve(t, app);
  const submit = (body) => request(endpoint, { method: 'POST', body });
  let reply;
  const google = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://routes.googleapis.com/directions/v2:computeRoutes');
    assert.equal(options.headers['X-Goog-Api-Key'], 'test-only');
    assert.equal(options.method, 'POST');
    return reply(options);
  });
  assert.equal((await submit({ ...directions, origin: { lat: 0, lng: 0 } })).status, 400);
  assert.equal((await submit({ ...directions, destination: origin })).status, 400);
  assert.equal((await submit({ origin: { placeId: 'Same' }, destination: { placeId: 'Same' } })).status, 400);
  assert.equal((await submit(directions)).status, 503);
  assert.equal(google.mock.callCount(), 0);

  process.env.GOOGLE_ROUTES_KEY = 'test-only';
  const routes = [{ distanceMeters: 8500, duration: '780s' }];
  reply = ({ body }) => {
    const sent = JSON.parse(body);
    assert.equal(sent.extraComputations, undefined);
    assert.equal(sent.routingPreference, 'TRAFFIC_AWARE_OPTIMAL');
    return Response.json({ routes });
  };
  const withoutColor = await submit(directions);
  assert.equal(withoutColor.status, 200);
  assert.deepEqual(withoutColor.body, { routes, trafficStatus: 'notConfigured' });

  process.env.GOOGLE_ROUTE_TRAFFIC_ENABLED = 'true';
  reply = ({ body }) => {
    const sent = JSON.parse(body);
    assert.deepEqual(sent.extraComputations, ['TRAFFIC_ON_POLYLINE']);
    return Response.json({ routes });
  };
  assert.deepEqual((await submit(directions)).body, { routes, trafficStatus: 'requested' });
  for (const [status, response, expected] of [
    [429, { error: 'quota' }, 429],
    [500, { error: 'provider error' }, 502],
    [200, { routes: [] }, 404],
  ]) {
    reply = () => Response.json(response, { status });
    assert.equal((await submit(directions)).status, expected);
  }
  reply = () => { throw new Error('Provider unreachable'); };
  assert.match((await submit(directions)).body.error, /недоступен/);
});
