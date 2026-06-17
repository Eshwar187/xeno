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
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const headers = [
    'order_id',
    'customer_id',
    'order_date',
    'total_amount',
    'phone_number',
    'country_code',
    'product_id',
    'product_name',
    'quantity',
    'unit_price',
    'category',
    'payment_id',
    'payment_mode',
    'transaction_status'
];
const generateMockData = () => {
    const rows = [];
    // Helper to push a valid row
    const addValidRow = (id, country, phone, date, mode) => {
        rows.push({
            order_id: `ORD-${1000 + id}`,
            customer_id: `CUST-${2000 + id}`,
            order_date: date,
            total_amount: (2 * 49.99).toFixed(2),
            phone_number: phone,
            country_code: country,
            product_id: `PROD-${3000 + id}`,
            product_name: `Premium Keyboard K${id}`,
            quantity: '2',
            unit_price: '49.99',
            category: 'Electronics',
            payment_id: `PAY-${4000 + id}`,
            payment_mode: mode,
            transaction_status: 'Success'
        });
    };
    // 1. Generate 120 completely valid rows to ensure we test splitting
    // Singapore (SG): 8 digits starting with 8 or 9
    // India (IN): 10 digits starting with 6-9
    // United States (US): 10 digits starting with 2-9
    for (let i = 1; i <= 40; i++) {
        addValidRow(i, 'SG', '81234567', '2026-06-16', 'Credit Card');
    }
    for (let i = 41; i <= 80; i++) {
        addValidRow(i, 'IN', '9876543210', '2026-06-15', 'UPI');
    }
    for (let i = 81; i <= 120; i++) {
        addValidRow(i, 'US', '2125550199', '12-30-2025', 'PayPal');
    }
    // 2. Generate 30 invalid rows containing specific errors
    // Row 121: Bad phone number length for Singapore (7 digits)
    rows.push({
        order_id: 'ORD-1121',
        customer_id: 'CUST-2121',
        order_date: '2026-06-16',
        total_amount: '100.00',
        phone_number: '9123456', // 7 digits (invalid)
        country_code: 'SG',
        product_id: 'PROD-3121',
        product_name: 'Wireless Mouse',
        quantity: '2',
        unit_price: '50.00',
        category: 'Electronics',
        payment_id: 'PAY-4121',
        payment_mode: 'Credit Card',
        transaction_status: 'Success'
    });
    // Row 122: Bad phone starting digit for Singapore (starts with 5)
    rows.push({
        order_id: 'ORD-1122',
        customer_id: 'CUST-2122',
        order_date: '2026-06-16',
        total_amount: '30.00',
        phone_number: '51234567', // Starts with 5 (invalid)
        country_code: 'SG',
        product_id: 'PROD-3122',
        product_name: 'HDMI Cable',
        quantity: '1',
        unit_price: '30.00',
        category: 'Accessories',
        payment_id: 'PAY-4122',
        payment_mode: 'UPI',
        transaction_status: 'Success'
    });
    // Row 123: Bad phone length for India (9 digits)
    rows.push({
        order_id: 'ORD-1123',
        customer_id: 'CUST-2123',
        order_date: '2026-06-15',
        total_amount: '150.00',
        phone_number: '987654321', // 9 digits (invalid)
        country_code: 'IN',
        product_id: 'PROD-3123',
        product_name: 'USB-C Hub',
        quantity: '3',
        unit_price: '50.00',
        category: 'Electronics',
        payment_id: 'PAY-4123',
        payment_mode: 'UPI',
        transaction_status: 'Success'
    });
    // Row 124: Invalid date format (DD-MM-YYYY, only slashes / or dashes with MM-DD-YYYY are seeded)
    rows.push({
        order_id: 'ORD-1124',
        customer_id: 'CUST-2124',
        order_date: '31-12-2025', // DD-MM-YYYY is not in seeded date formats
        total_amount: '20.00',
        phone_number: '9876543210',
        country_code: 'IN',
        product_id: 'PROD-3124',
        product_name: 'Mousepad',
        quantity: '1',
        unit_price: '20.00',
        category: 'Accessories',
        payment_id: 'PAY-4124',
        payment_mode: 'Bank Transfer',
        transaction_status: 'Pending'
    });
    // Row 125: Non-existent date (February 30th)
    rows.push({
        order_id: 'ORD-1125',
        customer_id: 'CUST-2125',
        order_date: '2026-02-30', // Feb 30 does not exist
        total_amount: '120.00',
        phone_number: '87654321',
        country_code: 'SG',
        product_id: 'PROD-3125',
        product_name: 'Laptop Sleeve',
        quantity: '4',
        unit_price: '30.00',
        category: 'Accessories',
        payment_id: 'PAY-4125',
        payment_mode: 'Credit Card',
        transaction_status: 'Success'
    });
    // Row 126: Mathematical integrity mismatch (2 * 40.00 = 80.00, but total is 90.00)
    rows.push({
        order_id: 'ORD-1126',
        customer_id: 'CUST-2126',
        order_date: '2026-06-16',
        total_amount: '90.00', // Should be 80.00 (invalid math)
        phone_number: '87654321',
        country_code: 'SG',
        product_id: 'PROD-3126',
        product_name: 'Base Charger',
        quantity: '2',
        unit_price: '40.00',
        category: 'Electronics',
        payment_id: 'PAY-4126',
        payment_mode: 'PayPal',
        transaction_status: 'Success'
    });
    // Row 127: Invalid Payment Mode (Bitcoin is not in allowed payment modes)
    rows.push({
        order_id: 'ORD-1127',
        customer_id: 'CUST-2127',
        order_date: '2026-06-16',
        total_amount: '150.00',
        phone_number: '9876543210',
        country_code: 'IN',
        product_id: 'PROD-3127',
        product_name: 'Standing Desk',
        quantity: '1',
        unit_price: '150.00',
        category: 'Furniture',
        payment_id: 'PAY-4127',
        payment_mode: 'Bitcoin', // Invalid
        transaction_status: 'Success'
    });
    // Row 128: Invalid Transaction Status (Refused is not allowed)
    rows.push({
        order_id: 'ORD-1128',
        customer_id: 'CUST-2128',
        order_date: '2026-06-16',
        total_amount: '15.00',
        phone_number: '87654321',
        country_code: 'SG',
        product_id: 'PROD-3128',
        product_name: 'Stylus Pen',
        quantity: '1',
        unit_price: '15.00',
        category: 'Accessories',
        payment_id: 'PAY-4128',
        payment_mode: 'Credit Card',
        transaction_status: 'Refused' // Invalid
    });
    // Row 129: Missing Order ID (Required)
    rows.push({
        order_id: '', // Empty
        customer_id: 'CUST-2129',
        order_date: '2026-06-16',
        total_amount: '50.00',
        phone_number: '87654321',
        country_code: 'SG',
        product_id: 'PROD-3129',
        product_name: 'Adapter',
        quantity: '1',
        unit_price: '50.00',
        category: 'Electronics',
        payment_id: 'PAY-4129',
        payment_mode: 'Credit Card',
        transaction_status: 'Success'
    });
    // Row 130: Multiple errors (Wrong order_id format, invalid phone, math error)
    rows.push({
        order_id: 'BAD_ID_130', // Bad format
        customer_id: 'CUST-2130',
        order_date: '2026-06-16',
        total_amount: '500.00', // Should be 200.00 (bad math)
        phone_number: '12345', // Too short (bad phone)
        country_code: 'IN',
        product_id: 'PROD-3130',
        product_name: 'Monitor Stand',
        quantity: '2',
        unit_price: '100.00',
        category: 'Furniture',
        payment_id: 'PAY-4130',
        payment_mode: 'Bank Transfer',
        transaction_status: 'Success'
    });
    // Let's add 20 more valid ones to have a total of 150 rows
    for (let i = 131; i <= 150; i++) {
        addValidRow(i, 'US', '3125550210', '2026-06-16', 'PayPal');
    }
    return rows;
};
const writeMockCSV = () => {
    const rows = generateMockData();
    const csvContent = [
        headers.join(','),
        ...rows.map((row) => headers.map((header) => {
            let val = row[header];
            // Wrap in quotes if it contains commas
            if (val.includes(',')) {
                val = `"${val}"`;
            }
            return val;
        }).join(','))
    ].join('\n');
    const outputPath = path.resolve(__dirname, '../../mock_transactions.csv');
    fs.writeFileSync(outputPath, csvContent, 'utf8');
    console.log(`Mock dataset generated successfully at: ${outputPath}`);
    console.log(`Total rows written: ${rows.length}`);
};
writeMockCSV();
