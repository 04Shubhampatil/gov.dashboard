/**
 * One-off: copies every file in the local uploads folder to Vercel Blob as "uploads/<name>", so photos uploaded
 * before the move keep working (the database stores only the names).
 *
 *   BLOB_READ_WRITE_TOKEN=... node src/scripts/uploadsToBlob.js          → dry run
 *   BLOB_READ_WRITE_TOKEN=... node src/scripts/uploadsToBlob.js --go     → upload (files already there are skipped)
 */
const fs = require('fs');
const path = require('path');

const GO = process.argv.includes('--go');
const DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads'));
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

(async () => {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('Set BLOB_READ_WRITE_TOKEN (Vercel → Storage → your Blob store → .env.local)');
  const { put, head } = require('@vercel/blob');
  const files = fs.readdirSync(DIR).filter((f) => TYPES[path.extname(f).toLowerCase()]);
  console.log(`${files.length} files in ${DIR}`);
  if (!GO) return console.log('DRY RUN — pass --go to upload');
  let up = 0;
  let skip = 0;
  for (const f of files) {
    try {
      await head(`uploads/${f}`);
      skip++;
      continue;
    } catch {
      // not there yet
    }
    await put(`uploads/${f}`, fs.readFileSync(path.join(DIR, f)), { access: 'public', addRandomSuffix: false, contentType: TYPES[path.extname(f).toLowerCase()], cacheControlMaxAge: 7 * 24 * 3600 });
    up++;
  }
  console.log(`uploaded ${up}, already there ${skip}`);
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exitCode = 1;
});
