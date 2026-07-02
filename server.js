const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const svgCaptcha = require('svg-captcha');
const { pool, initDatabase } = require('./db');

const app = express();
const PORT = 3001;
const JWT_SECRET = 'your-secret-key-change-in-production';

app.use(cors());
app.use(express.json());

// 验证码存储
const captchaStore = new Map();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, uniqueSuffix + ext);
  }
});

const upload = multer({ storage: storage });

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.sendStatus(401);
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.sendStatus(403);
    }
    req.user = user;
    next();
  });
};

// 获取验证码
app.get('/api/captcha', (req, res) => {
  const captcha = svgCaptcha.create({
    size: 4,
    ignoreChars: '0o1i',
    noise: 3,
    color: true,
    background: '#f0f0f0'
  });
  
  const captchaId = Date.now().toString() + Math.random().toString(36).substr(2);
  captchaStore.set(captchaId, captcha.text.toLowerCase());
  
  // 5分钟后过期
  setTimeout(() => {
    captchaStore.delete(captchaId);
  }, 5 * 60 * 1000);
  
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.json({ captchaId, captchaSvg: captcha.data });
});

// 用户注册
app.post('/api/register', async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const { username, password, group_name, captchaId, captcha } = req.body;
  
  try {
    // 验证验证码
    const storedCaptcha = captchaStore.get(captchaId);
    if (!storedCaptcha || storedCaptcha !== captcha.toLowerCase()) {
      captchaStore.delete(captchaId);
      return res.status(400).json({ error: 'Invalid captcha' });
    }
    captchaStore.delete(captchaId);
    
    // 检查用户名是否已存在
    const [existingUsers] = await pool.execute('SELECT id FROM users WHERE username = ?', [username]);
    if (existingUsers.length > 0) {
      return res.status(400).json({ error: 'Username already exists' });
    }
    
    // 创建新用户（默认角色为组员）
    const hashedPassword = bcrypt.hashSync(password, 10);
    const [result] = await pool.execute(
      'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
      [username, hashedPassword, 'member', group_name || 'Default']
    );

    // 自动登录
    const token = jwt.sign(
      { id: result.insertId, username, role: 'member', groupName: group_name || 'Default' },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({ 
      token, 
      user: { 
        id: result.insertId, 
        username, 
        role: 'member', 
        groupName: group_name || 'Default' 
      } 
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/login', async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const { username, password } = req.body;

  try {
    const [users] = await pool.execute('SELECT * FROM users WHERE username = ?', [username]);
    const user = users[0];

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    if (bcrypt.compareSync(password, user.password)) {
      const token = jwt.sign(
        { id: user.id, username: user.username, role: user.role, groupName: user.group_name },
        JWT_SECRET,
        { expiresIn: '24h' }
      );
      res.json({ token, user: { id: user.id, username: user.username, role: user.role, groupName: user.group_name } });
    } else {
      res.status(401).json({ error: 'Invalid username or password' });
    }
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/users', authenticateToken, async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.user.role !== 'super_admin') {
    return res.sendStatus(403);
  }

  try {
    const [users] = await pool.execute('SELECT id, username, role, group_name FROM users');
    res.json(users);
  } catch (error) {
    console.error('Get user list error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/users', authenticateToken, async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.user.role !== 'super_admin') {
    return res.sendStatus(403);
  }

  const { username, password, role, group_name } = req.body;

  try {
    const [existingUsers] = await pool.execute('SELECT id FROM users WHERE username = ?', [username]);
    if (existingUsers.length > 0) {
      return res.status(400).json({ error: 'Username already exists' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const [result] = await pool.execute(
      'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
      [username, hashedPassword, role, group_name]
    );

    res.json({ id: result.insertId, username, role, group_name });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.delete('/api/users/:id', authenticateToken, async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.user.role !== 'super_admin') {
    return res.sendStatus(403);
  }

  const userId = parseInt(req.params.id);

  try {
    const [users] = await pool.execute('SELECT role FROM users WHERE id = ?', [userId]);
    if (users.length === 0) {
      return res.sendStatus(404);
    }

    if (users[0].role === 'super_admin') {
      return res.status(400).json({ error: 'Cannot delete super admin' });
    }

    await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    res.json({ success: true, message: 'User deleted' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/users/:id', authenticateToken, async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.user.role !== 'super_admin') {
    return res.sendStatus(403);
  }

  const userId = parseInt(req.params.id);
  const { group_name, role } = req.body;

  try {
    const [users] = await pool.execute('SELECT * FROM users WHERE id = ?', [userId]);
    if (users.length === 0) {
      return res.sendStatus(404);
    }

    const user = users[0];
    if (user.role === 'super_admin') {
      return res.status(400).json({ error: 'Cannot modify super admin' });
    }

    let newGroupName = user.group_name;
    let newRole = user.role;

    if (group_name) {
      newGroupName = group_name;
      if (user.role === 'leader') {
        newRole = 'member';
      }
    }

    if (role) {
      if (role === 'leader') {
        const [existingLeaders] = await pool.execute(
          'SELECT * FROM users WHERE group_name = ? AND role = ? AND id != ?',
          [newGroupName, 'leader', userId]
        );
        if (existingLeaders.length > 0) {
          return res.status(400).json({ error: `Group (${newGroupName}) already has a leader: ${existingLeaders[0].username}` });
        }
      }
      newRole = role;
    }

    await pool.execute(
      'UPDATE users SET group_name = ?, role = ? WHERE id = ?',
      [newGroupName, newRole, userId]
    );

    res.json({ success: true, message: 'User updated' });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/files', authenticateToken, upload.single('file'), async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const canUpload = (req.user.role === 'super_admin') ||
    (req.user.role === 'leader') ||
    (req.user.role === 'bid_member');

  if (!canUpload) {
    fs.unlinkSync(req.file.path);
    return res.sendStatus(403);
  }

  const groupName = req.user.role === 'super_admin' ? (req.body.group_name || 'Global') : req.user.groupName;

  try {
    let originalName = req.file.originalname;

    if (originalName) {
      const isMojibake = (str) => {
        return /[\u0080-\uFFFF]/.test(str) && 
               !/[\u4e00-\u9fff]/.test(str) && 
               !/^[\x00-\x7F]*$/.test(str);
      };

      if (isMojibake(originalName)) {
        const encodings = ['latin1', 'binary', 'ascii'];
        for (const enc of encodings) {
          try {
            const decoded = Buffer.from(originalName, enc).toString('utf8');
            if (/[\u4e00-\u9fff]/.test(decoded)) {
              originalName = decoded;
              break;
            }
          } catch (e) {}
        }
      }
    }

    const [result] = await pool.execute(
      'INSERT INTO files (filename, original_name, group_name, uploaded_by, file_type, file_size) VALUES (?, ?, ?, ?, ?, ?)',
      [req.file.filename, originalName, groupName, req.user.id, req.file.mimetype, req.file.size]
    );

    res.json({ id: result.insertId, filename: req.file.filename, originalName, groupName });
  } catch (error) {
    console.error('Upload file error:', error);
    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/files', authenticateToken, async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    let query = `
      SELECT f.*, u.username as uploader_name 
      FROM files f 
      LEFT JOIN users u ON f.uploaded_by = u.id
    `;
    let params = [];

    if (req.user.role !== 'super_admin') {
      query += ' WHERE f.group_name = ? OR f.group_name = ?';
      params = [req.user.groupName, 'Global'];
    }

    query += ' ORDER BY f.uploaded_at DESC';

    const [files] = await pool.execute(query, params);
    res.json(files);
  } catch (error) {
    console.error('Get file list error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/files/:id', authenticateToken, async (req, res) => {
  try {
    const [files] = await pool.execute('SELECT * FROM files WHERE id = ?', [parseInt(req.params.id)]);
    const file = files[0];

    if (!file) {
      return res.sendStatus(404);
    }

    const canAccess = (req.user.role === 'super_admin') || (file.group_name === req.user.groupName) || (file.group_name === 'Global');
    if (!canAccess) {
      return res.sendStatus(403);
    }

    const filePath = path.join(__dirname, 'uploads', file.filename);
    if (!fs.existsSync(filePath)) {
      return res.sendStatus(404);
    }

    res.setHeader('Content-Type', file.file_type);
    res.sendFile(filePath);
  } catch (error) {
    console.error('Preview file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/files/:id/download', authenticateToken, async (req, res) => {
  try {
    const [files] = await pool.execute('SELECT * FROM files WHERE id = ?', [parseInt(req.params.id)]);
    const file = files[0];

    if (!file) {
      return res.sendStatus(404);
    }

    const canAccess = (req.user.role === 'super_admin') || (file.group_name === req.user.groupName) || (file.group_name === 'Global');
    if (!canAccess) {
      return res.sendStatus(403);
    }

    const filePath = path.join(__dirname, 'uploads', file.filename);
    if (!fs.existsSync(filePath)) {
      return res.sendStatus(404);
    }

    const encodedFilename = encodeURIComponent(file.original_name);
    res.setHeader('Content-Type', file.file_type);
    res.setHeader('Content-Disposition', `attachment; filename="${encodedFilename}"; filename*=UTF-8''${encodedFilename}`);
    res.sendFile(filePath);
  } catch (error) {
    console.error('Download file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.delete('/api/files/:id', authenticateToken, async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.user.role !== 'super_admin') {
    return res.sendStatus(403);
  }

  try {
    const [files] = await pool.execute('SELECT * FROM files WHERE id = ?', [parseInt(req.params.id)]);
    if (files.length === 0) {
      return res.sendStatus(404);
    }

    const file = files[0];
    const filePath = path.join(__dirname, 'uploads', file.filename);

    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await pool.execute('DELETE FROM files WHERE id = ?', [parseInt(req.params.id)]);
    res.json({ success: true, message: 'File deleted' });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.use(express.static('public', {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
    }
  }
}));

async function startServer() {
  await initDatabase();
  app.listen(PORT, '0.0.0.0', () => {
    console.log('========================================');
    console.log('Project Management System Started!');
    console.log('========================================');
    console.log(`Local access: http://localhost:${PORT}`);
    
    const os = require('os');
    const interfaces = os.networkInterfaces();
    let localIP = '';
    
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name]) {
        if (iface.family === 'IPv4' && !iface.internal) {
          localIP = iface.address;
          console.log(`LAN access: http://${localIP}:${PORT}`);
        }
      }
    }
    
    console.log('========================================');
    console.log('Default accounts:');
    console.log('- Super Admin: admin / admin123');
    console.log('- Tech Team Leader: leader1 / leader123');
    console.log('- Tech Team Member: member1 / member123');
    console.log('- Bid Team Member 1: bid1 / bid123');
    console.log('- Bid Team Member 2: bid2 / bid123');
    console.log('- Marketing Team Leader: leader2 / leader123');
    console.log('- Marketing Team Member: member2 / member123');
    console.log('========================================');
  });
}

startServer();
