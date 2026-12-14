import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeDictation } from '../server/language.mjs';
import {
  calendar,
  campDates,
  demoPlan,
  mergePlan,
  missingFields,
  normalizeDiscovery,
  normalizeRows,
  rollingCampDates,
  sourceParams,
  unclear,
  validatePlan,
} from '../server/domain.mjs';

test('a missing component blocks search and voice corrections retain other filters', () => {
  const incomplete = demoPlan(0);
  assert.deepEqual(missingFields(incomplete), ['component']);
  assert.equal(validatePlan({ state: 'Chandigarh' }).district, 'Chandigarh');
  assert.throws(() => sourceParams(incomplete), /Confirm the location/);

  const complete = demoPlan(3, incomplete);
  assert.equal(sourceParams(complete).toString(), 'stateCode=94&districtId=55&componentId=12');
  const corrected = demoPlan(2, demoPlan(1, complete));
  assert.equal(corrected.group, 'B-Ve');
  assert.equal(corrected.governmentOnly, true);
  assert.equal(corrected.units, 2);
});

test('reported stock matches the requested group, and placeholders and test centres stay unknown', () => {
  const plan = demoPlan(3, demoPlan(0));
  const row = (hospitalname, value, entrydate) => ({
    hospitalname,
    entrydate,
    components: { [plan.component]: { available_WithQty: value } },
  });
  const results = normalizeRows(
    [
      row('Centre A', 'A+Ve : 29, O+Ve : 4', '2026-11-27 14:30:00'),
      row('Centre B', 'O+Ve : -100', null),
      row('Demo Blood Centre', 'O+Ve : 99', null),
      row('Centre C', 'Oh+VE : 10', null),
    ],
    plan,
    Date.parse('2026-11-27T16:00:00+05:30'),
  );
  assert.deepEqual(
    results.map((item) => item.stock),
    [4, null, null, null],
  );
  assert.equal(results[0].freshness, 'recent');
  assert.equal(results.filter((item) => item.meetsQuantity).length, 1);
  assert.equal(results.at(-1).suspicious, true);
});

test('discovery plans need a location and clear stock-only filters', () => {
  const stock = demoPlan(3, demoPlan(0));
  const directory = validatePlan({ ...stock, task: 'directory' });
  assert.deepEqual(missingFields(directory), []);
  assert.equal(directory.group, null);
  assert.equal(directory.component, null);
  assert.equal(directory.units, null);
  assert.equal(validatePlan({ task: 'directory', district: 'Lucknow' }).state, 'Uttar Pradesh');
  assert.throws(() => validatePlan({ task: 'camps', state: 'Delhi', district: 'Lucknow' }), /does not match/);
});

test('the calendar given to the model names each weekday correctly across a year end', () => {
  assert.equal(calendar('2026-12-31', 3), 'Thursday 2026-12-31, Friday 2027-01-01, Saturday 2027-01-02');
});

test('camp results stay inside the confirmed date range', () => {
  const today = '2026-11-27';
  const plan = { task: 'camps', state: 'Chandigarh' };
  assert.deepEqual(campDates(plan, today), { startDate: today, endDate: '2026-12-03' });
  assert.deepEqual(rollingCampDates('Find camps over the next seven days.', today), campDates(plan, today));
  assert.throws(() => campDates({ ...plan, startDate: '2026-11-26' }, today), /today onward/);
  const confirmed = { ...plan, ...campDates({ ...plan, startDate: '2026-11-28' }, today) };
  const results = normalizeDiscovery(
    [
      { campReqNo: 1, campName: 'Saturday camp', dateToSort: '2026-11-28 00:00:00', contact: '1234567890' },
      { campReqNo: 2, campName: 'Sunday camp', dateToSort: '2026-11-29 00:00:00' },
    ],
    confirmed,
  );
  assert.deepEqual(
    results.map((item) => item.name),
    ['Saturday camp'],
  );
});

test('unspecified model fields preserve context while explicit removals require review', () => {
  const original = demoPlan(0);
  const change = {
    state: null,
    district: null,
    group: null,
    units: null,
    component: 'Packed Red Blood Cells',
    governmentOnly: true,
  };
  const revised = mergePlan(original, change);
  assert.deepEqual(missingFields(revised), []);
  assert.equal(revised.group, 'O+Ve');
  assert.equal(revised.units, 2);
  assert.deepEqual(missingFields(mergePlan(revised, { group: unclear })), ['group']);
  assert.equal(mergePlan(revised, { state: 'Delhi' }).district, null);
  assert.equal(mergePlan(revised, { task: 'camps' }).district, 'Chandigarh');
});

test('a spoken blood group O is not read as the word "and" in Bengali, Assamese or Odia script', () => {
  assert.match(normalizeDictation('দুই ইউনিট ও পজিটিভ রক্ত'), /ইউনিট O পজিটিভ/);
  assert.match(normalizeDictation('ଓ ନେଗେଟିଭ୍ ଦରକାର'), /^O ନେଗେଟିଭ/);
  // The same letter used as "and", or inside a word, is left alone.
  assert.equal(normalizeDictation('রক্ত ও প্লাজমা'), 'রক্ত ও প্লাজমা');
  assert.equal(normalizeDictation('যাও পজিটিভ'), 'যাও পজিটিভ');
});

test('a centre named after another district is warned about, but kept in the list', () => {
  // Rows as e-RaktKosh returned them for a live Chandigarh search.
  const plan = validatePlan({
    state: 'Chandigarh',
    district: 'Chandigarh',
    group: 'O+Ve',
    component: 'Packed Red Blood Cells',
    units: 1,
  });
  const row = (hospitalname, hospitaladd) => ({
    hospitalname,
    hospitaladd,
    entrydate: '2026-12-14 09:00:00',
    components: { [plan.component]: { available_WithQty: 'O+Ve : 55' } },
  });
  const warned = (rows) => normalizeRows(rows, plan, Date.parse('2026-12-14T10:00:00+05:30'));
  const [mislabelled] = warned([row('Medical College B M G Medical College Shahdol', 'PGIMER, Sector 12, Chandigarh')]);
  assert.equal(mislabelled.stock, 55);
  assert.match(mislabelled.warnings.join(' '), /mentions Shahdol.*under Chandigarh/);

  for (const ordinary of [
    row('Blood Centre, Government Medical College And Hospital', 'Sector-32, Chandigarh'),
    row('Rotary And Blood Bank Society Resource Centre', 'Plot 4, Sector 37A, Chandigarh'),
    // The same place in the name and the address is fine, and bare directions are not places.
    row('Civil Hospital Shahdol', 'Main Road, Shahdol, Madhya Pradesh'),
    row('North Zone Blood Centre', 'Sector 9, Chandigarh'),
  ]) {
    assert.deepEqual(warned([ordinary])[0].warnings, [], ordinary.hospitalname);
  }
});
