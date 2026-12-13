const { rateLimit } = require('express-rate-limit');

module.exports = rateLimit({
  limit: 12, windowMs: 60_000, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Слишком много попыток. Попробуйте через минуту.' },
});