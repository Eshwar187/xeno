import * as fs from 'fs';
import * as path from 'path';
import * as csv from 'fast-csv';
import { ZipArchive } from 'archiver';
import { getPool } from '../config/db';
import { TransactionValidator, TransactionRecord, RowValidationError } from './validator';

export interface ProcessResult {
  uploadId: number;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  cleanedFilePath: string;
  zipFilePath: string;
}

export class CsvProcessor {
  private uploadDir = path.resolve(__dirname, '../../uploads');
  private cleanedDir = path.join(this.uploadDir, 'cleaned');
  private chunksDir = path.join(this.uploadDir, 'chunks');
  private zipsDir = path.join(this.uploadDir, 'zips');

  constructor() {
    // Ensure all upload directories exist
    if (!fs.existsSync(this.uploadDir)) fs.mkdirSync(this.uploadDir, { recursive: true });
    if (!fs.existsSync(this.cleanedDir)) fs.mkdirSync(this.cleanedDir, { recursive: true });
    if (!fs.existsSync(this.chunksDir)) fs.mkdirSync(this.chunksDir, { recursive: true });
    if (!fs.existsSync(this.zipsDir)) fs.mkdirSync(this.zipsDir, { recursive: true });
  }

  /**
   * Processes the uploaded CSV file: validates it, splits it, and writes the output files.
   */
  async processFile(
    filePath: string,
    originalFileName: string,
    fileSize: number,
    chunkSize: number,
    sessionId?: string
  ): Promise<ProcessResult> {
    const pool = getPool();
    
    // 1. Create dataset upload record in DB
    const [uploadResult] = await pool.query(
      'INSERT INTO dataset_uploads (file_name, file_size, chunk_size, status, session_id) VALUES (?, ?, ?, ?, ?)',
      [originalFileName, fileSize, chunkSize, 'processing', sessionId || null]
    );
    const uploadId = (uploadResult as any).insertId;

    const validator = new TransactionValidator();
    await validator.loadRules(sessionId);

    const allRecords: TransactionRecord[] = [];
    const validRecords: TransactionRecord[] = [];
    let allErrors: RowValidationError[] = [];
    let headerKeys: string[] = [];

    return new Promise((resolve, reject) => {
      let rowIndex = 0; // 0 for headers, 1+ for data rows

      fs.createReadStream(filePath)
        .pipe(csv.parse({ headers: true, trim: true }))
        .on('headers', (headers) => {
          headerKeys = headers;
        })
        .on('data', (row: any) => {
          rowIndex++;
          allRecords.push(row);
          
          // Validate row
          const rowErrors = validator.validateRow(row, rowIndex);
          if (rowErrors.length > 0) {
            allErrors = allErrors.concat(rowErrors);
          } else {
            validRecords.push(row);
          }
        })
        .on('end', async () => {
          try {
            console.log(`Finished parsing CSV. Total rows: ${rowIndex}. Valid rows: ${validRecords.length}. Errors found: ${allErrors.length}`);

            // 2. Bulk Insert validation errors to DB
            if (allErrors.length > 0) {
              const errorValues = allErrors.map((err) => [
                uploadId,
                err.rowIndex,
                err.fieldName,
                err.errorMessage.substring(0, 255),
                err.originalValue ? String(err.originalValue) : '',
              ]);

              // Insert in chunks of 500 to avoid packet limit
              const batchSize = 500;
              for (let i = 0; i < errorValues.length; i += batchSize) {
                const batch = errorValues.slice(i, i + batchSize);
                await pool.query(
                  'INSERT INTO validation_errors (upload_id, row_index, field_name, error_message, original_value) VALUES ?',
                  [batch]
                );
              }
            }

            // 3. Write Cleaned CSV File
            const cleanedFileName = `cleaned_${uploadId}_${originalFileName}`;
            const cleanedFilePath = path.join(this.cleanedDir, cleanedFileName);
            
            await this.writeCsvFile(cleanedFilePath, validRecords, headerKeys);

            // 4. Split and write chunks
            const uploadChunksDir = path.join(this.chunksDir, `upload_${uploadId}`);
            if (!fs.existsSync(uploadChunksDir)) {
              fs.mkdirSync(uploadChunksDir, { recursive: true });
            }

            const chunkRecords: Array<{ name: string; path: string; count: number }> = [];
            const totalChunks = Math.ceil(allRecords.length / chunkSize);

            for (let i = 0; i < totalChunks; i++) {
              const start = i * chunkSize;
              const end = Math.min(start + chunkSize, allRecords.length);
              const chunkRows = allRecords.slice(start, end);
              
              const chunkFileName = `chunk_${i + 1}_rows_${start + 1}_${end}.csv`;
              const chunkFilePath = path.join(uploadChunksDir, chunkFileName);
              
              await this.writeCsvFile(chunkFilePath, chunkRows, headerKeys);
              
              chunkRecords.push({
                name: chunkFileName,
                path: chunkFilePath,
                count: chunkRows.length,
              });
            }

            // 5. Insert chunks metadata in DB
            if (chunkRecords.length > 0) {
              const chunkValues = chunkRecords.map((chunk) => [
                uploadId,
                chunk.name,
                `/uploads/chunks/upload_${uploadId}/${chunk.name}`, // Relative URL
                chunk.count,
              ]);
              await pool.query(
                'INSERT INTO dataset_chunks (upload_id, chunk_name, file_path, row_count) VALUES ?',
                [chunkValues]
              );
            }

            // 6. Zip the chunks folder
            const zipFileName = `chunks_${uploadId}.zip`;
            const zipFilePath = path.join(this.zipsDir, zipFileName);
            await this.zipFolder(uploadChunksDir, zipFilePath);

            // 7. Update Dataset Upload Status
            await pool.query(
              'UPDATE dataset_uploads SET total_rows = ?, valid_rows = ?, invalid_rows = ?, status = ? WHERE id = ?',
              [rowIndex, validRecords.length, rowIndex - validRecords.length, 'completed', uploadId]
            );

            // Clean up the temporary uploaded file
            if (fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }

            resolve({
              uploadId,
              totalRows: rowIndex,
              validRows: validRecords.length,
              invalidRows: rowIndex - validRecords.length,
              cleanedFilePath,
              zipFilePath,
            });
          } catch (dbError) {
            // Update status to failed
            await pool.query('UPDATE dataset_uploads SET status = ? WHERE id = ?', ['failed', uploadId]).catch(() => {});
            reject(dbError);
          }
        })
        .on('error', async (error) => {
          await pool.query('UPDATE dataset_uploads SET status = ? WHERE id = ?', ['failed', uploadId]).catch(() => {});
          reject(error);
        });
    });
  }

  /**
   * Helper to write a CSV file
   */
  private writeCsvFile(filePath: string, records: any[], headers: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(filePath);
      const csvStream = csv.format({ headers: headers.length > 0 ? headers : true, writeHeaders: true });
      
      csvStream.pipe(ws);
      
      records.forEach((rec) => {
        csvStream.write(rec);
      });
      
      csvStream.end();
      
      ws.on('finish', () => resolve());
      ws.on('error', (err) => reject(err));
    });
  }

  /**
   * Helper to Zip a folder
   */
  private zipFolder(folderPath: string, zipPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const output = fs.createWriteStream(zipPath);
      const archive = new ZipArchive({ zlib: { level: 9 } });

      output.on('close', () => resolve());
      archive.on('error', (err) => reject(err));

      archive.pipe(output);
      archive.directory(folderPath, false);
      archive.finalize();
    });
  }
}
