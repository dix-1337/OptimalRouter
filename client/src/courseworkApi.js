export async function api(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch('/api' + path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (data?.code === 'ACCOUNT_BANNED') window.dispatchEvent(new Event('coursework:account-banned'));
    const error = new Error(data?.error || 'Сервис сейчас недоступен. Попробуйте позже.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function savedWaypoint(point) {
  return point.placeId ? { placeId: point.placeId } : { lat: point.lat, lng: point.lng };
}

export function pointLabel({ lat, lng }) {
  return `Точка на карте · ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export async function readPlacePoint(place, fallbackLabel) {
  await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'] });
  const countryCode = place.addressComponents?.find((part) => part.types.includes('country'))?.shortText;
  if (!place.location || countryCode !== 'BY') throw new Error('Выберите место в Беларуси.');
  return {
    ...place.location.toJSON(),
    placeId: place.id,
    countryCode,
    label: place.formattedAddress || place.displayName || fallbackLabel || 'Выбранное место',
  };
}

export async function restoreWaypoint(waypoint, maps) {
  if (!waypoint.placeId) return { ...waypoint, label: pointLabel(waypoint) };
  const { Place } = await maps.importLibrary('places');
  return readPlacePoint(new Place({ id: waypoint.placeId }));
}
