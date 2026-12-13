const test = require('node:test');
const assert = require('node:assert/strict');
const { reportsNearRoute, routeReportBounds } = require('../client/src/routeNearby.js');

const start = { lat: 53.91, lng: 27.56 };
const end = { lat: 53.91, lng: 27.58 };
const nearMiddle = { id: 'near', point: { lat: 53.9103, lng: 27.57 } };
const farMiddle = { id: 'far', point: { lat: 53.911, lng: 27.57 } };

test('reports beside the middle of a route edge are detected', () => {
  assert.deepEqual(reportsNearRoute([start, end], [nearMiddle, farMiddle]), [nearMiddle]);
});

test('proximity at route ends is bounded and repeated route points are supported', () => {
  const nearStart = { id: 'near-start', point: { lat: 53.91, lng: 27.5594 } };
  const farStart = { id: 'far-start', point: { lat: 53.91, lng: 27.558 } };
  assert.deepEqual(reportsNearRoute([start, start, end], [nearStart, farStart]), [nearStart]);
  assert.deepEqual(reportsNearRoute([start], [nearStart]), []);
});

test('the query box includes nearby events beside and past the ends of the route', () => {
  const [south, west, north, east] = routeReportBounds([start, end]).split(',').map(Number);
  assert.ok(south < start.lat && north > nearMiddle.point.lat);
  assert.ok(west < 27.5594 && east > 27.5806);
  assert.equal(routeReportBounds([]), '');
});
