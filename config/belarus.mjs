import country from './belarus.geo.json' with { type: 'json' };

export const belarusOutline = country.geometry.coordinates[0];
const latitudes = belarusOutline.map(([, lat]) => lat);
const longitudes = belarusOutline.map(([lng]) => lng);
export const belarusBounds = {
  south: Math.min(...latitudes),
  west: Math.min(...longitudes),
  north: Math.max(...latitudes),
  east: Math.max(...longitudes),
};

export function isBelarusPoint(point) {
  const { lat, lng } = point ?? {};
  if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
      lat < belarusBounds.south || lat > belarusBounds.north ||
      lng < belarusBounds.west || lng > belarusBounds.east) return false;

  let inside = false;
  for (let i = 1; i < belarusOutline.length; i++) {
    const [x1, y1] = belarusOutline[i - 1];
    const [x2, y2] = belarusOutline[i];
    if ((y1 > lat) !== (y2 > lat) && lng < x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1)) {
      inside = !inside;
    }
  }
  return inside;
}
