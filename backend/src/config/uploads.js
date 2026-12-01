const fs = require('fs');
const path = require('path');

/**
 * Uploaded images (profile pictures, grievance / verification / register photos, banners, places).
 *
 * The database stores only the file name (e.g. "m-3f9c….jpg"); the API serves it at /api/v1/uploads/<name>.
 *  - Local / VPS: files live in UPLOAD_DIR on disk.
 *  - Vercel (BLOB_READ_WRITE_TOKEN set): files go to Vercel Blob under "uploads/<name>" and /uploads/<name>
 *    redirects there. Vercel's own disk is temporary, so it is never used for uploads.
 */
const BLOB = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
// On Vercel without a Blob store only /tmp is writable (and temporary): uploads work but do not last.
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || (process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, '../../uploads')));
if (!BLOB) {
  try {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  } catch (e) {
    console.error(`uploads folder ${UPLOAD_DIR} not available: ${e.message}`);
  }
}
if (process.env.VERCEL && !BLOB) console.warn('BLOB_READ_WRITE_TOKEN is not set: uploaded photos are kept in /tmp and will be lost. Connect a Vercel Blob store.');

/** Public base URL of the Blob store, from BLOB_PUBLIC_BASE or the store id inside the token. */
function blobBase() {
  if (process.env.BLOB_PUBLIC_BASE) return process.env.BLOB_PUBLIC_BASE.replace(/\/$/, '');
  const m = /^vercel_blob_rw_([a-z0-9]+)_/i.exec(process.env.BLOB_READ_WRITE_TOKEN || '');
  return m ? `https://${m[1].toLowerCase()}.public.blob.vercel-storage.com` : '';
}

const safeName = (name) => (name ? path.basename(String(name)) : '');

/**
 * Multer storage engine: `nameFor(file)` gives the random file name. Sets file.filename (and file.path on disk),
 * so the routes work the same on disk and on Blob.
 */
function uploadStorage(nameFor) {
  return {
    _handleFile(req, file, cb) {
      const filename = nameFor(req, file);
      if (!BLOB) {
        const dest = path.join(UPLOAD_DIR, filename);
        const out = fs.createWriteStream(dest);
        let size = 0;
        file.stream.on('data', (c) => (size += c.length));
        file.stream.pipe(out);
        out.on('error', cb);
        out.on('finish', () => cb(null, { filename, path: dest, destination: UPLOAD_DIR, size }));
        return;
      }
      const chunks = [];
      file.stream.on('data', (c) => chunks.push(c));
      file.stream.on('error', cb);
      file.stream.on('end', async () => {
        try {
          const body = Buffer.concat(chunks);
          const { put } = require('@vercel/blob');
          await put(`uploads/${filename}`, body, { access: 'public', addRandomSuffix: false, contentType: file.mimetype, cacheControlMaxAge: 7 * 24 * 3600 });
          cb(null, { filename, size: body.length });
        } catch (e) {
          cb(e);
        }
      });
    },
    _removeFile(_req, file, cb) {
      removeUpload(file.filename).then(() => cb(null), () => cb(null));
    },
  };
}

/** Deletes an uploaded file by its stored name (missing files are ignored). */
async function removeUpload(name) {
  const n = safeName(name);
  if (!n) return;
  try {
    if (BLOB) await require('@vercel/blob').del(`${blobBase()}/uploads/${n}`);
    else await fs.promises.unlink(path.join(UPLOAD_DIR, n));
  } catch {
    // already gone
  }
}

/** Express handler for /uploads: files from disk, or a redirect to the Blob copy. */
function serveUploads(express) {
  if (!BLOB) return express.static(UPLOAD_DIR, { maxAge: '7d', index: false, dotfiles: 'deny' });
  return (req, res, next) => {
    const n = safeName(decodeURIComponent(req.path.replace(/^\//, '')));
    if (!/^[\w.-]+$/.test(n)) return next();
    res.set('Cache-Control', 'public, max-age=86400');
    res.redirect(302, `${blobBase()}/uploads/${n}`);
  };
}

module.exports = { UPLOAD_DIR, BLOB, uploadStorage, removeUpload, serveUploads, blobBase };
