const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { test, expect } = require('@playwright/test');
const { origin, destination, near, mockGoogle, setupMap, pick } = require('./google-fixture.cjs');

const mailpit = process.env.COURSEWORK_E2E_MAIL_URL || 'http://127.0.0.1:18025';

function credentials() {
  return { email: 'e2e-' + randomUUID() + '@example.test', password: 'Local-fixture-2743!' };
}

async function confirmationLink(request, email) {
  const endpoint = mailpit + '/api/v1/search?query=' + encodeURIComponent('to:' + email);
  let id;
  await expect.poll(async () => {
    const response = await request.get(endpoint);
    const data = await response.json();
    id = data.messages?.[0]?.ID;
    return Boolean(id);
  }).toBe(true);
  const message = await (await request.get(mailpit + '/api/v1/message/' + id)).json();
  const url = message.Text.match(/https?:\/\/[^\s]+\/confirm-email#[\w-]{43}/u)?.[0];
  expect(Boolean(url)).toBe(true);
  return new URL(url);
}

async function addVerifiedAccount(request, account) {
  expect((await request.post('/api/account/register', { data: account })).status()).toBe(202);
  const link = await confirmationLink(request, account.email);
  expect((await request.post('/api/account/confirm-email', { data: { token: link.hash.slice(1) } })).status()).toBe(204);
}

test('регистрация, сохранённый маршрут, редактирование отметки и модерация', async ({ page, browser, baseURL }) => {
  const driver = credentials();
  const admin = credentials();
  const adminContext = await browser.newContext({ baseURL });
  const reader = await adminContext.newPage();
  const googleCalls = await mockGoogle(page);
  await mockGoogle(reader);

  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
    await page.getByLabel('Почта', { exact: true }).fill(driver.email);
    const password = page.getByLabel('Пароль', { exact: true });
    await password.fill(driver.password);
    await page.getByRole('button', { name: 'Показать пароль' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Скрыть пароль' }).click();
    await expect(password).toHaveAttribute('type', 'password');
    await expect(password).toHaveValue(driver.password);
    await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Письмо отправлено' })).toBeVisible();
    expect((await page.request.post('/api/account/login', { data: driver })).status()).toBe(403);
    expect((await page.request.get('/api/admin/users')).status()).toBe(401);

    const verification = await confirmationLink(page.request, driver.email);
    await page.goto(verification.href);
    await page.getByRole('button', { name: 'Подтвердить почту', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Почта подтверждена');
    const reused = await page.request.post('/api/account/confirm-email', { data: { token: verification.hash.slice(1) } });
    expect(reused.status()).toBe(400);
    await page.getByRole('link', { name: 'На главную' }).click();
    expect((await page.request.post('/api/account/login', { data: driver })).status()).toBe(200);
    expect((await page.request.get('/api/admin/users')).status()).toBe(403);
    await page.reload();

    await setupMap(page);
    await pick(page, 'Откуда', origin);
    await pick(page, 'Куда', destination);
    const saved = page.getByRole('region', { name: 'Мои маршруты' });
    await saved.getByRole('button', { name: 'Добавить маршрут' }).click();
    const add = page.getByRole('dialog', { name: 'Добавить маршрут' });
    await add.getByLabel('Название').fill('Рабочий маршрут');
    await add.getByRole('button', { name: 'Добавить', exact: true }).click();
    await expect(saved.getByRole('button', { name: 'Рабочий маршрут', exact: true })).toBeVisible();
    expect(googleCalls).toHaveLength(0);

    const { trips } = await (await page.request.get('/api/account/trips')).json();
    await addVerifiedAccount(reader.request, admin);
    const project = process.env.COURSEWORK_E2E_PROJECT || 'coursework-test';
    execFileSync('docker', ['compose', '-p', project, 'exec', '-T', 'backend', 'node', 'scripts/grant-admin.js', admin.email]);
    expect((await reader.request.post('/api/account/login', { data: admin })).status()).toBe(200);
    expect((await reader.request.delete('/api/account/trips/' + trips[0].id)).status()).toBe(404);
    const favorite = { name: 'Личное место', point: origin };
    const created = await page.request.post('/api/account/places', { data: favorite });
    expect(created.status()).toBe(201);
    const { place } = await created.json();
    const placeUrl = '/api/account/places/' + place.id;
    expect(await (await reader.request.get('/api/account/places')).json()).toEqual({ places: [] });
    expect((await reader.request.put(placeUrl, { data: favorite })).status()).toBe(404);
    expect((await reader.request.delete(placeUrl)).status()).toBe(404);
    expect((await page.request.delete(placeUrl)).status()).toBe(204);

    await page.reload();
    await expect(saved.getByRole('button', { name: 'Рабочий маршрут', exact: true })).toBeVisible();
    await page.waitForFunction(() => window.mapFixture?.click);
    await saved.getByRole('button', { name: 'Переименовать Рабочий маршрут' }).click();
    await saved.getByLabel('Название маршрута').fill('Домой');
    await saved.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await saved.getByRole('button', { name: 'Домой', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Варианты маршрута' })).toContainText('13 мин');

    await reader.goto('/');
    await setupMap(reader);
    const connection = reader.waitForEvent('websocket', { predicate: (socket) => socket.url().includes('/socket.io/') });
    await reader.getByRole('button', { name: 'Все события' }).click();
    const socket = await connection;
    const frame = socket.waitForEvent('framereceived', { predicate: ({ payload }) => payload.toString().includes('reports:changed') });

    await page.getByRole('button', { name: 'Сообщить', exact: true }).click();
    await page.evaluate((coordinates) => window.mapFixture.click({ latLng: { toJSON: () => coordinates } }), near);
    await page.getByLabel('Тип события', { exact: true }).selectOption('closure');
    await page.getByLabel('Короткое описание', { exact: true }).fill('Тестовое перекрытие');
    await page.getByRole('button', { name: 'Опубликовать', exact: true }).click();
    await frame;
    const pin = reader.getByRole('button', { name: 'Перекрытие', exact: true });
    await expect(pin).toBeVisible();
    await expect(page.getByRole('region', { name: 'События рядом с маршрутом' })).toContainText('Тестовое перекрытие');

    const { reports } = await (await page.request.get('/api/road-reports')).json();
    const original = reports.find((report) => report.note === 'Тестовое перекрытие' && report.editable);
    const reportUrl = '/api/road-reports/' + original.id;
    expect((await reader.request.patch(reportUrl, { data: { note: 'Чужая правка' } })).status()).toBe(404);
    expect((await page.request.patch(reportUrl, { data: { category: 'invalid' } })).status()).toBe(400);

    await page.getByRole('region', { name: 'События рядом с маршрутом' }).getByText('Тестовое перекрытие').click();
    await page.getByRole('button', { name: 'Изменить отметку' }).click();
    const editor = page.getByRole('dialog', { name: 'Редактировать дорожное событие' });
    await expect(editor.getByLabel('Короткое описание')).toHaveValue('Тестовое перекрытие');
    await editor.getByLabel('Тип события').selectOption('works');
    await editor.getByLabel('Короткое описание').fill('Новая информация о ремонте');
    await editor.getByRole('button', { name: 'Сохранить изменения' }).click();
    await expect(editor).toHaveCount(0);
    await expect(reader.getByRole('button', { name: 'Дорожные работы', exact: true })).toBeVisible();
    const { reports: updated } = await (await page.request.get('/api/road-reports')).json();
    expect(updated.find((report) => report.id === original.id)).toMatchObject({
      category: 'works', note: 'Новая информация о ремонте', point: original.point, expiresAt: original.expiresAt,
    });

    await reader.getByRole('button', { name: 'Панель администратора' }).click();
    const panel = reader.getByRole('dialog', { name: 'Панель администратора' });
    await panel.getByRole('button', { name: 'Дорожные события', exact: true }).click();
    const event = panel.getByRole('row').filter({ hasText: 'Новая информация о ремонте' });
    await event.getByRole('button', { name: 'Снять отметку' }).click();
    await expect(event).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'События рядом с маршрутом' })).not.toContainText('Новая информация о ремонте');

    await panel.getByRole('button', { name: 'Пользователи', exact: true }).click();
    const row = panel.getByRole('row').filter({ hasText: driver.email });
    await row.getByRole('button', { name: 'Заблокировать', exact: true }).click();
    await panel.getByLabel(/Причина блокировки/).fill('Проверка модерации');
    await panel.getByRole('button', { name: 'Подтвердить', exact: true }).click();
    await expect(row.getByText('Заблокирован', { exact: true })).toBeVisible();
    const blocked = await page.request.get('/api/account/trips');
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).code).toBe('ACCOUNT_BANNED');
    await row.getByRole('button', { name: 'Разблокировать', exact: true }).click();
    await expect(row.getByText('Активен', { exact: true })).toBeVisible();
    expect((await page.request.post('/api/account/login', { data: driver })).status()).toBe(200);
    expect((await page.request.delete('/api/account/trips/' + trips[0].id)).status()).toBe(204);

    await panel.getByRole('button', { name: 'История блокировок' }).click();
    const history = panel.getByRole('row').filter({ hasText: driver.email });
    await expect(history).toHaveCount(2);
    await panel.getByRole('button', { name: 'Журнал запросов' }).click();
    await panel.getByLabel('Поиск по пути').fill('/api/account/trips');
    await panel.getByLabel('Статус', { exact: true }).fill('403');
    await panel.getByRole('button', { name: 'Найти', exact: true }).click();
    await expect(panel.getByRole('row').filter({ hasText: '/api/account/trips' }).getByText('403', { exact: true }).first()).toBeVisible();
  } finally {
    await adminContext.close();
  }
});

test('избранное место сохраняется, редактируется, подставляется в маршрут и удаляется', async ({ page }) => {
  const driver = credentials();
  expect((await page.request.get('/api/account/places')).status()).toBe(401);
  await addVerifiedAccount(page.request, driver);
  expect((await page.request.post('/api/account/login', { data: driver })).status()).toBe(200);
  const googleCalls = await mockGoogle(page);
  await page.goto('/');
  await setupMap(page);
  const favorite = page.getByRole('region', { name: 'Избранные места' });
  await favorite.getByRole('button', { name: 'Добавить место' }).click();
  await favorite.getByLabel('Название места').fill('Дом');
  await favorite.getByRole('button', { name: 'Указать место на карте' }).click();
  await page.evaluate((point) => window.mapFixture.click({ latLng: { toJSON: () => point } }), origin);
  await expect(favorite.getByLabel('Широта')).toHaveValue(String(origin.lat));
  await favorite.getByRole('button', { name: 'Сохранить место' }).click();
  await expect(favorite.getByText('Дом', { exact: true })).toBeVisible();

  await page.reload();
  await expect(favorite.getByText('Дом', { exact: true })).toBeVisible();
  const { places: [place] } = await (await page.request.get('/api/account/places')).json();
  const url = '/api/account/places/' + place.id;
  expect((await page.request.put(url, { data: { name: 'Дом', point: { lat: 0, lng: 0 } } })).status()).toBe(400);

  await favorite.getByRole('button', { name: 'Изменить место Дом' }).click();
  await favorite.getByLabel('Название места').fill('Дом после переезда');
  await favorite.getByLabel('Долгота').fill(String(near.lng));
  await favorite.getByRole('button', { name: 'Сохранить место' }).click();
  await expect(favorite.getByText('Дом после переезда', { exact: true })).toBeVisible();
  await page.waitForFunction(() => window.mapFixture?.click);
  await page.getByLabel('Из избранного: Откуда', { exact: true }).selectOption(String(place.id));
  await pick(page, 'Куда', destination);
  await page.getByRole('button', { name: 'Найти маршруты', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Варианты маршрута' })).toBeVisible();
  expect(googleCalls[0].origin.location.latLng).toMatchObject({ latitude: origin.lat, longitude: near.lng });

  await favorite.getByRole('button', { name: 'Удалить место Дом после переезда' }).click();
  await expect(favorite.getByText('Дом после переезда', { exact: true })).toHaveCount(0);
  expect(await (await page.request.get('/api/account/places')).json()).toEqual({ places: [] });
  await expect(page.getByRole('button', { name: 'Очистить: Откуда' })).toBeVisible();
});

for (const allowTraffic of [true, false]) {
  test(allowTraffic ? 'выбор быстрого маршрута и раскраска трафика' : 'расчёт при недоступности раскраски трафика', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const calls = await mockGoogle(page, { allowTraffic });
    await page.goto('/');
    await setupMap(page);
    await page.reload();
    await page.waitForFunction(() => window.mapFixture?.click);
    await pick(page, 'Откуда', origin);
    await pick(page, 'Куда', destination);
    await page.getByLabel('Пробки на маршруте', { exact: true }).check();
    await page.getByRole('button', { name: 'Найти маршруты', exact: true }).click();
    const results = page.getByRole('region', { name: 'Варианты маршрута' });
    await expect(results.getByRole('button').first()).toContainText('13 мин');
    await expect(results.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
    expect(calls[0]).toMatchObject({ travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
      extraComputations: ['TRAFFIC_ON_POLYLINE'] });
    if (allowTraffic) {
      await expect(page.getByRole('list', { name: 'Загруженность участков маршрута' })).toBeVisible();
      const colors = await page.evaluate(() => window.mapFixture.lines
        .filter((line) => line.options.zIndex === 11).map((line) => line.options.strokeColor));
      expect(colors).toEqual(['#138459', '#c76a0d']);
    } else {
      await expect(page.getByText('Google рассчитал маршрут без данных для раскраски участков.')).toBeVisible();
      expect(calls).toHaveLength(2);
      expect(calls[1].extraComputations).toBeUndefined();
    }

    const outside = await page.request.post('/api/planner/routes', { data: { origin: { lat: 0, lng: 0 }, destination } });
    expect(outside.status()).toBe(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}
