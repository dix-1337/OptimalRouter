const jwt = require('jsonwebtoken');
const { User } = require('../models');

const banMessage = 'Аккаунт заблокирован.';

function verifyAccountToken(token) {
  if (!token || !process.env.JWT_SECRET) return null;
  try {
    const session = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    return Number.isSafeInteger(session.id) && session.id > 0 ? session : null;
  } catch {
    return null;
  }
}

function accountFromToken(session) {
  return session
    ? User.findByPk(session.id, {
        attributes: ['id', 'email', 'role'],
        include: [{ association: 'ban', attributes: ['reason', 'createdAt'] }],
      })
    : null;
}

function publicAccount(user) {
  return { id: user.id, email: user.email, role: user.role };
}

module.exports = { banMessage, verifyAccountToken, accountFromToken, publicAccount };
