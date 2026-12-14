const app = require('../src/app');
const { connectDB } = require('../src/db');

let ready;

module.exports = async (req, res) => {
  ready ??= connectDB(process.env.MONGODB_URI, 1).catch((err) => {
    ready = undefined;

    console.error(
      'Không kết nối được cơ sở dữ liệu:',
      err.message
    );
  });

  await ready;

  // Loại bỏ tiền tố /api nếu request được rewrite qua Vercel
  if (req.url.startsWith('/api/')) {
    req.url = req.url.replace(/^\/api/, '');
  } else if (req.url === '/api') {
    req.url = '/';
  }

  return app(req, res);
};
