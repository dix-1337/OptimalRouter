# Маршрут.бай

Курсовой проект по построению автомобильных маршрутов по Беларуси с учётом пробок.

## Запуск планировщика

Требуется Node.js 24 LTS или совместимая версия.

```powershell
npm ci --prefix client
npm run dev --prefix client -- --host 127.0.0.1 --port 5175
```

Откройте [планировщик](http://127.0.0.1:5175/), нажмите «Подключить Google» и введите [Google Maps Demo Key](https://developers.google.com/maps/demo-key). Клиент использует ключ в текущей вкладке для карты и расчёта. Выберите готовую поездку или укажите обе точки через поиск либо на карте. Нажмите «Найти маршруты» и при необходимости включите слой пробок.

## Запуск с сервером

Для обычной конфигурации используйте два ключа. В `.env` укажите `GOOGLE_ROUTES_KEY` для серверных запросов. В `client/.env.local` укажите браузерный `VITE_GOOGLE_MAPS_KEY` для карты и поиска. В режиме разработки Vite передаёт `/api` серверу на порту 3000. Другой адрес можно указать через `COURSEWORK_BACKEND_URL` в `client/.env.local`.

Для Docker Compose скопируйте `.env.example` в `.env`, заполните параметры БД и JWT и при необходимости укажите оба ключа в `.env`. Запустите Docker Desktop и выполните `docker compose up --build` в корне проекта. Сайт откроется на [порту 8080](http://localhost:8080/).

Граница Беларуси для проверки точек взята из [Natural Earth](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/), слой Admin 0 Countries 1:10m, версия 5.1.2.
