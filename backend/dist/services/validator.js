"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionValidator = void 0;
const db_1 = require("../config/db");
class TransactionValidator {
    phoneRules = new Map();
    dateRules = [];
    allowedPaymentModes = new Set(['credit card', 'paypal', 'upi', 'bank transfer']);
    allowedStatuses = new Set(['success', 'pending', 'failed']);
    /**
     * Initialize rules by loading them from the database
     */
    async loadRules(sessionId) {
        const pool = (0, db_1.getPool)();
        if (sessionId) {
            await (0, db_1.ensureSessionRules)(pool, sessionId);
        }
        // Load active phone rules
        let phoneQuery = 'SELECT country_code, country_name, phone_length, regex_pattern FROM validation_rules_phone WHERE is_active = 1';
        const phoneParams = [];
        if (sessionId) {
            phoneQuery += ' AND session_id = ?';
            phoneParams.push(sessionId);
        }
        else {
            phoneQuery += ' AND session_id IS NULL';
        }
        const [phoneRows] = await pool.query(phoneQuery, phoneParams);
        this.phoneRules.clear();
        phoneRows.forEach((row) => {
            this.phoneRules.set(row.country_code.toUpperCase(), {
                country_code: row.country_code,
                country_name: row.country_name,
                phone_length: parseInt(row.phone_length),
                regex_pattern: row.regex_pattern,
            });
        });
        // Load active date rules
        let dateQuery = 'SELECT format_name, regex_pattern, js_format FROM validation_rules_date WHERE is_active = 1';
        const dateParams = [];
        if (sessionId) {
            dateQuery += ' AND session_id = ?';
            dateParams.push(sessionId);
        }
        else {
            dateQuery += ' AND session_id IS NULL';
        }
        const [dateRows] = await pool.query(dateQuery, dateParams);
        this.dateRules = dateRows;
        console.log(`Validator loaded: ${this.phoneRules.size} phone rules, ${this.dateRules.length} date rules for session: ${sessionId || 'global'}.`);
    }
    /**
     * Validates a single transaction record (1-indexed row index)
     */
    validateRow(row, rowIndex) {
        const errors = [];
        // Helper to check required fields
        const checkRequired = (field, displayName) => {
            const val = row[field];
            if (val === undefined || val === null || val.trim() === '') {
                errors.push({
                    rowIndex,
                    fieldName: String(field),
                    errorMessage: `${displayName} is required.`,
                    originalValue: val || '',
                });
                return false;
            }
            return true;
        };
        // 1. Check required fields across the CSV structure
        const requiredFields = [
            { field: 'order_id', label: 'Order ID' },
            { field: 'customer_id', label: 'Customer ID' },
            { field: 'order_date', label: 'Order Date' },
            { field: 'total_amount', label: 'Total Amount' },
            { field: 'phone_number', label: 'Phone Number' },
            { field: 'country_code', label: 'Country Code' },
            { field: 'product_id', label: 'Product ID' },
            { field: 'product_name', label: 'Product Name' },
            { field: 'quantity', label: 'Quantity' },
            { field: 'unit_price', label: 'Unit Price' },
            { field: 'category', label: 'Category' },
            { field: 'payment_id', label: 'Payment ID' },
            { field: 'payment_mode', label: 'Payment Mode' },
            { field: 'transaction_status', label: 'Transaction Status' },
        ];
        let hasMissingRequired = false;
        for (const item of requiredFields) {
            if (!checkRequired(item.field, item.label)) {
                hasMissingRequired = true;
            }
        }
        // If there are missing fields, validate what we have, but stop early if format is totally wrong
        const order_id = row.order_id?.trim() || '';
        const customer_id = row.customer_id?.trim() || '';
        const product_id = row.product_id?.trim() || '';
        const payment_id = row.payment_id?.trim() || '';
        const phone_number = row.phone_number?.trim() || '';
        const country_code = row.country_code?.trim().toUpperCase() || '';
        const order_date = row.order_date?.trim() || '';
        const total_amount_str = row.total_amount?.trim() || '';
        const quantity_str = row.quantity?.trim() || '';
        const unit_price_str = row.unit_price?.trim() || '';
        const payment_mode = row.payment_mode?.trim().toLowerCase() || '';
        const transaction_status = row.transaction_status?.trim().toLowerCase() || '';
        // 2. Format checks (IDs)
        if (order_id && !/^ORD-\d+$/i.test(order_id)) {
            errors.push({
                rowIndex,
                fieldName: 'order_id',
                errorMessage: 'Order ID must match format ORD-XXXX (e.g. ORD-1001).',
                originalValue: order_id,
            });
        }
        if (customer_id && !/^CUST-\d+$/i.test(customer_id)) {
            errors.push({
                rowIndex,
                fieldName: 'customer_id',
                errorMessage: 'Customer ID must match format CUST-XXXX (e.g. CUST-1001).',
                originalValue: customer_id,
            });
        }
        if (product_id && !/^PROD-\d+$/i.test(product_id)) {
            errors.push({
                rowIndex,
                fieldName: 'product_id',
                errorMessage: 'Product ID must match format PROD-XXXX (e.g. PROD-1001).',
                originalValue: product_id,
            });
        }
        if (payment_id && !/^PAY-\d+$/i.test(payment_id)) {
            errors.push({
                rowIndex,
                fieldName: 'payment_id',
                errorMessage: 'Payment ID must match format PAY-XXXX (e.g. PAY-1001).',
                originalValue: payment_id,
            });
        }
        // 3. Payment Mode & Status Enum checks
        if (payment_mode && !this.allowedPaymentModes.has(payment_mode)) {
            errors.push({
                rowIndex,
                fieldName: 'payment_mode',
                errorMessage: 'Invalid payment mode. Must be one of: Credit Card, PayPal, UPI, Bank Transfer.',
                originalValue: row.payment_mode || '',
            });
        }
        if (transaction_status && !this.allowedStatuses.has(transaction_status)) {
            errors.push({
                rowIndex,
                fieldName: 'transaction_status',
                errorMessage: 'Invalid status. Must be one of: Success, Pending, Failed.',
                originalValue: row.transaction_status || '',
            });
        }
        // 4. Phone Validation based on Country Code
        if (phone_number && country_code) {
            const rule = this.phoneRules.get(country_code);
            if (!rule) {
                errors.push({
                    rowIndex,
                    fieldName: 'country_code',
                    errorMessage: `Unsupported country code "${country_code}". Add rules in settings.`,
                    originalValue: country_code,
                });
            }
            else {
                // Remove any non-digit characters for checking length, but let's assume raw string check
                // E.g. spaces/dashes. Let's strip spaces/dashes for phone validation
                const cleanPhone = phone_number.replace(/[\s-+]/g, '');
                // Match regex
                const regex = new RegExp(rule.regex_pattern);
                if (!regex.test(cleanPhone)) {
                    errors.push({
                        rowIndex,
                        fieldName: 'phone_number',
                        errorMessage: `Invalid phone format for ${rule.country_name} (${country_code}). Expected ${rule.phone_length} digits and specific pattern.`,
                        originalValue: phone_number,
                    });
                }
            }
        }
        // 5. Date Validation
        if (order_date) {
            let dateIsValid = false;
            let matchedFormat = '';
            for (const rule of this.dateRules) {
                const regex = new RegExp(rule.regex_pattern);
                if (regex.test(order_date)) {
                    // Check calendar validity
                    if (this.isValidCalendarDate(order_date, rule.format_name)) {
                        dateIsValid = true;
                        matchedFormat = rule.format_name;
                        break;
                    }
                }
            }
            if (!dateIsValid) {
                const formatsList = this.dateRules.map((r) => r.format_name).join(', ');
                errors.push({
                    rowIndex,
                    fieldName: 'order_date',
                    errorMessage: `Invalid date format or non-existent calendar date. Allowed formats: [${formatsList}].`,
                    originalValue: order_date,
                });
            }
        }
        // 6. Numeric and Mathematical Integrity checks
        let quantity = NaN;
        let unitPrice = NaN;
        let totalAmount = NaN;
        if (quantity_str) {
            quantity = Number(quantity_str);
            if (isNaN(quantity) || !Number.isInteger(quantity) || quantity <= 0) {
                errors.push({
                    rowIndex,
                    fieldName: 'quantity',
                    errorMessage: 'Quantity must be a positive integer.',
                    originalValue: quantity_str,
                });
            }
        }
        if (unit_price_str) {
            unitPrice = Number(unit_price_str);
            if (isNaN(unitPrice) || unitPrice < 0) {
                errors.push({
                    rowIndex,
                    fieldName: 'unit_price',
                    errorMessage: 'Unit Price must be a non-negative decimal number.',
                    originalValue: unit_price_str,
                });
            }
        }
        if (total_amount_str) {
            totalAmount = Number(total_amount_str);
            if (isNaN(totalAmount) || totalAmount < 0) {
                errors.push({
                    rowIndex,
                    fieldName: 'total_amount',
                    errorMessage: 'Total Amount must be a non-negative decimal number.',
                    originalValue: total_amount_str,
                });
            }
        }
        // Cross-field math validation: quantity * unit_price === total_amount
        if (!isNaN(quantity) && !isNaN(unitPrice) && !isNaN(totalAmount) && quantity > 0 && unitPrice >= 0 && totalAmount >= 0) {
            const expectedTotal = quantity * unitPrice;
            // Use epsilon-like tolerance for floating point precision checks
            const difference = Math.abs(expectedTotal - totalAmount);
            if (difference > 0.02) {
                errors.push({
                    rowIndex,
                    fieldName: 'total_amount',
                    errorMessage: `Mathematical integrity mismatch. Quantity (${quantity}) * Unit Price (${unitPrice}) = ${expectedTotal.toFixed(2)}, but Total Amount was ${totalAmount.toFixed(2)}.`,
                    originalValue: total_amount_str,
                });
            }
        }
        return errors;
    }
    /**
     * Validates if a calendar date is actually valid (e.g., February 30 is invalid)
     */
    isValidCalendarDate(dateStr, format) {
        try {
            let year = 0;
            let month = 0; // 1-12
            let day = 0;
            if (format === 'YYYY-MM-DD') {
                const parts = dateStr.split('-');
                year = parseInt(parts[0], 10);
                month = parseInt(parts[1], 10);
                day = parseInt(parts[2], 10);
            }
            else if (format === 'DD/MM/YYYY') {
                const parts = dateStr.split('/');
                year = parseInt(parts[2], 10);
                month = parseInt(parts[1], 10);
                day = parseInt(parts[0], 10);
            }
            else if (format === 'MM-DD-YYYY') {
                const parts = dateStr.split('-');
                year = parseInt(parts[2], 10);
                month = parseInt(parts[0], 10);
                day = parseInt(parts[1], 10);
            }
            else if (format === 'DD-MM-YYYY') {
                const parts = dateStr.split('-');
                year = parseInt(parts[2], 10);
                month = parseInt(parts[1], 10);
                day = parseInt(parts[0], 10);
            }
            else if (format === 'YYYY-MM-DD HH:mm:ss') {
                const dateTimeParts = dateStr.split(' ');
                const dateParts = dateTimeParts[0].split('-');
                year = parseInt(dateParts[0], 10);
                month = parseInt(dateParts[1], 10);
                day = parseInt(dateParts[2], 10);
                const timeParts = dateTimeParts[1].split(':');
                const h = parseInt(timeParts[0], 10);
                const m = parseInt(timeParts[1], 10);
                const s = parseInt(timeParts[2], 10);
                if (h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59) {
                    return false;
                }
            }
            else {
                return false;
            }
            if (month < 1 || month > 12)
                return false;
            if (day < 1 || day > 31)
                return false;
            // Month specific bounds
            const monthLengths = [31, this.isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
            return day <= monthLengths[month - 1];
        }
        catch {
            return false;
        }
    }
    isLeapYear(year) {
        return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    }
}
exports.TransactionValidator = TransactionValidator;
