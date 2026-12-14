
const { register, metricsMiddleware } = require('./metrics');
const os = require('os');
const mongoose = require('mongoose');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const { connectDB } = require('./db');
const { requireAuth } = require('./middleware/auth');

const app = express();

let dbConnection;

// Kết nối MongoDB, tránh tạo nhiều kết nối đồng thời
async function ensureDatabase(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      dbConnection ??= connectDB(
        process.env.MONGODB_URI,
        1
      ).catch((err) => {
        dbConnection = undefined;
        throw err;
      });

      await dbConnection;
    }

    next();
  } catch (err) {
    console.error('Lỗi kết nối MongoDB:', err.message);

    res.status(503).json({
      status: 'degraded',
      db: 'down',
      error: 'Không thể kết nối cơ sở dữ liệu'
    });
  }
}

app.use(helmet());
app.use(metricsMiddleware);

app.use(express.json({
  limit: '100kb'
}));

// Giới hạn số lần đăng nhập và đăng ký
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Quá nhiều lần thử. Vui lòng thử lại sau.'
  }
});

const authRouter = require('./routes/auth');
const notesRouter = require('./routes/notes');

// Kiểm tra dữ liệu đăng nhập và đăng ký trước khi kết nối MongoDB
function validateAuthRequest(req, res, next) {
  const { email, password } = req.body ?? {};

  const valid =
    typeof email === 'string' &&
    typeof password === 'string' &&
    email.trim().length > 0 &&
    email.length <= 254 &&
    password.length >= 8 &&
    password.length <= 128;

  if (!valid) {
    return res.status(400).json({
      error: 'Thông tin đăng nhập không hợp lệ'
    });
  }

  next();
}

// AUTH: Rate limit -> Validate -> MongoDB -> Auth Router
app.use(
  '/auth',
  authLimiter,
  validateAuthRequest,
  ensureDatabase,
  authRouter
);

// API kiểm tra thông tin máy chủ
app.get('/', (req, res) => {
  res.json({
    message: 'Xin chào từ đám mây!',
    host: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    cpus: os.cpus().length,
    memoryGB: Number(
      (os.totalmem() / 1024 ** 3).toFixed(1)
    ),
    uptimeSec: Math.round(os.uptime()),
    time: new Date().toISOString()
  });
});

// Health check: chủ động kiểm tra kết nối MongoDB
app.get('/health', ensureDatabase, (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;

  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    uptimeSec: Math.round(process.uptime()),
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'local'
  });
});

// NOTES: Xác thực JWT trước -> MongoDB -> Notes Router
// notesRouter vẫn giữ requireAuth bên trong như hiện tại.
app.use(
  '/notes',
  requireAuth,
  ensureDatabase,
  notesRouter
);

// Prometheus metrics
if (process.env.ENABLE_METRICS === 'true') {
  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });
}

// Middleware xử lý lỗi
app.use((err, req, res, next) => {
  console.error(err.message);

  const clientError =
    ['ValidationError', 'CastError'].includes(err.name) ||
    err.code === 'LIMIT_FILE_SIZE';

  res.status(clientError ? 400 : 500).json({
    error: clientError
      ? err.message
      : 'Lỗi máy chủ'
  });
});

module.exports = app;
