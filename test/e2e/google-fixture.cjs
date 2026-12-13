const { expect } = require('@playwright/test');

const origin = { lat: 53.91, lng: 27.55 };
const destination = { lat: 53.91, lng: 27.63 };
const near = { lat: 53.91025, lng: 27.59 };

const maps = [
  'window.mapFixture = { lines: [] };',
  'class FakeMap { addListener(event, callback) { mapFixture[event] = callback; return {remove() {}}; } setOptions() {} fitBounds() {} panTo() {} }',
  'class FakePlaces extends HTMLElement {}',
  'customElements.define("gmp-place-autocomplete", FakePlaces);',
  'class OverlayView { static preventMapHitsAndGesturesFrom() {} getPanes() { const target = document.querySelector(".map-canvas"); return {markerLayer: target, overlayMouseTarget: target}; } getProjection() { return {fromLatLngToDivPixel: () => ({x: 120, y: 120})}; } setMap(map) { if (map) { this.onAdd(); this.draw(); } else { this.onRemove(); } } }',
  'class Polyline { constructor(options) { this.options = options; mapFixture.lines.push(this); } addListener() {} setOptions(options) { Object.assign(this.options, options); } setMap() {} }',
  'window.google = {maps: {importLibrary: async () => ({Map: FakeMap, PlaceAutocompleteElement: FakePlaces}), OverlayView, LatLngBounds: class { extend() {} }, TrafficLayer: class {setMap() {}}, Polyline, event: {clearInstanceListeners() {}}}};',
  'window.initCourseworkMap();',
].join('\n');

const firstRoute = {
  distanceMeters: 8500, duration: '780s', staticDuration: '839s',
  polyline: { geoJsonLinestring: { coordinates: [[27.55, 53.91], [27.59, 53.91], [27.63, 53.91]] } },
};

const secondRoute = {
  distanceMeters: 9000, duration: '970s', staticDuration: '1000s',
  polyline: { geoJsonLinestring: { coordinates: [[27.55, 53.91], [27.59, 53.94], [27.63, 53.91]] } },
};

async function mockGoogle(page, { allowTraffic = true } = {}) {
  const calls = [];
  await page.route('https://maps.googleapis.com/maps/api/js?*', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: maps }));
  await page.route('https://routes.googleapis.com/**', (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    const traffic = body.extraComputations?.includes('TRAFFIC_ON_POLYLINE');
    if (traffic && !allowTraffic) return route.fulfill({ status: 403, json: { error: { message: 'Unavailable' } } });
    const first = traffic ? {
      ...firstRoute,
      travelAdvisory: { speedReadingIntervals: [
        { endPolylinePointIndex: 1, speed: 'NORMAL' },
        { startPolylinePointIndex: 1, endPolylinePointIndex: 2, speed: 'SLOW' },
      ] },
    } : firstRoute;
    return route.fulfill({ json: { routes: [secondRoute, first] } });
  });
  return calls;
}

async function setupMap(page) {
  await page.getByRole('button', { name: 'Подключить Google', exact: true }).click();
  await page.getByLabel('Google Maps Demo Key', { exact: true }).fill('fixture-demo-key');
  await page.getByRole('button', { name: 'Подключить карту' }).click();
  await page.waitForFunction(() => window.mapFixture?.click);
}

async function pick(page, label, point) {
  await page.getByRole('button', { name: 'Выбрать на карте: ' + label, exact: true }).click();
  await page.evaluate((coordinates) => window.mapFixture.click({ latLng: { toJSON: () => coordinates } }), point);
  await expect(page.getByRole('button', { name: 'Очистить: ' + label, exact: true })).toBeVisible();
}

module.exports = { origin, destination, near, mockGoogle, setupMap, pick };