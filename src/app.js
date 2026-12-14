const { register, metricsMiddleware } = require('./metrics');
const os = require('os');
const mongoose = require('mongoose');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const app = express();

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

app.use('/auth', authLimiter, authRouter);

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

// Health check: kiểm tra trạng thái MongoDB
app.get('/health', (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;

  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    uptimeSec: Math.round(process.uptime()),
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'local'
  });
});

// API ghi chú
app.use('/notes', notesRouter);
// Prometheus metrics – chỉ bật khi được cấu hình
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