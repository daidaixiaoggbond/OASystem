const mysql = require('mysql2/promise');

const dbConfig = {
  host: 'localhost',
  user: 'root',
  password: 'root',
  database: 'oa_system',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

const pool = mysql.createPool(dbConfig);

async function initDatabase() {
  try {
    const connection = await mysql.createConnection({
      host: dbConfig.host,
      user: dbConfig.user,
      password: dbConfig.password
    });

    await connection.execute(`CREATE DATABASE IF NOT EXISTS ${dbConfig.database} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await connection.end();

    await pool.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(20) NOT NULL,
        group_name VARCHAR(50) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.execute(`
      CREATE TABLE IF NOT EXISTS files (
        id INT AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL,
        original_name VARCHAR(255) NOT NULL,
        group_name VARCHAR(50) NOT NULL,
        uploaded_by INT NOT NULL,
        uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        file_type VARCHAR(100) NOT NULL,
        file_size BIGINT NOT NULL,
        FOREIGN KEY (uploaded_by) REFERENCES users(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const bcrypt = require('bcryptjs');
    const [users] = await pool.execute('SELECT COUNT(*) as count FROM users');
    if (users[0].count === 0) {
      const adminPassword = bcrypt.hashSync('admin123', 10);
      await pool.execute(
        'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
        ['admin', adminPassword, 'super_admin', '系统管理员']
      );
      await pool.execute(
        'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
        ['leader1', bcrypt.hashSync('leader123', 10), 'leader', '技术组']
      );
      await pool.execute(
        'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
        ['member1', bcrypt.hashSync('member123', 10), 'member', '技术组']
      );
      await pool.execute(
        'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
        ['bid1', bcrypt.hashSync('bid123', 10), 'bid_member', '标书组']
      );
      await pool.execute(
        'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
        ['bid2', bcrypt.hashSync('bid123', 10), 'bid_member', '标书组']
      );
      await pool.execute(
        'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
        ['leader2', bcrypt.hashSync('leader123', 10), 'leader', '市场组']
      );
      await pool.execute(
        'INSERT INTO users (username, password, role, group_name) VALUES (?, ?, ?, ?)',
        ['member2', bcrypt.hashSync('member123', 10), 'member', '市场组']
      );
    }

    console.log('Database initialized successfully');
  } catch (error) {
    console.error('Database initialization failed:', error);
  }
}

module.exports = { pool, initDatabase };
