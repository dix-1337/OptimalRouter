import { useEffect, useRef } from 'react';
import { belarusOutline, belarusBounds } from '../../../config/belarus.mjs';
import { cityPoints } from '../planner.js';

const labels = [
  ['Минск', cityPoints.minsk], ['Брест', cityPoints.brest], ['Гродно', cityPoints.grodno],
  ['Гомель', cityPoints.gomel], ['Витебск', cityPoints.vitebsk], ['Могилёв', cityPoints.mogilev],
];

export default function CountryPreview() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas.getContext('2d');
    if (!context) return undefined;

    function draw() {
      const { width, height } = canvas.getBoundingClientRect();
      const pixelRatio = window.devicePixelRatio || 1;
      canvas.width = width * pixelRatio;
      canvas.height = height * pixelRatio;
      context.scale(pixelRatio, pixelRatio);
      const { west, east, north, south } = belarusBounds;
      const longitudeFactor = Math.cos(53.7 * Math.PI / 180);
      const scale = Math.min(width * .86 / ((east - west) * longitudeFactor), height * .69 / (north - south));
      const x = (lng) => width / 2 + (lng - (west + east) / 2) * scale * longitudeFactor;
      const y = (lat) => height * .47 - (lat - (north + south) / 2) * scale;
      context.beginPath();
      belarusOutline.forEach(([lng, lat], index) => {
        if (index === 0) context.moveTo(x(lng), y(lat));
        else context.lineTo(x(lng), y(lat));
      });
      context.closePath();
      context.fillStyle = '#dcebe3';
      context.strokeStyle = '#92b4a4';
      context.lineWidth = 1.25;
      context.fill();
      context.stroke();

      for (const [label, { lat, lng }] of labels) {
        context.beginPath();
        context.arc(x(lng), y(lat), label === 'Минск' ? 4.5 : 3, 0, Math.PI * 2);
        context.fillStyle = '#294f55';
        context.fill();
        context.font = label === 'Минск' ? '700 14px system-ui' : '600 11px system-ui';
        context.fillText(label, x(lng) + 8, y(lat) + 4);
      }
    }

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, []);
  return <canvas ref={ref} className="country-preview" aria-hidden="true" />;
}
