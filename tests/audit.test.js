const cheerio = require('cheerio');
const nock = require('nock');
const { auditUrl, AuditError, countWords, countImagesMissingAlt, validateUrl } = require('../src/audit');

describe('validateUrl', () => {
  test('accepts well-formed http/https URLs', () => {
    expect(validateUrl('https://example.com')).toBe('https://example.com/');
    expect(validateUrl('http://example.com/page')).toBe('http://example.com/page');
  });

  test('rejects malformed URLs', () => {
    expect(() => validateUrl('not-a-url')).toThrow(AuditError);
    expect(() => validateUrl('')).toThrow(AuditError);
  });

  test('rejects non-http protocols', () => {
    expect(() => validateUrl('ftp://example.com')).toThrow(AuditError);
    expect(() => validateUrl('javascript:alert(1)')).toThrow(AuditError);
  });
});

describe('countWords', () => {
  test('counts words in body text only, ignoring script/style', () => {
    const $ = cheerio.load(`
      <html><body>
        <script>var x = 1; function ignored() {}</script>
        <style>.a { color: red; }</style>
        <p>Hello world this is a test</p>
      </body></html>
    `);
    expect(countWords($)).toBe(6);
  });

  test('returns 0 for empty body', () => {
    const $ = cheerio.load('<html><body></body></html>');
    expect(countWords($)).toBe(0);
  });
});

describe('countImagesMissingAlt', () => {
  test('flags images with no alt attribute and empty alt', () => {
    const $ = cheerio.load(`
      <html><body>
        <img src="a.jpg" alt="described">
        <img src="b.jpg">
        <img src="c.jpg" alt="">
        <img src="d.jpg" alt="   ">
      </body></html>
    `);
    expect(countImagesMissingAlt($)).toBe(3);
  });

  test('returns 0 when there are no images', () => {
    const $ = cheerio.load('<html><body><p>no images here</p></body></html>');
    expect(countImagesMissingAlt($)).toBe(0);
  });
});

describe('auditUrl (happy path, mocked network)', () => {
  afterEach(() => nock.cleanAll());

  test('returns a full report for a valid HTML page', async () => {
    const html = `
      <html><head>
        <title>My Page</title>
        <meta name="description" content="A great page.">
      </head><body>
        <h1>Heading One</h1>
        <img src="x.jpg" alt="ok">
        <img src="y.jpg">
        <p>Some sample text content for word counting.</p>
      </body></html>
    `;
    nock('https://mocked-site.test')
      .get('/')
      .reply(200, html, { 'content-type': 'text/html' });

    const report = await auditUrl('https://mocked-site.test/');

    expect(report.httpStatus).toBe(200);
    expect(report.title).toBe('My Page');
    expect(report.metaDescription).toBe('A great page.');
    expect(report.h1Count).toBe(1);
    expect(report.imagesMissingAlt).toBe(1);
    expect(report.totalImages).toBe(2);
    expect(report.wordCount).toBeGreaterThan(0);
    expect(typeof report.responseTimeMs).toBe('number');
  });
});

describe('auditUrl (failure cases, mocked network)', () => {
  afterEach(() => nock.cleanAll());

  test('throws INVALID_URL for a malformed URL', async () => {
    await expect(auditUrl('not-a-url')).rejects.toMatchObject({ code: 'INVALID_URL' });
  });

  test('throws NOT_HTML when the response is not an HTML content-type', async () => {
    nock('https://mocked-site.test')
      .get('/data.json')
      .reply(200, { hello: 'world' }, { 'content-type': 'application/json' });

    await expect(auditUrl('https://mocked-site.test/data.json')).rejects.toMatchObject({
      code: 'NOT_HTML',
    });
  });

  test('throws TIMEOUT when the request takes too long', async () => {
    nock('https://mocked-site.test')
      .get('/slow')
      .delay(20000) // longer than FETCH_TIMEOUT_MS
      .reply(200, '<html></html>', { 'content-type': 'text/html' });

    await expect(auditUrl('https://mocked-site.test/slow')).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  }, 15000);

  test('throws UNREACHABLE when the host cannot be reached', async () => {
    nock('https://mocked-site.test').get('/down').replyWithError({ code: 'ECONNREFUSED' });

    await expect(auditUrl('https://mocked-site.test/down')).rejects.toMatchObject({
      code: 'UNREACHABLE',
    });
  });
});
