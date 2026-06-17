"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const init_1 = require("./db/init");
const rulesController_1 = require("./controllers/rulesController");
const datasetController_1 = require("./controllers/datasetController");
// Load environment variables
dotenv_1.default.config();
const app = (0, express_1.default)();
const port = process.env.PORT || 5000;
// Middleware
app.use((0, cors_1.default)());
app.use(express_1.default.json());
app.use(express_1.default.urlencoded({ extended: true }));
app.use('/uploads', express_1.default.static(path_1.default.resolve(__dirname, '../uploads')));
// Ensure temp upload directory exists
const tempUploadDir = path_1.default.resolve(__dirname, '../uploads/temp');
if (!fs_1.default.existsSync(tempUploadDir)) {
    fs_1.default.mkdirSync(tempUploadDir, { recursive: true });
}
// Config Multer for file upload
const storage = multer_1.default.diskStorage({
    destination: (req, file, cb) => {
        cb(null, tempUploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path_1.default.extname(file.originalname));
    },
});
const fileFilter = (req, file, cb) => {
    // Allow only CSV files
    if (path_1.default.extname(file.originalname).toLowerCase() === '.csv' || file.mimetype === 'text/csv') {
        cb(null, true);
    }
    else {
        cb(new Error('Only CSV files are allowed.'), false);
    }
};
const upload = (0, multer_1.default)({
    storage,
    fileFilter,
    limits: {
        fileSize: 100 * 1024 * 1024, // 100MB max limit
    },
});
// --- API Routes ---
// 1. Phone Rule Endpoints
app.get('/api/rules/phone', rulesController_1.getPhoneRules);
app.post('/api/rules/phone', rulesController_1.addPhoneRule);
app.put('/api/rules/phone/:id', rulesController_1.updatePhoneRule);
app.delete('/api/rules/phone/:id', rulesController_1.deletePhoneRule);
// 2. Date Rule Endpoints
app.get('/api/rules/date', rulesController_1.getDateRules);
app.post('/api/rules/date', rulesController_1.addDateRule);
app.put('/api/rules/date/:id', rulesController_1.updateDateRule);
app.delete('/api/rules/date/:id', rulesController_1.deleteDateRule);
// 3. Dataset Endpoints
app.post('/api/datasets/upload', upload.single('file'), datasetController_1.uploadDataset);
app.get('/api/datasets', datasetController_1.getUploadHistory);
app.get('/api/datasets/:id', datasetController_1.getDatasetDetails);
app.delete('/api/datasets/:id', datasetController_1.deleteDataset);
app.get('/api/datasets/download/cleaned/:id', datasetController_1.downloadCleanedDataset);
app.get('/api/datasets/download/chunks/:id', datasetController_1.downloadChunksZip);
// Health Check
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', message: 'Transaction Data Validator backend is running.' });
});
// Global Error Handler
app.use((err, req, res, next) => {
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
        await (0, init_1.initializeDatabase)();
        // Start Listening
        app.listen(port, () => {
            console.log(`=========================================`);
            console.log(`Backend server running on port ${port}`);
            console.log(`=========================================`);
        });
    }
    catch (error) {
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
