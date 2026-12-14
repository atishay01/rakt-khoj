import catalogue from './catalog.json' with { type: 'json' };
/** @import { Camp, DirectoryCentre, Freshness, MissingField, Plan, StockCentre, Task } from '../src/types.ts' */
/** @typedef {typeof catalogue.states[number]} CatalogState */

export const catalog = catalogue;
/** @type {Task[]} */
export const tasks = ['stock', 'directory', 'camps'];
/** @type {Readonly<Plan>} */
export const emptyPlan = {
  task: 'stock',
  state: null,
  district: null,
  group: null,
  component: null,
  units: null,
  governmentOnly: false,
  startDate: null,
  endDate: null,
};
export const groups = catalog.bloodGroups.map((g) => g.bloodGroupName);
export const componentNames = catalog.components.map((c) => c.componentName);
/** @type {(keyof Plan)[]} */
const editableFields = ['state', 'district', 'group', 'component', 'units', 'governmentOnly', 'startDate', 'endDate'];
export const unclear = 'needs_clarification';
/** @param {unknown} value */
const clean = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();
const day = 86400000;
export const indiaDate = (now = Date.now()) => new Date(now + 19800000).toISOString().slice(0, 10);
/** @param {string} date @param {number} days */
const addDays = (date, days) => new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);

// The model cannot reliably work out weekdays from a date, so it is given them.
export const calendar = (today = indiaDate(), days = 14) =>
  Array.from({ length: days }, (_, index) => {
    const date = addDays(today, index);
    return `${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(date))} ${date}`;
  }).join(', ');

/** @param {string} text */
export function rollingCampDates(text, today = indiaDate()) {
  const match = text.match(
    /\b(?:over |in |for )?(?:the )?next (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) days?[.!?\s]*$/i,
  );
  if (!match) return null;
  const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const count = Number(match[1]) || words.indexOf(match[1].toLowerCase()) + 1;
  if (count < 1 || count > 31) throw new Error('Please choose a camp date range of up to 31 days.');
  return { startDate: today, endDate: addDays(today, count - 1) };
}

/** @param {unknown} value */
function validateDate(value) {
  if (value == null) return null;
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    addDays(value, 0) !== value
  ) {
    throw new Error('Please confirm the camp date, including the month.');
  }
  return value;
}

/**
 * Checks a plan from the visitor or the model against the catalogue, with names spelt as e-RaktKosh spells them.
 * @param {any} input Untrusted JSON.
 * @returns {Plan}
 */
export function validatePlan(input) {
  /** @type {Plan} */
  const p = { ...emptyPlan };
  if (!input || typeof input !== 'object') throw new Error('Please describe your request again.');
  if (input.task != null && !tasks.includes(input.task))
    throw new Error('Please say whether you want stock, centre contacts or donation camps.');
  p.task = input.task ?? 'stock';
  if (input.state != null) {
    const state = catalog.states.find((s) => clean(s.stateName) === clean(input.state));
    if (!state) throw new Error('I could not match that state. Please say the state again.');
    p.state = state.stateName;
    if (input.district != null) {
      const district = state.districts.find((d) => clean(d.districtName) === clean(input.district));
      if (!district) throw new Error('That district does not match the selected state. Please clarify your location.');
      p.district = district.districtName;
    } else if (
      p.task === 'stock' &&
      state.districts.length === 1 &&
      clean(state.districts[0].districtName) === clean(state.stateName)
    ) {
      p.district = state.districts[0].districtName;
    }
  } else if (input.district != null) {
    const matches = catalog.states.flatMap((state) =>
      state.districts
        .filter((district) => clean(district.districtName) === clean(input.district))
        .map((district) => [state.stateName, district.districtName]),
    );
    if (matches.length === 1) [p.state, p.district] = matches[0];
  }
  if (p.task === 'camps') {
    p.startDate = validateDate(input.startDate);
    p.endDate = validateDate(input.endDate);
    if (
      p.startDate &&
      p.endDate &&
      (p.endDate < p.startDate || Date.parse(p.endDate) - Date.parse(p.startDate) > 30 * day)
    ) {
      throw new Error('Please choose a camp date range of up to 31 days.');
    }
  }
  if (p.task !== 'stock') return p;
  if (input.group != null) {
    if (!groups.includes(input.group))
      throw new Error('Please confirm the blood group, including positive or negative.');
    p.group = input.group;
  }
  if (input.component != null) {
    if (!componentNames.includes(input.component))
      throw new Error('Please say the component exactly as your doctor requested.');
    p.component = input.component;
  }
  if (input.units != null) {
    if (!Number.isInteger(input.units) || input.units < 1 || input.units > 100)
      throw new Error('Please confirm the number of units, between 1 and 100.');
    p.units = input.units;
  }
  p.governmentOnly = input.governmentOnly === true;
  return p;
}

