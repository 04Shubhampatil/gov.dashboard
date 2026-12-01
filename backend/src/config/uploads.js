const fs = require('fs');
const path = require('path');

/** Local disk storage for uploaded images (profile pictures). Swap for S3/GCS in production if needed. */
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads'));
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

module.exports = { UPLOAD_DIR };
