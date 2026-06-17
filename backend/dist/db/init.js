"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initializeDatabase = void 0;
const db_1 = require("../config/db");
const schemaSQL = `
CREATE TABLE IF NOT EXISTS validation_rules_phone (
  id INT AUTO_INCREMENT PRIMARY KEY,
  country_code VARCHAR(10) NOT NULL,
  country_name VARCHAR(100) NOT NULL,
  phone_length INT NOT NULL,
  regex_pattern VARCHAR(255) NOT NULL,
  is_active TINYINT(1) DEFAULT 1,
  session_id VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_country_session (country_code, session_id)
);

CREATE TABLE IF NOT EXISTS validation_rules_date (
  id INT AUTO_INCREMENT PRIMARY KEY,
  format_name VARCHAR(50) NOT NULL,
  regex_pattern VARCHAR(255) NOT NULL,
  js_format VARCHAR(100) NOT NULL,
  is_active TINYINT(1) DEFAULT 1,
  session_id VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_format_session (format_name, session_id)
);

CREATE TABLE IF NOT EXISTS dataset_uploads (
  id INT AUTO_INCREMENT PRIMARY KEY,
  file_name VARCHAR(255) NOT NULL,
  file_size BIGINT NOT NULL,
  total_rows INT DEFAULT 0,
  valid_rows INT DEFAULT 0,
  invalid_rows INT DEFAULT 0,
  chunk_size INT DEFAULT 100,
  status ENUM('processing', 'completed', 'failed') DEFAULT 'processing',
  session_id VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS validation_errors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  upload_id INT NOT NULL,
  row_index INT NOT NULL,
  field_name VARCHAR(100) NOT NULL,
  error_message VARCHAR(255) NOT NULL,
  original_value TEXT,
  FOREIGN KEY (upload_id) REFERENCES dataset_uploads(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS dataset_chunks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  upload_id INT NOT NULL,
  chunk_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  row_count INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (upload_id) REFERENCES dataset_uploads(id) ON DELETE CASCADE
);
`;
const seedSQL = `
INSERT INTO validation_rules_phone (country_code, country_name, phone_length, regex_pattern) VALUES
('SG', 'Singapore', 8, '^[89]\\\\d{7}$'),
('IN', 'India', 10, '^[6-9]\\\\d{9}$'),
('US', 'United States', 10, '^[2-9]\\\\d{9}$'),
('UK', 'United Kingdom', 10, '^7\\\\d{9}$'),
('MY', 'Malaysia', 9, '^1\\\\d{8}$')
ON DUPLICATE KEY UPDATE 
  country_name = VALUES(country_name),
  phone_length = VALUES(phone_length),
  regex_pattern = VALUES(regex_pattern);

INSERT INTO validation_rules_date (format_name, regex_pattern, js_format) VALUES
('YYYY-MM-DD', '^\\\\d{4}-\\\\d{2}-\\\\d{2}$', 'YYYY-MM-DD'),
('DD/MM/YYYY', '^\\\\d{2}/\\\\d{2}/\\\\d{4}$', 'DD/MM/YYYY'),
('MM-DD-YYYY', '^\\\\d{2}-\\\\d{2}-\\\\d{4}$', 'MM-DD-YYYY'),
('DD-MM-YYYY', '^\\\\d{2}-\\\\d{2}-\\\\d{4}$', 'DD-MM-YYYY'),
('YYYY-MM-DD HH:mm:ss', '^\\\\d{4}-\\\\d{2}-\\\\d{2} \\\\d{2}:\\\\d{2}:\\\\d{2}$', 'YYYY-MM-DD HH:mm:ss')
ON DUPLICATE KEY UPDATE
  regex_pattern = VALUES(regex_pattern),
  js_format = VALUES(js_format);
`;
const initializeDatabase = async () => {
    let conn;
    try {
        console.log(`Connecting to MySQL at ${db_1.dbConfig.host}:${db_1.dbConfig.port} as ${db_1.dbConfig.user}...`);
        conn = await (0, db_1.getAdminConnection)();
        console.log('Connected successfully. Creating database if not exists...');
        // Create DB
        await conn.query(`CREATE DATABASE IF NOT EXISTS \`${db_1.dbConfig.database}\`;`);
        await conn.query(`USE \`${db_1.dbConfig.database}\`;`);
        // Create Tables
        console.log('Creating tables...');
        const tables = schemaSQL.trim().split(';');
        for (const query of tables) {
            if (query.trim()) {
                await conn.query(query);
            }
        }
        // Migrate existing table to add session_id if missing
        try {
            await conn.query('ALTER TABLE dataset_uploads ADD COLUMN session_id VARCHAR(100) NULL;');
            console.log('Added session_id column to dataset_uploads.');
        }
        catch (e) {
            // Ignore if column already exists
        }
        // Migrate phone rules table
        try {
            await conn.query('ALTER TABLE validation_rules_phone ADD COLUMN session_id VARCHAR(100) NULL;');
            console.log('Added session_id column to validation_rules_phone.');
        }
        catch (e) { }
        try {
            await conn.query('ALTER TABLE validation_rules_phone DROP INDEX country_code;');
        }
        catch (e) { }
        try {
            await conn.query('ALTER TABLE validation_rules_phone ADD UNIQUE KEY unique_country_session (country_code, session_id);');
        }
        catch (e) { }
        // Migrate date rules table
        try {
            await conn.query('ALTER TABLE validation_rules_date ADD COLUMN session_id VARCHAR(100) NULL;');
            console.log('Added session_id column to validation_rules_date.');
        }
        catch (e) { }
        try {
            await conn.query('ALTER TABLE validation_rules_date DROP INDEX format_name;');
        }
        catch (e) { }
        try {
            await conn.query('ALTER TABLE validation_rules_date ADD UNIQUE KEY unique_format_session (format_name, session_id);');
        }
        catch (e) { }
        // Seed Tables
        console.log('Seeding initial rules...');
        const seeds = seedSQL.trim().split(';');
        for (const query of seeds) {
            if (query.trim()) {
                await conn.query(query);
            }
        }
        console.log('Database initialization completed successfully!');
    }
    catch (error) {
        console.error('DATABASE INITIALIZATION ERROR:');
        if (error.code === 'ER_ACCESS_DENIED_ERROR') {
            console.error('------------------------------------------------------------');
            console.error(`ACCESS DENIED: Authentication failed for user "${db_1.dbConfig.user}"`);
            console.error('Please configure your MySQL password in backend/.env:');
            console.error('DB_PASSWORD=your_mysql_password');
            console.error('------------------------------------------------------------');
        }
        else {
            console.error(error);
        }
        throw error;
    }
    finally {
        if (conn) {
            await conn.end();
        }
    }
};
exports.initializeDatabase = initializeDatabase;
// If run directly
if (require.main === module) {
    (0, exports.initializeDatabase)()
        .then(() => process.exit(0))
        .catch(() => process.exit(1));
}
