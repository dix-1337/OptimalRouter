const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const attachTrafficSocket = require('../realtime/trafficSocket');
const config = require('../config/realtime.json');

function memoryMessages() {
  const rows = [];
  return {
    rows,
    failSave: false,
    failHistory: false,
    holdHistory: null,
    find({ roomId }) {
      return {
        sort: () => ({ limit: (limit) => ({ lean: async () => {
          if (this.failHistory) throw new Error('test history failure');
          const result = rows.filter((row) => row.roomId === roomId).slice(-limit).reverse();
          if (this.holdHistory) await this.holdHistory;
          return structuredClone(result);
        } }) }),
      };
    },
    async create(data) {
      if (this.failSave) throw new Error('test write failure');
      const row = { ...data, _id: String(rows.length + 1).padStart(24, '0'), createdAt: new Date() };
      rows.push(row);
      return row;
    },
  };
}

async function fixture(t) {
  const Message = memoryMessages();
  const server = http.createServer();
  const io = attachTrafficSocket(server, { Message });
  const clients = [];
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await new Promise((resolve) => io.close(resolve));
  });
  return {
    Message, io,
    async client(name) {
      const client = connect(url, { auth: { name }, transports: ['websocket'], forceNew: true });
      clients.push(client);
      await once(client, 'connect');
      return client;
    },
    rejectedClient(name) {
      const client = connect(url, { auth: { name }, transports: ['websocket'], reconnection: false });
      clients.push(client);
      return client;
    },
  };
}

const join = (socket, roomId = 'minsk') => socket.timeout(2000).emitWithAck('room:join', { roomId });
const send = (socket, overrides = {}) => socket.timeout(2000).emitWithAck('traffic:send', {
  roadName: 'Проспект Независимости', text: 'Ремонт дороги у площади Победы',
  level: 'high', delayMin: 12, ...overrides,
});

function waitForPresence(socket, name, action) {
  return new Promise((resolve) => {
    function listener(event) {
      if (event.name !== name || event.action !== action) return;
      socket.off('room:presence', listener);
      resolve(event);
    }
    socket.on('room:presence', listener);
  });
}

test('real WebSocket clients: room isolation, save before broadcast, presence, switching, history', { timeout: 10000 }, async (t) => {
  const f = await fixture(t);
  const anna = await f.client('Анна');
  assert.equal(anna.io.engine.transport.name, 'websocket');
  assert.equal((await join(anna)).ok, true);
  const boris = await f.client('Борис');
  const presence = once(anna, 'room:presence');
  assert.equal((await join(boris)).users.length, 2);
  assert.equal((await presence)[0].action, 'join');
  const cyril = await f.client('Кирилл');
  await join(cyril, 'center');
  let foreignMessages = 0;
  cyril.on('traffic:message', () => { foreignMessages++; });
  const received = once(boris, 'traffic:message');
  const reply = await send(anna);
  assert.equal(reply.ok, true);
  assert.equal(f.Message.rows.length, 1);
  assert.equal((await received)[0].author, 'Анна');
  assert.equal(foreignMessages, 0);
  assert.equal((await join(cyril, 'minsk')).messages[0].id, reply.message.id);
  const left = waitForPresence(anna, 'Борис', 'leave');
  boris.disconnect();
  assert.equal((await left).action, 'leave');
  assert.equal((await join(anna, 'center')).messages.length, 0);
  const restored = await join(anna, 'minsk');
  assert.equal(restored.messages.length, 1);
  assert.deepEqual(restored.users.map((user) => user.name).sort(), ['Анна', 'Кирилл']);
});

test('reject invalid handshake, rooms, payloads, spoofed author and send before joining', { timeout: 10000 }, async (t) => {
  const f = await fixture(t);
  const bad = f.rejectedClient(' ');
  assert.match((await once(bad, 'connect_error'))[0].message, /Имя/);
  const client = await f.client('Анна');
  assert.equal((await send(client)).ok, false);
  assert.equal((await join(client, '../../other')).ok, false);
  await join(client);
  for (const payload of [
    { delayMin: -1 }, { delayMin: '12' }, { level: 'unknown' }, { text: ' ' },
    { author: 'Администратор' },
  ]) assert.equal((await send(client, payload)).ok, false);
  assert.equal(f.Message.rows.length, 0);
});

test('rate limit, failed save never broadcasts, history failure does not allow sending', { timeout: 10000 }, async (t) => {
  const f = await fixture(t);
  const client = await f.client('Анна');
  await join(client);
  let broadcasts = 0;
  client.on('traffic:message', () => { broadcasts++; });
  f.Message.failSave = true;
  assert.equal((await send(client)).ok, false);
  assert.equal(broadcasts, 0);
  assert.equal(f.Message.rows.length, 0);
  f.Message.failSave = false;
  for (let i = 1; i < config.rateMax; i++) assert.equal((await send(client)).ok, true);
  assert.equal((await send(client)).ok, false);
  assert.equal(f.Message.rows.length, config.rateMax - 1);
  f.Message.failHistory = true;
  assert.equal((await join(client, 'center')).ok, false);
  assert.equal((await send(client)).ok, false);
});

test('history is bounded and live messages are received during history loading', { timeout: 10000 }, async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < config.historyLimit + 5; i++) {
    await f.Message.create({ roomId: 'minsk', author: 'Анна', roadName: 'Улица', text: `Наблюдение ${i}`, level: 'low', delayMin: 0 });
  }
  const author = await f.client('Анна');
  const snapshot = await join(author);
  assert.equal(snapshot.messages.length, config.historyLimit);
  assert.equal(snapshot.messages[0].text, 'Наблюдение 5');
  const reader = await f.client('Борис');
  let release;
  f.Message.holdHistory = new Promise((resolve) => { release = resolve; });
  const joined = join(reader);
  // Receiving membership at the adapter confirms joining without using timing sleeps.
  await new Promise((resolve) => {
    const timer = setInterval(() => {
      if (f.io.sockets.adapter.rooms.get('traffic:minsk')?.size === 2) { clearInterval(timer); resolve(); }
    }, 5);
    t.after(() => clearInterval(timer));
  });
  const live = once(reader, 'traffic:message');
  const reply = await send(author);
  assert.equal((await live)[0].id, reply.message.id);
  release();
  assert.equal((await joined).ok, true);
});
