const routesUrl = 'https://routes.googleapis.com/directions/v2:computeRoutes';

const routeFields = 'routes.distanceMeters,routes.duration,routes.staticDuration,routes.polyline,routes.routeLabels,fallbackInfo';

export function isGooglePlaceId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,255}$/.test(value);
}

const waypoint = ({ placeId, lat, lng }) => placeId
  ? { placeId }
  : { location: { latLng: { latitude: lat, longitude: lng } } };

function routesRequest(origin, destination, key, signal, trafficOnRoute) {
  const body = {
    origin: waypoint(origin),
    destination: waypoint(destination),
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
    computeAlternativeRoutes: true,
    polylineEncoding: 'GEO_JSON_LINESTRING',
    polylineQuality: 'HIGH_QUALITY',
  };
  if (trafficOnRoute) body.extraComputations = ['TRAFFIC_ON_POLYLINE'];

  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': trafficOnRoute
        ? routeFields + ',routes.travelAdvisory.speedReadingIntervals'
        : routeFields,
    },
    body: JSON.stringify(body),
    signal,
  };
}

export async function fetchGoogleRoutes(origin, destination, key, { signal, trafficOnRoute = false }) {
  const request = (withTraffic) => fetch(routesUrl, routesRequest(origin, destination, key, signal, withTraffic));
  const response = await request(trafficOnRoute);
  if (trafficOnRoute && (response.status === 400 || response.status === 403)) {
    await response.body?.cancel();
    return { response: await request(false), trafficStatus: 'unavailable' };
  }

  return { response, trafficStatus: trafficOnRoute ? 'requested' : 'off' };
}
