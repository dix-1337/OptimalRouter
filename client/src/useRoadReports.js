import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from './courseworkApi.js';

export function useRoadReports(enabled, userId) {
  const [reports, setReports] = useState([]);
  const [error, setError] = useState('');
  const refresh = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let controller;
    let active = true;

    async function refreshReports() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const data = await api('/road-reports', { signal: request.signal });
        if (active && !request.signal.aborted) {
          setReports(data.reports);
          setError('');
        }
      } catch {
        if (active && !request.signal.aborted) setError('Дорожные сообщения сейчас недоступны.');
      }
    }

    refresh.current = refreshReports;
    void refreshReports();
    const socket = io('/road-reports', { transports: ['websocket', 'polling'] });
    socket.on('connect', refreshReports);
    socket.on('reports:changed', refreshReports);
    const timer = setInterval(refreshReports, 60_000);

    return () => {
      active = false;
      refresh.current = null;
      clearInterval(timer);
      controller?.abort();
      socket.disconnect();
    };
  }, [enabled, userId]);

  function removeReportLocally(id) {
    setReports((items) => items.filter((report) => report.id !== id));
  }

  async function postReport(data) {
    await api('/road-reports', { method: 'POST', body: data });
    await refresh.current?.();
  }

  async function removeReport(id) {
    await api('/road-reports/' + id, { method: 'DELETE' });
    removeReportLocally(id);
  }

  return { reports, error, postReport, removeReport };
}
