import { Request, Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { getPool } from '../config/db';
import { CsvProcessor } from '../services/csvProcessor';

const csvProcessor = new CsvProcessor();

// Upload a dataset
export const uploadDataset = async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: 'No file uploaded.' });
  }

  const chunkSize = parseInt(req.body.chunkSize || '100');
  if (isNaN(chunkSize) || chunkSize <= 0) {
    return res.status(400).json({ success: false, error: 'Chunk size must be a positive integer.' });
  }

  const sessionId = req.body.sessionId || null;

  try {
    const result = await csvProcessor.processFile(
      req.file.path,
      req.file.originalname,
      req.file.size,
      chunkSize,
      sessionId
    );
    res.status(200).json({ success: true, data: result });
  } catch (error: any) {
    console.error('File processing failed:', error);
    // Remove the temp file if it exists
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ success: false, error: `Processing failed: ${error.message}` });
  }
};

// Get list of uploads (history)
export const getUploadHistory = async (req: Request, res: Response) => {
  const sessionId = req.query.sessionId as string;
  try {
    const pool = getPool();
    let query = 'SELECT id, file_name, file_size, total_rows, valid_rows, invalid_rows, chunk_size, status, created_at FROM dataset_uploads';
    const params = [];
    if (sessionId) {
      query += ' WHERE session_id = ?';
      params.push(sessionId);
    }
    query += ' ORDER BY created_at DESC';
    
    const [rows] = await pool.query(query, params);
    res.json({ success: true, data: rows });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Get details of a single dataset (metrics + paginated error logs)
export const getDatasetDetails = async (req: Request, res: Response) => {
  const { id } = req.params;
  const page = parseInt(req.query.page as string || '1');
  const limit = parseInt(req.query.limit as string || '50');
  const offset = (page - 1) * limit;

  try {
    const pool = getPool();
    
    // 1. Get upload metadata
    const [uploads] = await pool.query(
      'SELECT * FROM dataset_uploads WHERE id = ?',
      [id]
    );
    const upload = (uploads as any[])[0];
    
    if (!upload) {
      return res.status(404).json({ success: false, error: 'Dataset upload record not found.' });
    }

    // 2. Get error logs (paginated)
    const [errors] = await pool.query(
      'SELECT id, row_index, field_name, error_message, original_value FROM validation_errors WHERE upload_id = ? ORDER BY row_index ASC, id ASC LIMIT ? OFFSET ?',
      [id, limit, offset]
    );

    // 3. Get total error count for pagination
    const [countResult] = await pool.query(
      'SELECT COUNT(*) as total FROM validation_errors WHERE upload_id = ?',
      [id]
    );
    const totalErrors = (countResult as any[])[0].total;

    // 4. Get chunks
    const [chunks] = await pool.query(
      'SELECT id, chunk_name, file_path, row_count, created_at FROM dataset_chunks WHERE upload_id = ? ORDER BY id ASC',
      [id]
    );

    // 5. Get distribution of errors by field for charting
    const [chartRows] = await pool.query(
      'SELECT field_name, COUNT(*) as count FROM validation_errors WHERE upload_id = ? GROUP BY field_name ORDER BY count DESC',
      [id]
    );

    res.json({
      success: true,
      data: {
        upload,
        errors,
        chunks,
        errorDistribution: chartRows,
        pagination: {
          page,
          limit,
          total: totalErrors,
          pages: Math.ceil(totalErrors / limit),
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Download cleaned dataset
export const downloadCleanedDataset = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT file_name, status FROM dataset_uploads WHERE id = ?', [id]);
    const upload = (rows as any[])[0];

    if (!upload || upload.status !== 'completed') {
      return res.status(404).json({ success: false, error: 'Cleaned file not found or dataset failed to process.' });
    }

    const cleanedFileName = `cleaned_${id}_${upload.file_name}`;
    const cleanedFilePath = path.resolve(__dirname, '../../uploads/cleaned', cleanedFileName);

    if (!fs.existsSync(cleanedFilePath)) {
      return res.status(404).json({ success: false, error: 'Cleaned file does not exist on disk.' });
    }

    res.download(cleanedFilePath, cleanedFileName);
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Download ZIP of all chunks
export const downloadChunksZip = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT file_name, status FROM dataset_uploads WHERE id = ?', [id]);
    const upload = (rows as any[])[0];

    if (!upload || upload.status !== 'completed') {
      return res.status(404).json({ success: false, error: 'Chunks ZIP not found or dataset failed to process.' });
    }

    const zipFileName = `chunks_${id}.zip`;
    const zipFilePath = path.resolve(__dirname, '../../uploads/zips', zipFileName);

    if (!fs.existsSync(zipFilePath)) {
      return res.status(404).json({ success: false, error: 'Chunks ZIP does not exist on disk.' });
    }

    res.download(zipFilePath, `chunks_${id}_${upload.file_name.replace('.csv', '')}.zip`);
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Delete a dataset record and its files
export const deleteDataset = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT file_name FROM dataset_uploads WHERE id = ?', [id]);
    const upload = (rows as any[])[0];

    if (!upload) {
      return res.status(404).json({ success: false, error: 'Dataset record not found.' });
    }

    // 1. Delete database record (foreign key cascade deletes errors and chunk records)
    await pool.query('DELETE FROM dataset_uploads WHERE id = ?', [id]);

    // 2. Delete files from disk asynchronously
    const cleanedFileName = `cleaned_${id}_${upload.file_name}`;
    const cleanedFilePath = path.resolve(__dirname, '../../uploads/cleaned', cleanedFileName);
    if (fs.existsSync(cleanedFilePath)) fs.unlink(cleanedFilePath, () => {});

    const zipFileName = `chunks_${id}.zip`;
    const zipFilePath = path.resolve(__dirname, '../../uploads/zips', zipFileName);
    if (fs.existsSync(zipFilePath)) fs.unlink(zipFilePath, () => {});

    const uploadChunksDir = path.resolve(__dirname, '../../uploads/chunks', `upload_${id}`);
    if (fs.existsSync(uploadChunksDir)) {
      fs.rm(uploadChunksDir, { recursive: true, force: true }, () => {});
    }

    res.json({ success: true, message: 'Dataset and all associated files deleted successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};
