const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user');

const router = express.Router();

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET chưa được cấu hình hoặc quá ngắn');
  }

  return secret;
}

function validateCredentials(email, password) {
  return (
    typeof email === 'string' &&
    typeof password === 'string' &&
    email.trim().length > 0 &&
    email.length <= 254 &&
    password.length >= 8 &&
    password.length <= 128
  );
}

// Đăng ký
router.post('/register', async (req, res) => {
  const { email, password } = req.body ?? {};

  if (!validateCredentials(email, password)) {
    return res.status(400).json({
      error: 'Email không hợp lệ hoặc mật khẩu phải từ 8 đến 128 ký tự'
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await User.findOne({
    email: normalizedEmail
  });

  if (existingUser) {
    return res.status(409).json({
      error: 'Email đã được đăng ký'
    });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await User.create({
    email: normalizedEmail,
    passwordHash
  });

  res.status(201).json({
    message: 'Đăng ký thành công',
    user: {
      id: user._id,
      email: user.email
    }
  });
});

// Đăng nhập
router.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};

  if (!validateCredentials(email, password)) {
    return res.status(400).json({
      error: 'Thông tin đăng nhập không hợp lệ'
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  const user = await User.findOne({
    email: normalizedEmail
  });

  if (!user) {
    return res.status(401).json({
      error: 'Email hoặc mật khẩu không đúng'
    });
  }

  const passwordMatches = await bcrypt.compare(
    password,
    user.passwordHash
  );

  if (!passwordMatches) {
    return res.status(401).json({
      error: 'Email hoặc mật khẩu không đúng'
    });
  }

  const token = jwt.sign(
    { sub: user._id.toString() },
    getJwtSecret(),
    { expiresIn: '1h' }
  );

  res.json({
    message: 'Đăng nhập thành công',
    token,
    expiresIn: '1h',
    user: {
      id: user._id,
      email: user.email
    }
  });
});

module.exports = router;
