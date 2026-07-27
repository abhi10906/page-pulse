const express = require('express');
const path = require('path');
const { auditUrl, AuditError } = require('./audit');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// Maps our internal error codes to sensible HTTP statuses.
const ERROR_STATUS_MAP = {
  INVALID_URL: 400,
  NOT_HTML: 422,
  TIMEOUT: 504,
  UNREACHABLE: 502,
  FETCH_FAILED: 502,
};

app.post('/api/audit', async (req, res) => {
  const { url } = req.body || {};

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'INVALID_URL', message: 'Request body must include a "url" string.' });
  }

  try {
    const report = await auditUrl(url);
    return res.status(200).json(report);
  } catch (err) {
    if (err instanceof AuditError) {
      const status = ERROR_STATUS_MAP[err.code] || 500;
      return res.status(status).json({ error: err.code, message: err.message });
    }
    // Anything unexpected — never let it crash the process or leak internals.
    console.error('Unexpected error in /api/audit:', err);
    return res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Something went wrong auditing that URL.' });
  }
});

app.get('/health', (_req, res) => res.status(200).json({ ok: true }));

const PORT = process.env.PORT || 3000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Page Pulse running on http://localhost:${PORT}`);
  });
}

module.exports = app;
