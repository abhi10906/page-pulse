const axios = require('axios');
const cheerio = require('cheerio');

const FETCH_TIMEOUT_MS = 8000; // enough for slow sites, not so long the user gives up waiting
const MAX_REDIRECTS = 5;

/**
 * Custom error class so the route layer can map failures to the right
 * HTTP status + message without string-matching error text.
 */
class AuditError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AuditError';
    this.code = code; // 'INVALID_URL' | 'TIMEOUT' | 'NOT_HTML' | 'FETCH_FAILED' | 'UNREACHABLE'
  }
}

/**
 * Validates the URL is well-formed and http/https only.
 * Design decision: reject anything that isn't http/https up front
 * (file://, ftp://, javascript: etc.) rather than letting axios attempt it.
 */
function validateUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AuditError('INVALID_URL', `"${rawUrl}" is not a valid URL.`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AuditError('INVALID_URL', `Only http:// and https:// URLs are supported.`);
  }
  return parsed.toString();
}

/**
 * Counts words in the visible body text. We strip script/style tags first
 * so JS/CSS content doesn't inflate the count.
 */
function countWords($) {
  const bodyText = $('body').clone().find('script, style, noscript').remove().end().text();
  const words = bodyText
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  return words.length;
}

/**
 * Counts <img> tags with no alt attribute, or an empty/whitespace-only alt.
 * Note: alt="" is technically valid for decorative images, but for an SEO/
 * accessibility audit tool we still flag it as "missing" since that's the
 * more useful default for a content editor to review.
 */
function countImagesMissingAlt($) {
  let missing = 0;
  $('img').each((_, el) => {
    const alt = $(el).attr('alt');
    if (alt === undefined || alt.trim() === '') missing += 1;
  });
  return missing;
}

/**
 * Fetches a URL and returns the full audit report.
 * Throws AuditError for any failure case; never throws a raw/unhandled error.
 */
async function auditUrl(rawUrl) {
  const url = validateUrl(rawUrl);

  const start = Date.now();
  let response;
  try {
    response = await axios.get(url, {
      timeout: FETCH_TIMEOUT_MS,
      maxRedirects: MAX_REDIRECTS,
      responseType: 'text',
      validateStatus: () => true, // we want to report 404/500 etc, not throw on them
      headers: {
        'User-Agent': 'PagePulse/1.0 (+https://digitalheroesco.com) Digital Heroes Training Task',
      },
    });
  } catch (err) {
    if (err.code === 'ECONNABORTED') {
      throw new AuditError('TIMEOUT', `The request to ${url} timed out after ${FETCH_TIMEOUT_MS / 1000}s.`);
    }
    if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
      throw new AuditError('UNREACHABLE', `Could not resolve host for ${url}. Check the domain is correct.`);
    }
    if (err.code === 'ECONNREFUSED') {
      throw new AuditError('UNREACHABLE', `Connection refused by ${url}.`);
    }
    throw new AuditError('FETCH_FAILED', `Failed to fetch ${url}: ${err.message}`);
  }
  const responseTimeMs = Date.now() - start;

  const contentType = String(response.headers['content-type'] || '');
  if (!contentType.includes('text/html')) {
    throw new AuditError(
      'NOT_HTML',
      `Expected an HTML page but got content-type "${contentType || 'unknown'}".`
    );
  }

  const $ = cheerio.load(response.data);

  const report = {
    url,
    httpStatus: response.status,
    responseTimeMs,
    title: $('title').first().text().trim() || null,
    metaDescription: $('meta[name="description"]').attr('content')?.trim() || null,
    h1Count: $('h1').length,
    imagesMissingAlt: countImagesMissingAlt($),
    totalImages: $('img').length,
    wordCount: countWords($),
    fetchedAt: new Date().toISOString(),
  };

  return report;
}

module.exports = { auditUrl, AuditError, countWords, countImagesMissingAlt, validateUrl };
