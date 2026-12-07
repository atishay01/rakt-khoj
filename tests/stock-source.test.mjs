import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeStockForm, searchPublicStock } from '../src/stock-source.mjs';

const plan = {
  task: 'stock',
  state: 'Chandigarh',
  district: 'Chandigarh',
  group: 'O+Ve',
  component: 'Packed Red Blood Cells',
  units: 2,
  governmentOnly: true,
};

test('official stock form sends only filters and uses the same stock validation as the server', async () => {
  const result = await searchPublicStock(plan, async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://www.eraktkosh.mohfw.gov.in');
    assert.equal(url.searchParams.get('hmode'), 'GETNEARBYSTOCKDETAILS');
    assert.equal(url.searchParams.get('stateCode'), '94');
    assert.equal(url.searchParams.get('districtCode'), '55');
    assert.equal(url.searchParams.get('bloodComponent'), '12');
    assert.equal(options.credentials, 'omit');
    return Response.json({
      data: [
        [
          '1',
          '<b>Government Centre</b><br/>Sector 12<br/>Phone: 01234567890',
          'Govt.',
          '<p>Available, O-Ve:5, O+Ve:3</p>',
          '2026-11-29 09:00:00',
        ],
        ['2', 'Private Centre<br/>Sector 32', 'Private', '<p>Available, O+Ve:12</p>', ''],
        ['3', 'Government Centre 2<br/>Sector 33', 'Govt.', '<p>Available, O-Ve:5</p>', ''],
      ],
    });
  });
  assert.equal(result.source, 'live');
  assert.deepEqual(
    result.centres.map((row) => [row.name, row.stock, row.meetsQuantity]),
    [
      ['Government Centre', 3, true],
      ['Government Centre 2', null, false],
    ],
  );
  assert.equal(result.centres[0].phone, '01234567890');
  assert.equal(result.centres[0].updatedAt, '2026-11-29T03:30:00.000Z');
  assert.throws(() => normalizeStockForm({ data: ['unexpected'] }, plan), /unexpected stock response/);
});
