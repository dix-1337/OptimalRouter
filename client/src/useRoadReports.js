import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from './courseworkApi.js';

const emptyReports = [];
const unavailable = 'Дорожные сообщения сейчас недоступны.';

export function useRoadReports(showAll, bounds, userId) {
  const [all, setAll] = useState({ reports: emptyReports, error: '' });
  const [aroundRoute, setAroundRoute] = useState(null);
  const refresh = useRef(null);
  const enabled = showAll || Boolean(bounds);

  useEffect(() => {
    if (!enabled) return undefined;
    const reload = () => refresh.current?.();
    const socket = io('/road-reports', { transports: ['websocket', 'polling'] });
    socket.on('connect', reload);
    socket.on('reports:changed', reload);
    const timer = setInterval(reload, 60_000);

    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    let controller;

    async function refreshReports() {
      controller?.abort();
      const request = new AbortController();
      controller = request;

      async function load(url, update, options) {
        try {
          const data = await api(url, { ...options, signal: request.signal });
          if (!request.signal.aborted) update({ reports: data.reports, error: '' });
        } catch {
          if (!request.signal.aborted) update({ reports: emptyReports, error: unavailable });
        }
      }

      const pending = [];
      if (showAll) pending.push(load('/road-reports', setAll));
      if (bounds) {
        pending.push(load('/road-reports/nearby', (result) => {
          setAroundRoute({ ...result, bounds, userId });
        }, { method: 'POST', body: { bounds } }));
      }
      await Promise.all(pending);
    }

    refresh.current = refreshReports;
    void refreshReports();
    return () => {
      refresh.current = null;
      controller?.abort();
    };
  }, [enabled, showAll, bounds, userId]);

  function removeReportLocally(id, snapshot) {
    return snapshot && { ...snapshot, reports: snapshot.reports.filter((report) => report.id !== id) };
  }

  async function postReport(data) {
    await api('/road-reports', { method: 'POST', body: data });
    await refresh.current?.();
  }

  async function editReport(id, data) {
    const { report } = await api('/road-reports/' + id, { method: 'PATCH', body: data });
    const replace = (snapshot) => snapshot && {
      ...snapshot,
      reports: snapshot.reports.map((current) => current.id === id ? report : current),
    };
    setAll(replace);
    setAroundRoute(replace);
    await refresh.current?.();
  }

  async function removeReport(id) {
    await api('/road-reports/' + id, { method: 'DELETE' });
    setAll((snapshot) => removeReportLocally(id, snapshot));
    setAroundRoute((snapshot) => removeReportLocally(id, snapshot));
    await refresh.current?.();
  }

  const routeSnapshot = aroundRoute?.bounds === bounds && aroundRoute?.userId === userId ? aroundRoute : null;
  return {
    reports: showAll ? all.reports : emptyReports,
    error: showAll ? all.error : '',
    routeReports: routeSnapshot?.reports ?? emptyReports,
    routeError: routeSnapshot?.error ?? '',
    routePending: Boolean(bounds && !routeSnapshot),
    postReport,
    editReport,
    removeReport,
  };
}
