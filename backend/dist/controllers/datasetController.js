"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteDataset = exports.downloadChunksZip = exports.downloadCleanedDataset = exports.getDatasetDetails = exports.getUploadHistory = exports.uploadDataset = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const db_1 = require("../config/db");
const csvProcessor_1 = require("../services/csvProcessor");
const csvProcessor = new csvProcessor_1.CsvProcessor();
// Upload a dataset
const uploadDataset = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, error: 'No file uploaded.' });
    }
    const chunkSize = parseInt(req.body.chunkSize || '100');
    if (isNaN(chunkSize) || chunkSize <= 0) {
        return res.status(400).json({ success: false, error: 'Chunk size must be a positive integer.' });
    }
    const sessionId = req.body.sessionId || null;
    try {
        const result = await csvProcessor.processFile(req.file.path, req.file.originalname, req.file.size, chunkSize, sessionId);
        res.status(200).json({ success: true, data: result });
    }
    catch (error) {
        console.error('File processing failed:', error);
        // Remove the temp file if it exists
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        res.status(500).json({ success: false, error: `Processing failed: ${error.message}` });
    }
};
exports.uploadDataset = uploadDataset;
// Get list of uploads (history)
const getUploadHistory = async (req, res) => {
    const sessionId = req.query.sessionId;
    try {
        const pool = (0, db_1.getPool)();
        let query = 'SELECT id, file_name, file_size, total_rows, valid_rows, invalid_rows, chunk_size, status, created_at FROM dataset_uploads';
        const params = [];
        if (sessionId) {
            query += ' WHERE session_id = ?';
            params.push(sessionId);
        }
        query += ' ORDER BY created_at DESC';
        const [rows] = await pool.query(query, params);
        res.json({ success: true, data: rows });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.getUploadHistory = getUploadHistory;
// Get details of a single dataset (metrics + paginated error logs)
const getDatasetDetails = async (req, res) => {
    const { id } = req.params;
    const page = parseInt(req.query.page || '1');
    const limit = parseInt(req.query.limit || '50');
    const offset = (page - 1) * limit;
    try {
        const pool = (0, db_1.getPool)();
        // 1. Get upload metadata
        const [uploads] = await pool.query('SELECT * FROM dataset_uploads WHERE id = ?', [id]);
        const upload = uploads[0];
        if (!upload) {
            return res.status(404).json({ success: false, error: 'Dataset upload record not found.' });
        }
        // 2. Get error logs (paginated)
        const [errors] = await pool.query('SELECT id, row_index, field_name, error_message, original_value FROM validation_errors WHERE upload_id = ? ORDER BY row_index ASC, id ASC LIMIT ? OFFSET ?', [id, limit, offset]);
        // 3. Get total error count for pagination
        const [countResult] = await pool.query('SELECT COUNT(*) as total FROM validation_errors WHERE upload_id = ?', [id]);
        const totalErrors = countResult[0].total;
        // 4. Get chunks
        const [chunks] = await pool.query('SELECT id, chunk_name, file_path, row_count, created_at FROM dataset_chunks WHERE upload_id = ? ORDER BY id ASC', [id]);
        // 5. Get distribution of errors by field for charting
        const [chartRows] = await pool.query('SELECT field_name, COUNT(*) as count FROM validation_errors WHERE upload_id = ? GROUP BY field_name ORDER BY count DESC', [id]);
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
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.getDatasetDetails = getDatasetDetails;
// Download cleaned dataset
const downloadCleanedDataset = async (req, res) => {
    const { id } = req.params;
    try {
        const pool = (0, db_1.getPool)();
        const [rows] = await pool.query('SELECT file_name, status FROM dataset_uploads WHERE id = ?', [id]);
        const upload = rows[0];
        if (!upload || upload.status !== 'completed') {
            return res.status(404).json({ success: false, error: 'Cleaned file not found or dataset failed to process.' });
        }
        const cleanedFileName = `cleaned_${id}_${upload.file_name}`;
        const cleanedFilePath = path.resolve(__dirname, '../../uploads/cleaned', cleanedFileName);
        if (!fs.existsSync(cleanedFilePath)) {
            return res.status(404).json({ success: false, error: 'Cleaned file does not exist on disk.' });
        }
        res.download(cleanedFilePath, cleanedFileName);
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.downloadCleanedDataset = downloadCleanedDataset;
// Download ZIP of all chunks
const downloadChunksZip = async (req, res) => {
    const { id } = req.params;
    try {
        const pool = (0, db_1.getPool)();
        const [rows] = await pool.query('SELECT file_name, status FROM dataset_uploads WHERE id = ?', [id]);
        const upload = rows[0];
        if (!upload || upload.status !== 'completed') {
            return res.status(404).json({ success: false, error: 'Chunks ZIP not found or dataset failed to process.' });
        }
        const zipFileName = `chunks_${id}.zip`;
        const zipFilePath = path.resolve(__dirname, '../../uploads/zips', zipFileName);
        if (!fs.existsSync(zipFilePath)) {
            return res.status(404).json({ success: false, error: 'Chunks ZIP does not exist on disk.' });
        }
        res.download(zipFilePath, `chunks_${id}_${upload.file_name.replace('.csv', '')}.zip`);
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.downloadChunksZip = downloadChunksZip;
// Delete a dataset record and its files
const deleteDataset = async (req, res) => {
    const { id } = req.params;
    try {
        const pool = (0, db_1.getPool)();
        const [rows] = await pool.query('SELECT file_name FROM dataset_uploads WHERE id = ?', [id]);
        const upload = rows[0];
        if (!upload) {
            return res.status(404).json({ success: false, error: 'Dataset record not found.' });
        }
        // 1. Delete database record (foreign key cascade deletes errors and chunk records)
        await pool.query('DELETE FROM dataset_uploads WHERE id = ?', [id]);
        // 2. Delete files from disk asynchronously
        const cleanedFileName = `cleaned_${id}_${upload.file_name}`;
        const cleanedFilePath = path.resolve(__dirname, '../../uploads/cleaned', cleanedFileName);
        if (fs.existsSync(cleanedFilePath))
            fs.unlink(cleanedFilePath, () => { });
        const zipFileName = `chunks_${id}.zip`;
        const zipFilePath = path.resolve(__dirname, '../../uploads/zips', zipFileName);
        if (fs.existsSync(zipFilePath))
            fs.unlink(zipFilePath, () => { });
        const uploadChunksDir = path.resolve(__dirname, '../../uploads/chunks', `upload_${id}`);
        if (fs.existsSync(uploadChunksDir)) {
            fs.rm(uploadChunksDir, { recursive: true, force: true }, () => { });
        }
        res.json({ success: true, message: 'Dataset and all associated files deleted successfully.' });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.deleteDataset = deleteDataset;
