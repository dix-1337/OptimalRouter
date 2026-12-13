const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { User, UserBan, PendingRegistration } = require('../models');
const { banMessage } = require('../middleware/accountAccess');
const { startRegistration } = require('../services/emailVerification');

function createToken(user) {
    if (!process.env.JWT_SECRET) {
        const error = new Error('JWT_SECRET не задан в файле .env');
        error.status = 500;
        throw error;
    }

    return jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role,
        },
        process.env.JWT_SECRET,
        {
            expiresIn: process.env.JWT_EXPIRES_IN || '1h',
        }
    );
}

function getPublicUser(user) {
    return {
        id: user.id,
        email: user.email,
        role: user.role,
    };
}

async function register(req, res, next) {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;

    if (!email || email.length > 254 || typeof password !== 'string' ||
        password.length < 8 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({ error: 'Проверьте почту и пароль. В пароле должно быть от 8 символов и до 72 байт.' });
    }

    try {
        await User.build({ email }).validate({ fields: ['email'] });
        if (await User.findOne({ where: { email }, attributes: ['id'] })) {
            return res.status(409).json({ error: 'Пользователь с таким email уже существует.' });
        }

        await startRegistration(email, await bcrypt.hash(password, 10));
        res.status(202).json({ message: 'Письмо отправлено. Подтвердите почту по ссылке из письма и войдите.' });
    } catch (error) {
        if (error.name === 'SequelizeValidationError') {
            return res.status(400).json({ error: 'Некорректный формат email.' });
        }
        next(error);
    }
}

async function login(req, res, next, sendSession = null) {
    try {
        const email =
            typeof req.body?.email === 'string'
                ? req.body.email.trim().toLowerCase()
                : '';

        const password =
            typeof req.body?.password === 'string'
                ? req.body.password
                : '';

        if (!email || !password) {
            return res.status(400).json({
                error: 'Поля email и password обязательны',
            });
        }

        const user = await User.findOne({
            where: { email },
        });

        if (!user) {
            const pending = await PendingRegistration.findByPk(email);
            if (pending && await bcrypt.compare(password, pending.passwordHash)) {
                const error = pending.expiresAt > new Date()
                    ? 'Сначала подтвердите почту по ссылке из письма.'
                    : 'Ссылка устарела. Повторите регистрацию, чтобы получить новое письмо.';
                return res.status(403).json({ error });
            }
            return res.status(401).json({
                error: 'Неверный email или пароль',
            });
        }

        const passwordMatches = await bcrypt.compare(
            password,
            user.passwordHash
        );

        if (!passwordMatches) {
            return res.status(401).json({
                error: 'Неверный email или пароль',
            });
        }

        if (await UserBan.findByPk(user.id)) {
            return res.status(403).json({ error: banMessage, code: 'ACCOUNT_BANNED' });
        }

        const token = createToken(user);
        if (sendSession) return sendSession(token, getPublicUser(user));

        res.json({
            message: 'Вход выполнен успешно',
            token,
            user: getPublicUser(user),
        });
    } catch (error) {
        next(error);
    }
}

async function getProfile(req, res, next) {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ['id', 'email', 'role', 'createdAt', 'updatedAt'],
    });

    if (!user) {
      return res.status(404).json({
        error: 'Пользователь не найден',
      });
    }

    res.json({
      user,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
    register,
    login,
    getProfile,
};