/**
 * @param {Plan} current
 * @param {any} change The model's changes, already checked against the schema in app.mjs.
 */
export function mergePlan(current, change) {
  const task = change.task ?? current.task;
  const plan =
    task === current.task ? { ...current } : { ...emptyPlan, task, state: current.state, district: current.district };
  if (change.state != null && clean(change.state) !== clean(plan.state)) {
    plan.district = null;
  } else if (change.district && clean(change.district) !== clean(plan.district) && change.state == null) {
    const state = catalog.states.find((item) => item.stateName === plan.state);
    if (!state?.districts.some((item) => clean(item.districtName) === clean(change.district))) plan.state = null;
  }
  if (change.startDate != null || change.endDate != null) {
    plan.startDate = null;
    plan.endDate = null;
  }
  for (const field of editableFields) {
    const fields = /** @type {Record<string, unknown>} */ (plan);
    if ((field === 'group' || field === 'component') && change[field] === unclear) fields[field] = null;
    else if (change[field] != null) fields[field] = change[field];
  }
  return validatePlan(plan);
}
/**
 * @param {Plan} p
 * @returns {MissingField[]}
 */
export function missingFields(p) {
  if (p.task === 'camps' || p.task === 'directory') return p.state ? [] : ['state'];
  return /** @type {MissingField[]} */ (['state', 'district', 'group', 'component']).filter((k) => !p[k]);
}
/** @param {Plan} p */
export function sourceParams(p) {
  const validated = validatePlan(p);
  if (missingFields(validated).length)
    throw new Error('Confirm the location, blood group and component before searching.');
  const { stateCode, districtCode } = locationCodes(validated);
  // Both exist: the plan was validated and has every field.
  const component = /** @type {typeof catalog.components[number]} */ (
    catalog.components.find((c) => c.componentName === validated.component)
  );
  return new URLSearchParams({
    stateCode,
    districtId: /** @type {string} */ (districtCode),
    componentId: component.componentCode,
  });
}

/**
 * The e-RaktKosh codes for a validated plan's state and, when it has one, district.
 * @param {Plan} plan
 */
export function locationCodes(plan) {
  const state = /** @type {CatalogState} */ (catalog.states.find((item) => item.stateName === plan.state));
  return {
    stateCode: state.stateCode,
    districtCode: state.districts.find((item) => item.districtName === plan.district)?.districtCode,
  };
}

/**
 * The camp search dates: the plan's own, or the coming week.
 * @param {Plan} plan
 * @returns {{ startDate: string, endDate: string }}
 */
export function campDates(plan, today = indiaDate()) {
  const dates = { startDate: plan.startDate || today, endDate: plan.endDate || plan.startDate || addDays(today, 6) };
  if (dates.startDate < today) throw new Error('Please say a date from today onward for upcoming camps.');
  validatePlan({ ...plan, ...dates });
  return dates;
}

/** @param {unknown} value */
function publicPhone(value) {
  const phone = String(value ?? '').trim();
  const digits = phone.replace(/\D/g, '');
  return /^\+?[\d ()-]+$/.test(phone) && digits.length >= 7 && digits.length <= 13 && !/^0+$/.test(digits)
    ? phone
    : null;
}

/**
 * @param {unknown} rows e-RaktKosh's answer.
 * @param {Plan} plan A directory or camps plan. Camp plans must have their dates.
 * @returns {DirectoryCentre[] | Camp[]}
 */
