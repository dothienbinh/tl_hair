const express = require('express') as typeof import('express');
const request = require('supertest') as typeof import('supertest');
import { jsonBodyParser } from './body-parsers';

describe('JSON body parser', () => {
  it('accepts JSON bodies larger than the old 100 KB default', async () => {
    const app = express();
    app.use(jsonBodyParser());
    app.post('/api/crawl-runs', (req, res) => res.json({ records: req.body.records.length }));
    const records = Array.from({ length: 100 }, (_, index) => ({ businessName: `Salon ${index}`, raw: 'x'.repeat(2500) }));
    const response = await request(app).post('/api/crawl-runs').send({ records });
    expect(response.status).toBe(200);
    expect(response.body.records).toBe(100);
  });
});
