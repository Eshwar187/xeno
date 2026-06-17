import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';

// Load env variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306'),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'transaction_validator',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
};

// Get a connection directly to the MySQL server (without specifying a DB)
// Useful for setup and running database migrations
export const getAdminConnection = async () => {
  return mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    multipleStatements: true,
    ssl: dbConfig.ssl,
  });
};

// Main application pool
let pool: mysql.Pool | null = null;

export const getPool = (): mysql.Pool => {
  if (!pool) {
    pool = mysql.createPool({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      database: dbConfig.database,
      waitForConnections: true,
      connectionLimit: 15,
      queueLimit: 0,
      multipleStatements: true,
      ssl: dbConfig.ssl,
    });
  }
  return pool;
};

/**
 * Ensures validation rules exist for a specific sessionId by copying default rules.
 */
export const ensureSessionRules = async (poolOrConn: mysql.Pool | mysql.Connection, sessionId: string) => {
  // 1. Check if phone rules exist for this sessionId
  const [phoneRows] = await poolOrConn.query(
    'SELECT COUNT(*) as count FROM validation_rules_phone WHERE session_id = ?',
    [sessionId]
  );
  if ((phoneRows as any[])[0].count === 0) {
    // Copy default phone rules (where session_id is null)
    await poolOrConn.query(
      `INSERT INTO validation_rules_phone (country_code, country_name, phone_length, regex_pattern, is_active, session_id)
       SELECT country_code, country_name, phone_length, regex_pattern, is_active, ? 
       FROM validation_rules_phone 
       WHERE session_id IS NULL`,
      [sessionId]
    );
    console.log(`Copied default phone rules for session: ${sessionId}`);
  }

  // 2. Check if date rules exist for this sessionId
  const [dateRows] = await poolOrConn.query(
    'SELECT COUNT(*) as count FROM validation_rules_date WHERE session_id = ?',
    [sessionId]
  );
  if ((dateRows as any[])[0].count === 0) {
    // Copy default date rules (where session_id is null)
    await poolOrConn.query(
      `INSERT INTO validation_rules_date (format_name, regex_pattern, js_format, is_active, session_id)
       SELECT format_name, regex_pattern, js_format, is_active, ? 
       FROM validation_rules_date 
       WHERE session_id IS NULL`,
      [sessionId]
    );
    console.log(`Copied default date rules for session: ${sessionId}`);
  }
};
