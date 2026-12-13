let pending;
let loadedKey;

export function loadGoogleMaps(key, onAuthFailure) {
  if (loadedKey && loadedKey !== key) {
    return Promise.reject(new Error('Обновите страницу, чтобы использовать другой ключ Google Maps.'));
  }
  if (pending) return pending;

  loadedKey = key;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = setTimeout(() => fail('Google Maps не ответил вовремя.'), 15_000);
    function fail(message) {
      clearTimeout(timer);
      script.remove();
      reject(new Error(message));
    }
    window.gm_authFailure = () => {
      const message = 'Google отклонил ключ для карты. Проверьте доступ к Maps JavaScript API.';
      onAuthFailure(message);
      fail(message);
    };
    window.initCourseworkMap = () => {
      clearTimeout(timer);
      resolve(window.google.maps);
    };
    script.onerror = () => fail('Не удалось загрузить карту Google.');
    const params = new URLSearchParams({
      key, callback: 'initCourseworkMap', loading: 'async', language: 'ru', region: 'BY', v: 'weekly',
    });
    script.src = 'https://maps.googleapis.com/maps/api/js?' + params;
    script.async = true;
    document.head.append(script);
  });

  return pending;
}
