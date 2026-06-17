"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureSessionRules = exports.getPool = exports.getAdminConnection = exports.dbConfig = void 0;
const promise_1 = __importDefault(require("mysql2/promise"));
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
// Load env variables
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../../.env') });
exports.dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'transaction_validator',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
};
// Get a connection directly to the MySQL server (without specifying a DB)
// Useful for setup and running database migrations
const getAdminConnection = async () => {
    return promise_1.default.createConnection({
        host: exports.dbConfig.host,
        port: exports.dbConfig.port,
        user: exports.dbConfig.user,
        password: exports.dbConfig.password,
        multipleStatements: true,
        ssl: exports.dbConfig.ssl,
    });
};
exports.getAdminConnection = getAdminConnection;
// Main application pool
let pool = null;
const getPool = () => {
    if (!pool) {
        pool = promise_1.default.createPool({
            host: exports.dbConfig.host,
            port: exports.dbConfig.port,
            user: exports.dbConfig.user,
            password: exports.dbConfig.password,
            database: exports.dbConfig.database,
            waitForConnections: true,
            connectionLimit: 15,
            queueLimit: 0,
            multipleStatements: true,
            ssl: exports.dbConfig.ssl,
        });
    }
    return pool;
};
exports.getPool = getPool;
/**
 * Ensures validation rules exist for a specific sessionId by copying default rules.
 */
const ensureSessionRules = async (poolOrConn, sessionId) => {
    // 1. Check if phone rules exist for this sessionId
    const [phoneRows] = await poolOrConn.query('SELECT COUNT(*) as count FROM validation_rules_phone WHERE session_id = ?', [sessionId]);
    if (phoneRows[0].count === 0) {
        // Copy default phone rules (where session_id is null)
        await poolOrConn.query(`INSERT INTO validation_rules_phone (country_code, country_name, phone_length, regex_pattern, is_active, session_id)
       SELECT country_code, country_name, phone_length, regex_pattern, is_active, ? 
       FROM validation_rules_phone 
       WHERE session_id IS NULL`, [sessionId]);
        console.log(`Copied default phone rules for session: ${sessionId}`);
    }
    // 2. Check if date rules exist for this sessionId
    const [dateRows] = await poolOrConn.query('SELECT COUNT(*) as count FROM validation_rules_date WHERE session_id = ?', [sessionId]);
    if (dateRows[0].count === 0) {
        // Copy default date rules (where session_id is null)
        await poolOrConn.query(`INSERT INTO validation_rules_date (format_name, regex_pattern, js_format, is_active, session_id)
       SELECT format_name, regex_pattern, js_format, is_active, ? 
       FROM validation_rules_date 
       WHERE session_id IS NULL`, [sessionId]);
        console.log(`Copied default date rules for session: ${sessionId}`);
    }
};
exports.ensureSessionRules = ensureSessionRules;
