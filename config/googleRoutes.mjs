export const routesUrl = 'https://routes.googleapis.com/directions/v2:computeRoutes';

export function isGooglePlaceId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,255}$/.test(value);
}

const waypoint = ({ placeId, lat, lng }) => placeId
  ? { placeId }
  : { location: { latLng: { latitude: lat, longitude: lng } } };

export function routesRequest(origin, destination, key, signal) {
  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.staticDuration,routes.polyline,routes.routeLabels,fallbackInfo',
    },
    body: JSON.stringify({
      origin: waypoint(origin),
      destination: waypoint(destination),
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
      computeAlternativeRoutes: true,
      polylineEncoding: 'GEO_JSON_LINESTRING',
    }),
    signal,
  };
}
