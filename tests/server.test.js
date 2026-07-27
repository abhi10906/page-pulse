const request = require('supertest');
const nock = require('nock');
const app = require('../src/server');

describe('POST /api/audit', () => {
  afterEach(() => nock.cleanAll());

  test('returns 400 when url is missing', async () => {
    const res = await request(app).post('/api/audit').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_URL');
  });

  test('returns 400 for a malformed url', async () => {
    const res = await request(app).post('/api/audit').send({ url: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_URL');
  });

  test('returns 200 with a full report for a valid page', async () => {
    nock('https://mocked-route.test')
      .get('/')
      .reply(200, '<html><head><title>T</title></head><body><h1>H</h1></body></html>', {
        'content-type': 'text/html',
      });

    const res = await request(app).post('/api/audit').send({ url: 'https://mocked-route.test/' });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('T');
    expect(res.body.h1Count).toBe(1);
  });

  test('returns 422 for a non-html response', async () => {
    nock('https://mocked-route.test')
      .get('/api.json')
      .reply(200, '{}', { 'content-type': 'application/json' });

    const res = await request(app).post('/api/audit').send({ url: 'https://mocked-route.test/api.json' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('NOT_HTML');
  });
});

describe('GET /health', () => {
  test('returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});
