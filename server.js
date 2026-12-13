require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const requestLogger = require('./middleware/requestLogger');
const app = express();
const server = http.createServer(app);
const io = require('./realtime/trafficSocket')(server);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
const { sequelize } = require('./models');
const connectMongo = require('./database/mongo');

const routeRoutes = require('./routes/routeRoutes');
const trafficRoutes = require('./routes/trafficRoutes');
const plannerRoutes = require('./routes/plannerRoutes');
const accountRoutes = require('./routes/accountRoutes');
const adminRoutes = require('./routes/adminRoutes');
const roadReportRoutes = require('./routes/roadReportRoutes');
const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const pageRoutes = require('./routes/pageRoutes');

app.use(requestLogger);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});
app.use('/auth', authRoutes);
app.use('/profile', profileRoutes);
app.use('/routes', routeRoutes);
app.use('/traffic', trafficRoutes);
app.use('/api/planner', plannerRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/road-reports', roadReportRoutes(io.of('/road-reports')));
app.use('/', pageRoutes);

function isApiRequest(req) {
  return ['/auth', '/profile', '/routes', '/traffic', '/api'].some((prefix) =>
    req.path === prefix || req.path.startsWith(`${prefix}/`)
  );
}

app.use((req, res) => {
  if (isApiRequest(req)) {
    return res.status(404).json({ error: 'Not found' });
  }

  res.status(404).render('404', {
    title: 'Страница не найдена',
    user: req.user || { name: 'Гость', role: 'guest' },
    authQuery: req.query.auth === '1' ? '?auth=1' : '',
  });
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Некорректный JSON в теле запроса',
    });
  }

  console.error(err);

  const status = err.status || 500;

  if (isApiRequest(req)) {
    return res.status(status).json({
      error: err.message || 'Internal Server Error',
    });
  }

  res.status(status).render('500', {
    title: 'Ошибка сервера',
    user: req.user || { name: 'Гость', role: 'guest' },
    authQuery: req.query.auth === '1' ? '?auth=1' : '',
  });
});

const PORT = Number(process.env.PORT) || 3000;
async function startServer() {
  try {
    await connectMongo();
    await sequelize.authenticate();
    console.log('PostgreSQL connected');

    if (process.env.DB_SYNC === 'true') {
      await sequelize.sync();
      console.log('PostgreSQL models synchronized');
    }

    server.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
      console.log(`React client: ${process.env.CLIENT_URL || 'http://localhost:5173'}`);
    });
  } catch (error) {
    console.error('Database connection failed:', error.message);
    io.close();
    process.exit(1);
  }
}

startServer();
