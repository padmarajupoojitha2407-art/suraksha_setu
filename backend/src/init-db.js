const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dbFile = process.env.DB_FILE || path.join(__dirname, '../../database/suraksha.db');
const schemaFile = path.join(__dirname, '../../database/schema.sql');

const db = new Database(dbFile);
db.exec(fs.readFileSync(schemaFile, 'utf8'));
db.close();

console.log('Database ready: ' + dbFile);