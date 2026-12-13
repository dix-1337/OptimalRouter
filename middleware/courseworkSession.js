const { banMessage, verifyAccountToken, accountFromToken, publicAccount } = require('./accountAccess');

const sessionCookie = 'route_session';

function cookieOptions(req) {
  return { httpOnly: true, sameSite: 'lax', secure: req.secure || process.env.COOKIE_SECURE === 'true', path: '/' };
}

function readSession(req) {
  const part = req.headers.cookie?.split(';').map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(sessionCookie + '='));
  return accountFromToken(verifyAccountToken(part?.slice(sessionCookie.length + 1)));
}

async function requireSession(req, res, next) {
  const account = await readSession(req);
  if (!account) return res.status(401).json({ error: 'Войдите в аккаунт.' });
  if (account.ban) {
    res.clearCookie(sessionCookie, cookieOptions(req));
    return res.status(403).json({ error: banMessage, code: 'ACCOUNT_BANNED' });
  }
  req.user = publicAccount(account);
  next();
}

function sameOriginWrites(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin') {
    return res.status(403).json({ error: 'Откройте форму на сайте и повторите запрос.' });
  }
  if (origin && !['http://', 'https://'].some((scheme) => origin === scheme + req.get('host'))) {
    return res.status(403).json({ error: 'Откройте форму на сайте и повторите запрос.' });
  }
  next();
}

module.exports = { sessionCookie, cookieOptions, readSession, requireSession, sameOriginWrites };
