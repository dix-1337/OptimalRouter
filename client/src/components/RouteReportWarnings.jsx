import { ChevronRight, TriangleAlert } from 'lucide-react';
import { categories } from '../../../config/roadReports.json';
import { routeReportRadiusMeters } from '../routeNearby.js';

export default function RouteReportWarnings({ reports, pending, error, selectedId, onSelect }) {
  return (
    <section className="route-report-warnings" aria-labelledby="route-reports-title" aria-live="polite">
      <div className="section-head">
        <h2 id="route-reports-title"><TriangleAlert size={17} /> События рядом с маршрутом</h2>
      </div>
      {pending ? <p>Проверяем дорожные сообщения…</p>
        : error ? <p>Не удалось проверить события рядом с маршрутом.</p>
          : !reports.length ? <p>Рядом с маршрутом нет активных отметок.</p>
            : (
              <>
                <p>Сообщения пользователей в пределах {routeReportRadiusMeters} м от линии маршрута.</p>
                <ul>
                  {reports.map((report) => (
                    <li key={report.id}>
                      <button type="button" className="route-report-item" aria-pressed={selectedId === report.id}
                        onClick={() => onSelect(report)}>
                        <span className={'route-report-icon ' + report.category}><TriangleAlert size={15} /></span>
                        <span><strong>{categories[report.category]}</strong>{report.note && <small>{report.note}</small>}</span>
                        <ChevronRight className="route-report-chevron" size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
    </section>
  );
}
