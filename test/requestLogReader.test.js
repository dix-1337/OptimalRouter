const assert = require('node:assert/strict');
const { mkdtemp, writeFile, unlink, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');
const readRequestLogs = require('../utils/requestLogReader');

test('request log pages retain append order across chunk boundaries and hide query strings', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'coursework-log-'));
  const file = join(directory, 'requests.log');
  t.after(async () => {
    await unlink(file);
    await rmdir(directory);
  });

  const count = 500;
  const path = (index) => '/api/событие/' + index;
  const status = (index) => index % 2 === 0 ? 200 : 403;
  const lines = Array.from({ length: count }, (_, index) =>
    '[2026-12-14T12:00:00.000Z] GET ' + path(index) + '?sensitive=123 ' + status(index) + ' (12 ms)');
  await writeFile(file, lines.join('\n') + '\n');

  const paths = [];
  let before;
  do {
    const page = await readRequestLogs(file, { limit: 17, before, search: '/СОБЫТИЕ/', status: 403 });
    paths.push(...page.records.map((record) => record.path));
    before = page.nextBefore;
  } while (before);
  assert.deepEqual(paths, lines.map((_, index) => index).filter((index) => status(index) === 403).reverse().map(path));
});