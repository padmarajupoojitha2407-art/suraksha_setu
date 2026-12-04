const path = require('path');
const Database = require('better-sqlite3');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const dbFile = process.env.DB_FILE || path.join(__dirname, '../../database/suraksha.db');
const db = new Database(dbFile);
db.pragma('foreign_keys = ON');

module.exports = db;