"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteDateRule = exports.updateDateRule = exports.addDateRule = exports.getDateRules = exports.deletePhoneRule = exports.updatePhoneRule = exports.addPhoneRule = exports.getPhoneRules = void 0;
const db_1 = require("../config/db");
const getPhoneRules = async (req, res) => {
    const sessionId = req.query.sessionId;
    try {
        const pool = (0, db_1.getPool)();
        if (sessionId) {
            await (0, db_1.ensureSessionRules)(pool, sessionId);
        }
        let query = 'SELECT * FROM validation_rules_phone';
        const params = [];
        if (sessionId) {
            query += ' WHERE session_id = ?';
            params.push(sessionId);
        }
        else {
            query += ' WHERE session_id IS NULL';
        }
        query += ' ORDER BY country_name ASC';
        const [rows] = await pool.query(query, params);
        res.json({ success: true, data: rows });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.getPhoneRules = getPhoneRules;
const addPhoneRule = async (req, res) => {
    const { country_code, country_name, phone_length, regex_pattern, sessionId } = req.body;
    if (!country_code || !country_name || !phone_length || !regex_pattern) {
        return res.status(400).json({ success: false, error: 'All fields are required.' });
    }
    try {
        const pool = (0, db_1.getPool)();
        const [result] = await pool.query('INSERT INTO validation_rules_phone (country_code, country_name, phone_length, regex_pattern, session_id) VALUES (?, ?, ?, ?, ?)', [country_code.toUpperCase(), country_name, parseInt(phone_length), regex_pattern, sessionId || null]);
        res.status(201).json({ success: true, data: { id: result.insertId, country_code, country_name, phone_length, regex_pattern, sessionId } });
    }
    catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, error: `Rule for country code "${country_code}" already exists.` });
        }
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.addPhoneRule = addPhoneRule;
const updatePhoneRule = async (req, res) => {
    const { id } = req.params;
    const { country_code, country_name, phone_length, regex_pattern, is_active } = req.body;
    try {
        const pool = (0, db_1.getPool)();
        await pool.query('UPDATE validation_rules_phone SET country_code = ?, country_name = ?, phone_length = ?, regex_pattern = ?, is_active = ? WHERE id = ?', [country_code.toUpperCase(), country_name, parseInt(phone_length), regex_pattern, is_active ? 1 : 0, id]);
        res.json({ success: true, message: 'Phone validation rule updated successfully.' });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.updatePhoneRule = updatePhoneRule;
const deletePhoneRule = async (req, res) => {
    const { id } = req.params;
    try {
        const pool = (0, db_1.getPool)();
        await pool.query('DELETE FROM validation_rules_phone WHERE id = ?', [id]);
        res.json({ success: true, message: 'Phone validation rule deleted successfully.' });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.deletePhoneRule = deletePhoneRule;
// Date Format Rules CRUD
const getDateRules = async (req, res) => {
    const sessionId = req.query.sessionId;
    try {
        const pool = (0, db_1.getPool)();
        if (sessionId) {
            await (0, db_1.ensureSessionRules)(pool, sessionId);
        }
        let query = 'SELECT * FROM validation_rules_date';
        const params = [];
        if (sessionId) {
            query += ' WHERE session_id = ?';
            params.push(sessionId);
        }
        else {
            query += ' WHERE session_id IS NULL';
        }
        query += ' ORDER BY format_name ASC';
        const [rows] = await pool.query(query, params);
        res.json({ success: true, data: rows });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.getDateRules = getDateRules;
const addDateRule = async (req, res) => {
    const { format_name, regex_pattern, js_format, sessionId } = req.body;
    if (!format_name || !regex_pattern || !js_format) {
        return res.status(400).json({ success: false, error: 'All fields are required.' });
    }
    try {
        const pool = (0, db_1.getPool)();
        const [result] = await pool.query('INSERT INTO validation_rules_date (format_name, regex_pattern, js_format, session_id) VALUES (?, ?, ?, ?)', [format_name, regex_pattern, js_format, sessionId || null]);
        res.status(201).json({ success: true, data: { id: result.insertId, format_name, regex_pattern, js_format, sessionId } });
    }
    catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, error: `Date format "${format_name}" already exists.` });
        }
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.addDateRule = addDateRule;
const updateDateRule = async (req, res) => {
    const { id } = req.params;
    const { format_name, regex_pattern, js_format, is_active } = req.body;
    try {
        const pool = (0, db_1.getPool)();
        await pool.query('UPDATE validation_rules_date SET format_name = ?, regex_pattern = ?, js_format = ?, is_active = ? WHERE id = ?', [format_name, regex_pattern, js_format, is_active ? 1 : 0, id]);
        res.json({ success: true, message: 'Date format rule updated successfully.' });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.updateDateRule = updateDateRule;
const deleteDateRule = async (req, res) => {
    const { id } = req.params;
    try {
        const pool = (0, db_1.getPool)();
        await pool.query('DELETE FROM validation_rules_date WHERE id = ?', [id]);
        res.json({ success: true, message: 'Date format rule deleted successfully.' });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.deleteDateRule = deleteDateRule;
