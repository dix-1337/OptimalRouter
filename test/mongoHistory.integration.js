// Explicit opt-in: npm run test:mongo. Only a uniquely named temporary collection is used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const http = require('node:http');
const mongoose = require('mongoose');
const { io: connect } = require('socket.io-client');
const RoadMessage = require('../models/mongo/roadMessage');
const attachTrafficSocket = require('../realtime/trafficSocket');

test('MongoDB: persisted history survives a new socket server instance', { timeout: 30000 }, async () => {
  assert.ok(process.env.MONGO_URI, 'MONGO_URI is required');
  const connection = await mongoose.createConnection(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 }).asPromise();
  const collection = `__lab7_test_${randomUUID().replaceAll('-', '')}`;
  const Message = connection.model('Lab7Message', RoadMessage.schema.clone(), collection);
  const clients = [];
  let io;
  async function start() {
    const server = http.createServer();
    io = attachTrafficSocket(server, { Message });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const client = connect(`http://127.0.0.1:${server.address().port}`, {
      auth: { name: 'Проверка ЛР7' }, transports: ['websocket'], forceNew: true,
    });
    clients.push(client);
    await once(client, 'connect');
    return client;
  }
  try {
    await Message.init();
    const sender = await start();
    await sender.timeout(5000).emitWithAck('room:join', { roomId: 'minsk' });
    const sent = await sender.timeout(5000).emitWithAck('traffic:send', {
      roadName: 'Тестовый участок', text: 'Проверка сохранения истории', level: 'medium', delayMin: 5,
    });
    assert.equal(sent.ok, true);
    assert.equal(await Message.countDocuments(), 1);
    sender.disconnect();
    await new Promise((resolve) => io.close(resolve));
    const reader = await start();
    const history = await reader.timeout(5000).emitWithAck('room:join', { roomId: 'minsk' });
    assert.equal(history.ok, true);
    assert.equal(history.messages[0].id, sent.message.id);
    assert.equal(history.messages[0].delayMin, 5);
  } finally {
    clients.forEach((client) => client.disconnect());
    if (io) await new Promise((resolve) => io.close(resolve));
    await connection.dropCollection(collection);
    await connection.close();
  }
});
