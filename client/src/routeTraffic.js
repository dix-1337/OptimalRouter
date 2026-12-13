export const trafficStyles = {
  NORMAL: { color: '#138459', label: 'Свободно' },
  SLOW: { color: '#c76a0d', label: 'Замедление' },
  TRAFFIC_JAM: { color: '#c72f3c', label: 'Пробка' },
  UNKNOWN: { color: '#687783', label: 'Нет данных' },
};

export function trafficSegments(path, intervals) {
  if (!Array.isArray(intervals)) return [];

  return intervals.flatMap((interval) => {
    const start = interval?.startPolylinePointIndex ?? 0;
    const end = interval?.endPolylinePointIndex;
    const speed = interval?.speed;
    if (typeof speed !== 'string' || !Object.hasOwn(trafficStyles, speed) || speed === 'UNKNOWN' ||
        !Number.isInteger(start) || !Number.isInteger(end) ||
        start < 0 || end <= start || end >= path.length) return [];

    // Draw edges starting at start through end - 1, including their shared end point.
    return [{ path: path.slice(start, end + 1), color: trafficStyles[speed].color }];
  });
}
