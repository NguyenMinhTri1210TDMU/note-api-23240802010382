const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const authorization = req.headers.authorization;

  if (!authorization || !authorization.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Vui lòng đăng nhập'
    });
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    return res.status(401).json({
      error: 'Token không hợp lệ'
    });
  }

  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    return res.status(500).json({
      error: 'JWT_SECRET chưa được cấu hình'
    });
  }

  try {
    const payload = jwt.verify(token, secret);

    if (!payload.sub) {
      return res.status(401).json({
        error: 'Token không hợp lệ'
      });
    }

    req.user = {
      sub: payload.sub
    };

    next();
  } catch {
    return res.status(401).json({
      error: 'Token hết hạn hoặc không hợp lệ'
    });
  }
}

module.exports = { requireAuth };
