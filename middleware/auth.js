const { banMessage, verifyAccountToken, accountFromToken, publicAccount } = require('./accountAccess');

async function authMiddleware(req, res, next) {
  const authorization = req.headers.authorization;
  if (!authorization || !authorization.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Требуется токен авторизации' });
  }

  const token = authorization.slice(7).trim();
  if (!token) return res.status(401).json({ error: 'Токен не передан' });

  const account = await accountFromToken(verifyAccountToken(token));
  if (!account) return res.status(401).json({ error: 'Недействительный или просроченный токен' });
  if (account.ban) return res.status(403).json({ error: banMessage, code: 'ACCOUNT_BANNED' });
  req.user = publicAccount(account);
  next();
}

module.exports = authMiddleware;
