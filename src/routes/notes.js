const express = require('express');
const multer = require('multer');
const mongoose = require('mongoose');
const Note = require('../models/note');
const { bucket } = require('../storage');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }
});

// Bắt buộc đăng nhập cho tất cả API /notes
router.use(requireAuth);

// READ: Lấy danh sách ghi chú của người dùng hiện tại
router.get('/', async (req, res) => {
  const filter = {
    owner: req.user.sub
  };

  if (req.query.tag) {
    filter.tags = String(req.query.tag);
  }

  const notes = await Note.find(filter)
    .sort({ createdAt: -1 })
    .limit(50);

  res.json(notes);
});

// READ: Lấy một ghi chú của chính người dùng
router.get('/:id', async (req, res) => {
  const note = await Note.findOne({
    _id: req.params.id,
    owner: req.user.sub
  });

  if (!note) {
    return res.status(404).json({
      error: 'Không tìm thấy ghi chú'
    });
  }

  res.json(note);
});

// CREATE: Tạo ghi chú, owner lấy từ JWT
router.post('/', async (req, res) => {
  const { title, content, tags } = req.body ?? {};

  const note = await Note.create({
    title,
    content,
    tags,
    owner: req.user.sub
  });

  res.status(201).json(note);
});

// UPDATE: Chỉ cập nhật ghi chú của chính người dùng
router.put('/:id', async (req, res) => {
  const { title, content, tags } = req.body ?? {};
  const update = {};

  if (title !== undefined) update.title = title;
  if (content !== undefined) update.content = content;
  if (tags !== undefined) update.tags = tags;

  const note = await Note.findOneAndUpdate(
    {
      _id: req.params.id,
      owner: req.user.sub
    },
    { $set: update },
    {
      new: true,
      runValidators: true
    }
  );

  if (!note) {
    return res.status(404).json({
      error: 'Không tìm thấy ghi chú'
    });
  }

  res.json(note);
});

// DELETE: Chỉ xóa ghi chú của chính người dùng
router.delete('/:id', async (req, res) => {
  const note = await Note.findOneAndDelete({
    _id: req.params.id,
    owner: req.user.sub
  });

  if (!note) {
    return res.status(404).json({
      error: 'Không tìm thấy ghi chú'
    });
  }

  res.status(204).end();
});

// UPLOAD: Chỉ tải file lên ghi chú của chính người dùng
router.post(
  '/:id/attachment',
  upload.single('file'),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: 'Thiếu tệp ở trường file'
      });
    }

    const note = await Note.findOne({
      _id: req.params.id,
      owner: req.user.sub
    });

    if (!note) {
      return res.status(404).json({
        error: 'Không tìm thấy ghi chú'
      });
    }

    const safeName = req.file.originalname
      .normalize('NFD')
      .replace(/[^\w.-]/g, '_');

    const path = `${note._id}/${Date.now()}-${safeName}`;

    const { error } = await bucket().upload(
      path,
      req.file.buffer,
      { contentType: req.file.mimetype }
    );

    if (error) throw error;

    note.attachmentUrl =
      bucket().getPublicUrl(path).data.publicUrl;

    await note.save();

    res.json(note);
  }
);

module.exports = router;
