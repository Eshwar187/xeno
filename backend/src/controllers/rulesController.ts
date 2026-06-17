import { Request, Response } from 'express';
import { getPool, ensureSessionRules } from '../config/db';

export const getPhoneRules = async (req: Request, res: Response) => {
  const sessionId = req.query.sessionId as string;
  try {
    const pool = getPool();
    if (sessionId) {
      await ensureSessionRules(pool, sessionId);
    }

    let query = 'SELECT * FROM validation_rules_phone';
    const params = [];
    if (sessionId) {
      query += ' WHERE session_id = ?';
      params.push(sessionId);
    } else {
      query += ' WHERE session_id IS NULL';
    }
    query += ' ORDER BY country_name ASC';

    const [rows] = await pool.query(query, params);
    res.json({ success: true, data: rows });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const addPhoneRule = async (req: Request, res: Response) => {
  const { country_code, country_name, phone_length, regex_pattern, sessionId } = req.body;
  
  if (!country_code || !country_name || !phone_length || !regex_pattern) {
    return res.status(400).json({ success: false, error: 'All fields are required.' });
  }

  try {
    const pool = getPool();
    const [result] = await pool.query(
      'INSERT INTO validation_rules_phone (country_code, country_name, phone_length, regex_pattern, session_id) VALUES (?, ?, ?, ?, ?)',
      [country_code.toUpperCase(), country_name, parseInt(phone_length), regex_pattern, sessionId || null]
    );
    res.status(201).json({ success: true, data: { id: (result as any).insertId, country_code, country_name, phone_length, regex_pattern, sessionId } });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, error: `Rule for country code "${country_code}" already exists.` });
    }
    res.status(500).json({ success: false, error: error.message });
  }
};

export const updatePhoneRule = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { country_code, country_name, phone_length, regex_pattern, is_active } = req.body;

  try {
    const pool = getPool();
    await pool.query(
      'UPDATE validation_rules_phone SET country_code = ?, country_name = ?, phone_length = ?, regex_pattern = ?, is_active = ? WHERE id = ?',
      [country_code.toUpperCase(), country_name, parseInt(phone_length), regex_pattern, is_active ? 1 : 0, id]
    );
    res.json({ success: true, message: 'Phone validation rule updated successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const deletePhoneRule = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const pool = getPool();
    await pool.query('DELETE FROM validation_rules_phone WHERE id = ?', [id]);
    res.json({ success: true, message: 'Phone validation rule deleted successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Date Format Rules CRUD
export const getDateRules = async (req: Request, res: Response) => {
  const sessionId = req.query.sessionId as string;
  try {
    const pool = getPool();
    if (sessionId) {
      await ensureSessionRules(pool, sessionId);
    }

    let query = 'SELECT * FROM validation_rules_date';
    const params = [];
    if (sessionId) {
      query += ' WHERE session_id = ?';
      params.push(sessionId);
    } else {
      query += ' WHERE session_id IS NULL';
    }
    query += ' ORDER BY format_name ASC';

    const [rows] = await pool.query(query, params);
    res.json({ success: true, data: rows });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const addDateRule = async (req: Request, res: Response) => {
  const { format_name, regex_pattern, js_format, sessionId } = req.body;

  if (!format_name || !regex_pattern || !js_format) {
    return res.status(400).json({ success: false, error: 'All fields are required.' });
  }

  try {
    const pool = getPool();
    const [result] = await pool.query(
      'INSERT INTO validation_rules_date (format_name, regex_pattern, js_format, session_id) VALUES (?, ?, ?, ?)',
      [format_name, regex_pattern, js_format, sessionId || null]
    );
    res.status(201).json({ success: true, data: { id: (result as any).insertId, format_name, regex_pattern, js_format, sessionId } });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, error: `Date format "${format_name}" already exists.` });
    }
    res.status(500).json({ success: false, error: error.message });
  }
};

export const updateDateRule = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { format_name, regex_pattern, js_format, is_active } = req.body;

  try {
    const pool = getPool();
    await pool.query(
      'UPDATE validation_rules_date SET format_name = ?, regex_pattern = ?, js_format = ?, is_active = ? WHERE id = ?',
      [format_name, regex_pattern, js_format, is_active ? 1 : 0, id]
    );
    res.json({ success: true, message: 'Date format rule updated successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const deleteDateRule = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const pool = getPool();
    await pool.query('DELETE FROM validation_rules_date WHERE id = ?', [id]);
    res.json({ success: true, message: 'Date format rule deleted successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};
