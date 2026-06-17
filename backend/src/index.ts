import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { initializeDatabase } from './db/init';
import {
  getPhoneRules,
  addPhoneRule,
  updatePhoneRule,
  deletePhoneRule,
  getDateRules,
  addDateRule,
  updateDateRule,
  deleteDateRule,
} from './controllers/rulesController';
import {
  uploadDataset,
  getUploadHistory,
  getDatasetDetails,
  downloadCleanedDataset,
  downloadChunksZip,
  deleteDataset,
} from './controllers/datasetController';

// Load environment variables
dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.resolve(__dirname, '../uploads')));

// Ensure temp upload directory exists
const tempUploadDir = path.resolve(__dirname, '../uploads/temp');
if (!fs.existsSync(tempUploadDir)) {
  fs.mkdirSync(tempUploadDir, { recursive: true });
}

// Config Multer for file upload
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, tempUploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  },
});

const fileFilter = (req: any, file: any, cb: any) => {
  // Allow only CSV files
  if (path.extname(file.originalname).toLowerCase() === '.csv' || file.mimetype === 'text/csv') {
    cb(null, true);
  } else {
    cb(new Error('Only CSV files are allowed.'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB max limit
  },
});

// --- API Routes ---

// 1. Phone Rule Endpoints
app.get('/api/rules/phone', getPhoneRules);
app.post('/api/rules/phone', addPhoneRule);
app.put('/api/rules/phone/:id', updatePhoneRule);
app.delete('/api/rules/phone/:id', deletePhoneRule);

// 2. Date Rule Endpoints
app.get('/api/rules/date', getDateRules);
app.post('/api/rules/date', addDateRule);
app.put('/api/rules/date/:id', updateDateRule);
app.delete('/api/rules/date/:id', deleteDateRule);

// 3. Dataset Endpoints
app.post('/api/datasets/upload', upload.single('file'), uploadDataset);
app.get('/api/datasets', getUploadHistory);
app.get('/api/datasets/:id', getDatasetDetails);
app.delete('/api/datasets/:id', deleteDataset);
app.get('/api/datasets/download/cleaned/:id', downloadCleanedDataset);
app.get('/api/datasets/download/chunks/:id', downloadChunksZip);

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Transaction Data Validator backend is running.' });
});

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Express Global Error:', err.message);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Error',
  });
});

// Bootstrapping function
const startServer = async () => {
  try {
    // Initialize Database
    await initializeDatabase();
    
    // Start Listening
    app.listen(port, () => {
      console.log(`=========================================`);
      console.log(`Backend server running on port ${port}`);
      console.log(`=========================================`);
    });
  } catch (error: any) {
    console.error('Failed to initialize database. Server cannot start.');
    console.error('Check database connection configuration or password in backend/.env.');
    
    // Still start Express but with error status, allowing the frontend to see database errors
    app.listen(port, () => {
      console.log(`========================================================`);
      console.log(`Backend running in DEGREDATED MODE on port ${port}`);
      console.log(`Warning: Database connection failed. Configure .env and restart.`);
      console.log(`========================================================`);
    });
  }
};

startServer();