export function normalizeDiscovery(rows, plan) {
  if (!Array.isArray(rows)) throw new Error('e-RaktKosh returned an unexpected response. Please retry.');
  if (plan.task === 'directory')
    return rows
      .filter((row) => typeof row?.hospitalName === 'string' && row.hospitalName.trim())
      .map((row) => ({ id: String(row.hospitalCode), name: row.hospitalName.trim(), phone: publicPhone(row.mobileNo) }))
      .sort((a, b) => a.name.localeCompare(b.name));

  return rows
    .flatMap((row) => {
      const date = String(row?.dateToSort ?? '').slice(0, 10);
      if (
        typeof row?.campName !== 'string' ||
        !row.campName.trim() ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        date < /** @type {string} */ (plan.startDate) ||
        date > /** @type {string} */ (plan.endDate)
      )
        return [];
      return [
        {
          id: String(row.campReqNo),
          name: row.campName.trim(),
          date,
          time: row.campTime || null,
          venue: row.campVenue || null,
          host: row.hospName || null,
          phone: publicPhone(row.contact),
        },
      ];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** @param {Plan} plan */
export function discoveryDemoRows(plan) {
  if (plan.task === 'directory')
    return [
      { hospitalCode: 'sample-1', hospitalName: 'Example Community Blood Centre' },
      { hospitalCode: 'sample-2', hospitalName: 'Example Hospital Blood Centre' },
    ];
  return [
    {
      campReqNo: 'sample-1',
      campName: 'Example Community Donation Camp',
      campVenue: 'Fictional community hall, Chandigarh',
      dateToSort: plan.startDate,
      campTime: '10:00–15:00',
      hospName: 'Example Community Blood Centre',
    },
  ];
}
/**
 * Reads e-RaktKosh's "O+Ve : 8, B-Ve : 1" lists, keyed by lower-case group such as "o+".
 * @param {unknown} text
 */
function quantities(text) {
  /** @type {Record<string, number>} */
  const result = {};
  for (const token of String(text || '').split(',')) {
    const m = token.trim().match(/^(Oh|AB|A|B|O)([+-])\s*Ve\s*:\s*(-?\d+)$/i);
    if (m) result[`${m[1].toLowerCase()}${m[2]}`] = Number(m[3]);
  }
  return result;
}
// A centre whose name mentions a different district from the one searched, while its address does not, is probably
// mislabelled in e-RaktKosh (a live Chandigarh search listed "... Medical College Shahdol" at a Chandigarh address).
// Only single-word district names of five or more letters count, and bare directions are left out, so the
// warning stays rare. It only warns: the listing is still shown.
const directions = new Set(['central', 'north', 'south', 'east', 'west', 'rural', 'urban']);
const placeNames = [
  ...new Set(catalog.states.flatMap((state) => state.districts.map((district) => district.districtName.trim()))),
]
  .filter((name) => /^[A-Za-z]{5,}$/.test(name) && !directions.has(clean(name)))
  .map((name) => ({ name, pattern: new RegExp(`\\b${name}\\b`, 'i') }));
/**
 * @param {string} name A centre's name.
 * @param {string} address Its address.
 * @param {Plan} p The search.
 * @returns {string | undefined} A district named in `name` that is neither searched for nor in the address.
 */
const otherPlace = (name, address, p) =>
  placeNames.find(
    ({ name: place, pattern }) =>
      pattern.test(name) && !pattern.test(address) && ![p.district, p.state].some((x) => clean(x) === clean(place)),
  )?.name;

/**
 * @param {unknown} rows e-RaktKosh's stock answer.
 * @param {Plan} p A complete stock plan.
 * @returns {StockCentre[]}
 */
export function normalizeRows(rows, p, now = Date.now()) {
  if (!Array.isArray(rows)) throw new Error('The source returned an unexpected response. Please try again.');
  return rows
    .filter((row) => row && typeof row === 'object')
    .map((row, index) => {
      const component = row.components?.[/** @type {string} */ (p.component)] || {};
      const all = { ...quantities(component.not_available_WithQty), ...quantities(component.available_WithQty) };
      const key = /** @type {string} */ (p.group).replace(/ve/i, '').toLowerCase();
      const raw = all[key];
      const warnings = [];
      const name = String(row.hospitalname || 'Unnamed blood centre');
      const suspicious = /\b(demo\w*|test)\b/i.test(name);
      if (suspicious) warnings.push('Source marks this as a demo or test listing.');
      const address = String(row.hospitaladd || 'Address not supplied');
      const elsewhere = suspicious ? undefined : otherPlace(name, address, p);
      if (elsewhere)
        warnings.push(
          `The name mentions ${elsewhere}, but the listing is under ${p.district}. Call to confirm the location.`,
        );
      if (raw != null && raw < 0) warnings.push('Source contains an invalid stock value.');
      const stock = Number.isInteger(raw) && raw >= 0 && !suspicious ? raw : null;
      const rawDate = String(row.entrydate || '');
      const validDate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rawDate);
      const date = validDate ? Date.parse(rawDate.replace(' ', 'T') + '+05:30') : NaN;
      const age = Number.isFinite(date) ? (now - date) / 3600000 : null;
      /** @type {Freshness} */
      const freshness = age == null || age < -0.1 ? 'unknown' : age > 24 ? 'old' : 'recent';
      if (freshness === 'unknown') warnings.push('Update time is missing or invalid.');
      if (freshness === 'old') warnings.push('Stock report is more than 24 hours old.');
      const phoneRaw = String(row.hospitalcontact || '')
        .match(/Phone:\s*([+\d ()-]+)/i)?.[1]
        ?.trim();
      const digits = (phoneRaw || '').replace(/\D/g, '');
      const phone = phoneRaw && digits.length >= 7 && digits.length <= 13 && !/^0+$/.test(digits) ? phoneRaw : null;
      return {
        id: String(row.hospitalCode || index),
        name,
        address,
        category: row.hospitalType || 'Not supplied',
        phone,
        stock,
        freshness,
        updatedAt: Number.isFinite(date) ? new Date(date).toISOString() : null,
        warnings,
        suspicious,
        meetsQuantity: stock != null && stock >= (p.units || 1),
      };
    })
    .filter((row) => !p.governmentOnly || /govt|government/i.test(row.category))
    .sort(
      (a, b) =>
        Number(a.suspicious) - Number(b.suspicious) ||
        Number(b.meetsQuantity) - Number(a.meetsQuantity) ||
        Number(a.freshness !== 'recent') - Number(b.freshness !== 'recent') ||
        (b.stock ?? -1) - (a.stock ?? -1),
    );
}
/**
 * One scripted step of the demo, numbered as the browser's demo buttons number them.
 * @param {number} step
 * @param {Plan | null} [current] Not needed for the first step of each demo.
 * @returns {Plan}
 */
export function demoPlan(step, current) {
  if (step === 0) return { ...emptyPlan, state: 'Chandigarh', district: 'Chandigarh', group: 'O+Ve', units: 2 };
  if (step === 4 || step === 5)
    return { ...emptyPlan, task: step === 4 ? 'directory' : 'camps', state: 'Chandigarh', district: 'Chandigarh' };
  if (!current?.state) throw new Error('Start with the example request.');
  if (step === 3) return { ...current, component: 'Packed Red Blood Cells' };
  if (step === 1) return { ...current, governmentOnly: true };
  return { ...current, group: 'B-Ve' };
}
/** @param {string} component */
export function demoRows(component) {
  return [
    {
      hospitalCode: 'sample-1',
      hospitalname: 'Example Government Blood Centre',
      hospitalType: 'Govt.',
      hospitaladd: 'Sector 32, Chandigarh. Fictional demonstration record.',
      entrydate: null,
      components: { [component]: { available_WithQty: 'O+Ve : 8, B-Ve : 1' } },
    },
    {
      hospitalCode: 'sample-2',
      hospitalname: 'Example Community Blood Centre',
      hospitalType: 'Charitable/Vol',
      hospitaladd: 'Sector 37, Chandigarh. Fictional demonstration record.',
      entrydate: '2026-01-01 09:00:00',
      components: { [component]: { available_WithQty: 'O+Ve : 12, B-Ve : 3' } },
    },
    {
      hospitalCode: 'sample-3',
      hospitalname: 'Example Hospital Blood Centre',
      hospitalType: 'Private',
      hospitaladd: 'Sector 16, Chandigarh. Fictional demonstration record.',
      entrydate: null,
      components: { [component]: { not_available_WithQty: 'O+Ve : 0, B-Ve : -100' } },
    },
  ];
}
