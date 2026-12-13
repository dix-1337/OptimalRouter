const { createHash, randomBytes } = require('node:crypto');
const nodemailer = require('nodemailer');
const { Op } = require('sequelize');
const { PendingRegistration, User, sequelize } = require('../models');

const validityMinutes = 30;
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST || '127.0.0.1',
  port: Number(process.env.SMTP_PORT || 1025),
  connectionTimeout: 5000,
  greetingTimeout: 5000,
  socketTimeout: 5000,
  disableFileAccess: true,
  disableUrlAccess: true,
});

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function startRegistration(email, passwordHash) {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + validityMinutes * 60_000);
  const link = new URL('/confirm-email', process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://127.0.0.1:8080');
  link.hash = token;
  const href = link.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

  await PendingRegistration.destroy({ where: { expiresAt: { [Op.lte]: now } } });
  await sequelize.transaction(async (transaction) => {
    await PendingRegistration.upsert({ email, passwordHash, tokenHash: hashToken(token), expiresAt }, { transaction });
    try {
      await transport.sendMail({
        from: { name: 'Маршрут.бай', address: process.env.MAIL_FROM || 'no-reply@marshrut.test' },
        to: { address: email },
        subject: 'Подтверждение почты — Маршрут.бай',
        text: 'Откройте ссылку и подтвердите почту. Ссылка действует 30 минут.\n\n' + link.href +
          '\n\nЕсли вы не регистрировались на Маршрут.бай, проигнорируйте это письмо.',
        html: '<p>Подтвердите адрес почты для регистрации на Маршрут.бай. Ссылка действует 30 минут.</p>' +
          '<p><a href="' + href + '">Подтвердить почту</a></p>' +
          '<p>Если вы не регистрировались на Маршрут.бай, проигнорируйте это письмо.</p>',
      });
    } catch (failure) {
      console.error('Verification email delivery failed:', failure.code || 'SMTP');
      const error = new Error('Не удалось отправить письмо. Повторите регистрацию чуть позже.');
      error.status = 503;
      throw error;
    }
  });
}

async function confirmRegistration(token) {
  if (typeof token !== 'string' || !/^[\w-]{43}$/u.test(token)) return false;

  return sequelize.transaction(async (transaction) => {
    const pending = await PendingRegistration.findOne({
      where: { tokenHash: hashToken(token) },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!pending || pending.expiresAt <= new Date()) return false;
    await User.findOrCreate({
      where: { email: pending.email },
      defaults: { passwordHash: pending.passwordHash, role: 'user' },
      transaction,
    });
    await pending.destroy({ transaction });
    return true;
  });
}

module.exports = { startRegistration, confirmRegistration };