export const routeReportRadiusMeters = 60;

const radiansPerDegree = Math.PI / 180;
const metersPerDegree = 6_371_000 * radiansPerDegree;

export function routeReportBounds(path) {
  if (!path?.length) return '';
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  for (const { lat, lng } of path) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lng);
    east = Math.max(east, lng);
  }
  const padLat = routeReportRadiusMeters / metersPerDegree;
  const maxLatitude = Math.max(Math.abs(south), Math.abs(north)) + padLat;
  const padLng = padLat / Math.cos(maxLatitude * radiansPerDegree);
  return [south - padLat, west - padLng, north + padLat, east + padLng].join(',');
}

function isNearPath(path, point) {
  const scaleLng = metersPerDegree * Math.cos(point.lat * radiansPerDegree);
  const local = (vertex) => ({
    x: (vertex.lng - point.lng) * scaleLng,
    y: (vertex.lat - point.lat) * metersPerDegree,
  });
  const radiusSquared = routeReportRadiusMeters ** 2;
  let start = local(path[0]);

  for (let index = 1; index < path.length; index += 1) {
    const end = local(path[index]);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared ? -(start.x * dx + start.y * dy) / lengthSquared : 0;
    const position = Math.min(1, Math.max(0, projection));
    const distanceSquared = (start.x + position * dx) ** 2 + (start.y + position * dy) ** 2;
    if (distanceSquared <= radiusSquared) return true;
    start = end;
  }

  return false;
}

export function reportsNearRoute(path, reports) {
  if (!path || path.length < 2) return [];
  return reports.filter((report) => isNearPath(path, report.point));
}
