const { Server } = require('socket.io');
const config = require('../config/realtime.json');
const RoadMessage = require('../models/mongo/roadMessage');

const roomIds = new Set(config.rooms.map((room) => room.id));
const roomKey = (roomId) => `traffic:${roomId}`;

function normalizedText(value, min, max, multiline = false) {
  if (typeof value !== 'string') return null;
  const result = value.trim();
  const controlCharacters = multiline
    ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u
    : /[\u0000-\u001f\u007f]/u;
  return result.length >= min && result.length <= max && !controlCharacters.test(result)
    ? result : null;
}

function publicMessage(document) {
  return {
    id: String(document._id),
    roomId: document.roomId,
    author: document.author,
    roadName: document.roadName,
    text: document.text,
    level: document.level,
    delayMin: document.delayMin,
    createdAt: new Date(document.createdAt).toISOString(),
  };
}

// Message can be substituted in tests without connecting to the user's databases.
function attachTrafficSocket(server, { Message = RoadMessage } = {}) {
  const io = new Server(server, { maxHttpBufferSize: 16 * 1024 });

  function members(roomId) {
    const ids = io.sockets.adapter.rooms.get(roomKey(roomId)) || new Set();
    return [...ids].map((id) => ({ id, name: io.sockets.sockets.get(id)?.data.name }));
  }

  function announce(roomId, name, action) {
    io.to(roomKey(roomId)).emit('room:presence', {
      roomId, name, action, at: new Date().toISOString(),
    });
    io.to(roomKey(roomId)).emit('room:members', { roomId, users: members(roomId) });
  }

  io.use((socket, next) => {
    const name = normalizedText(socket.handshake.auth?.name, config.nameMin, config.nameMax);
    if (!name) return next(new Error(`Имя должно содержать от ${config.nameMin} до ${config.nameMax} символов.`));
    socket.data.name = name;
    socket.data.sentAt = [];
    next();
  });

  io.on('connection', (socket) => {
    socket.on('room:join', async (payload, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const roomId = payload?.roomId;
      if (!roomIds.has(roomId)) return reply({ ok: false, error: 'Выберите существующий канал.' });
      if (socket.data.switching || socket.data.sending) {
        return reply({ ok: false, error: 'Дождитесь завершения предыдущей операции.' });
      }

      socket.data.switching = true;
      const previousRoom = socket.data.roomId;
      try {
        if (previousRoom !== roomId) {
          if (previousRoom) {
            await socket.leave(roomKey(previousRoom));
            announce(previousRoom, socket.data.name, 'leave');
          }
          socket.data.roomId = roomId;
          await socket.join(roomKey(roomId));
        }

        // Join before reading history so live messages during the query are not lost.
        const history = await Message.find({ roomId })
          .sort({ createdAt: -1, _id: -1 }).limit(config.historyLimit).lean();
        if (!socket.connected) return;
        reply({ ok: true, roomId, messages: history.reverse().map(publicMessage), users: members(roomId) });
        if (previousRoom !== roomId) announce(roomId, socket.data.name, 'join');
      } catch (error) {
        console.error('Traffic history failed:', error.message);
        await socket.leave(roomKey(roomId));
        socket.data.roomId = undefined;
        io.to(roomKey(roomId)).emit('room:members', { roomId, users: members(roomId) });
        reply({ ok: false, error: 'Не удалось загрузить историю. Попробуйте подключиться ещё раз.' });
      } finally {
        socket.data.switching = false;
      }
    });

    socket.on('traffic:send', async (payload, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const roomId = socket.data.roomId;
      if (!roomId || socket.data.switching) return reply({ ok: false, error: 'Сначала подключитесь к каналу.' });
      if (socket.data.sending) return reply({ ok: false, error: 'Дождитесь сохранения сообщения.' });

      const now = Date.now();
      socket.data.sentAt = socket.data.sentAt.filter((time) => now - time < config.rateWindowMs);
      if (socket.data.sentAt.length >= config.rateMax) {
        return reply({ ok: false, error: 'Не больше пяти сообщений за десять секунд.' });
      }
      socket.data.sentAt.push(now);

      const roadName = normalizedText(payload?.roadName, config.roadMin, config.roadMax);
      const text = normalizedText(payload?.text, config.textMin, config.textMax, true);
      const fields = ['roadName', 'text', 'level', 'delayMin'];
      if (!payload || Array.isArray(payload) || Object.keys(payload).some((key) => !fields.includes(key)) ||
          !roadName || !text || !['low', 'medium', 'high'].includes(payload.level) ||
          typeof payload.delayMin !== 'number' || !Number.isFinite(payload.delayMin) ||
          payload.delayMin < 0 || payload.delayMin > config.delayMax) {
        return reply({ ok: false, error: 'Проверьте дорогу, текст, уровень пробок и задержку от 0 до 1440 минут.' });
      }

      socket.data.sending = true;
      try {
        const document = await Message.create({
          roomId, author: socket.data.name, roadName, text,
          level: payload.level, delayMin: payload.delayMin,
        });
        const message = publicMessage(document);
        io.to(roomKey(roomId)).emit('traffic:message', message);
        reply({ ok: true, message });
      } catch (error) {
        console.error('Traffic message failed:', error.message);
        reply({ ok: false, error: 'Не удалось сохранить сообщение. Сообщение не отправлено.' });
      } finally {
        socket.data.sending = false;
      }
    });

    socket.on('disconnect', () => {
      if (socket.data.roomId) announce(socket.data.roomId, socket.data.name, 'leave');
    });
  });

  return io;
}

module.exports = attachTrafficSocket;
