const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'tweets.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('SQLite bağlantı hatası:', err.message);
  } else {
    console.log('SQLite veritabanı başarıyla bağlandı.');
  }
});

// Veritabanı şemalarının ilklendirilmesi
db.serialize(() => {
  // 1. Tweet Tablosu (Duplicate engelleme için tweetUrl UNIQUE yapılmıştır)
  db.run(`
    CREATE TABLE IF NOT EXISTS tweets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      displayName TEXT NOT NULL,
      tweetText TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      tweetUrl TEXT UNIQUE NOT NULL
    )
  `);

  // 2. Twitter Giriş Çerezleri Oturum Deposu
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);
});

/**
 * Yeni bir tweet kaydeder. UNIQUE constraint nedeniyle mükerrer urller elenir.
 */
function saveTweet(tweet) {
  return new Promise((resolve, reject) => {
    const query = `
      INSERT OR IGNORE INTO tweets (username, displayName, tweetText, createdAt, tweetUrl)
      VALUES (?, ?, ?, ?, ?)
    `;
    db.run(
      query,
      [tweet.username, tweet.displayName, tweet.tweetText, tweet.createdAt, tweet.tweetUrl],
      function (err) {
        if (err) {
          reject(err);
        } else {
          // this.changes > 0 ise yeni eklenmiştir, 0 ise zaten mevcuttur (mükerrer)
          resolve(this.changes > 0);
        }
      }
    );
  });
}

/**
 * Twitter giriş çerezlerini SQLite üzerine kaydeder.
 */
function saveSession(key, value) {
  return new Promise((resolve, reject) => {
    const query = `INSERT OR REPLACE INTO sessions (key, value) VALUES (?, ?)`;
    db.run(query, [key, JSON.stringify(value)], function (err) {
      if (err) reject(err);
      else resolve(true);
    });
  });
}

/**
 * SQLite üzerinden Twitter çerezlerini çeker.
 */
function getSession(key) {
  return new Promise((resolve, reject) => {
    const query = `SELECT value FROM sessions WHERE key = ?`;
    db.get(query, [key], (err, row) => {
      if (err) reject(err);
      else resolve(row ? JSON.parse(row.value) : null);
    });
  });
}

module.exports = {
  db,
  saveTweet,
  saveSession,
  getSession
};
