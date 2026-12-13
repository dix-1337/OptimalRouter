const assert = require('node:assert/strict');
const test = require('node:test');

test('Google routing requests only use a fallback when route coloring is refused', async (t) => {
  const { fetchGoogleRoutes } = await import('../config/googleRoutes.mjs');
  const origin = { lat: 53.91, lng: 27.55 };
  const destination = { placeId: 'ChIJTestFixture' };
  const controller = new AbortController();
  const response = new Response('{}', { status: 403 });
  const queued = [response, new Response('{}'), new Response('{}', { status: 429 })];
  const fetch = t.mock.method(globalThis, 'fetch', async () => queued.shift());

  const result = await fetchGoogleRoutes(origin, destination, 'fixture-key', { signal: controller.signal, trafficOnRoute: true });
  assert.equal(result.trafficStatus, 'unavailable');
  assert.equal(result.response.status, 200);
  assert.equal(response.bodyUsed, true);
  const [{ arguments: [url, first] }, { arguments: [, second] }] = fetch.mock.calls;
  assert.equal(new URL(url).hostname, 'routes.googleapis.com');
  assert.equal(first.signal, controller.signal);
  assert.equal(first.headers['X-Goog-Api-Key'], 'fixture-key');
  assert.match(first.headers['X-Goog-FieldMask'], /speedReadingIntervals/u);
  assert.doesNotMatch(second.headers['X-Goog-FieldMask'], /speedReadingIntervals/u);
  assert.deepEqual(JSON.parse(first.body), {
    origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
    destination: { placeId: destination.placeId },
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
    computeAlternativeRoutes: true,
    polylineEncoding: 'GEO_JSON_LINESTRING',
    polylineQuality: 'HIGH_QUALITY',
    extraComputations: ['TRAFFIC_ON_POLYLINE'],
  });
  assert.ok(!Object.hasOwn(JSON.parse(second.body), 'extraComputations'));

  const limited = await fetchGoogleRoutes(origin, destination, 'fixture-key', { trafficOnRoute: true });
  assert.equal(limited.response.status, 429);
  assert.equal(fetch.mock.callCount(), 3);
});

test('route coloring uses a shared endpoint and ignores invalid intervals', async () => {
  const { trafficSegments, trafficStyles } = await import('../client/src/routeTraffic.js');
  const path = [1, 2, 3, 4].map(lng => ({lat: 53, lng}));
  assert.deepEqual(trafficSegments(path, [
    { endPolylinePointIndex: 2, speed: 'NORMAL' },
    { startPolylinePointIndex: 2, endPolylinePointIndex: 3, speed: 'TRAFFIC_JAM' },
    { startPolylinePointIndex: 3, endPolylinePointIndex: 5, speed: 'SLOW' },
    { endPolylinePointIndex: 1, speed: 'UNKNOWN' },
    null,
  ]), [
    { path: path.slice(0, 3), color: trafficStyles.NORMAL.color },
    { path: path.slice(2), color: trafficStyles.TRAFFIC_JAM.color },
  ]);
  assert.deepEqual(trafficSegments(path), []);
});