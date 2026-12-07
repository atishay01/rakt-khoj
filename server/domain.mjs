import catalogue from './catalog.json' with { type: 'json' };
export const catalog = catalogue;
export const tasks = ['stock', 'directory', 'camps'];
export const emptyPlan = {
  task: 'stock', state: null, district: null, group: null, component: null,
  units: null, governmentOnly: false, startDate: null, endDate: null,
};
export const groups = catalog.bloodGroups.map(g => g.bloodGroupName);
export const componentNames = catalog.components.map(c => c.componentName);
const editableFields = ['state', 'district', 'group', 'component', 'units', 'governmentOnly', 'startDate', 'endDate'];
export const unclear = 'needs_clarification';
const clean = value => String(value ?? '').trim().toLowerCase();
const day = 86400000;
export const indiaDate = (now = Date.now()) => new Date(now + 19800000).toISOString().slice(0, 10);
export const addDays = (date, days) => new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);

// The model cannot reliably work out weekdays from a date, so it is given them.
export const calendar = (today = indiaDate(), days = 14) => Array.from({ length: days }, (_, index) => {
  const date = addDays(today, index);
  return `${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(date))} ${date}`;
}).join(', ');

export function rollingCampDates(text, today = indiaDate()) {
  const match = text.match(/\b(?:over |in |for )?(?:the )?next (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) days?[.!?\s]*$/i);
  if (!match) return null;
  const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const count = Number(match[1]) || words.indexOf(match[1].toLowerCase()) + 1;
  if (count < 1 || count > 31) throw new Error('Please choose a camp date range of up to 31 days.');
  return { startDate: today, endDate: addDays(today, count - 1) };
}

function validateDate(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || addDays(value, 0) !== value) {
    throw new Error('Please confirm the camp date, including the month.');
  }
  return value;
}

export function validatePlan(input) {
  const p = { ...emptyPlan };
  if (!input || typeof input !== 'object') throw new Error('Please describe your request again.');
  if (input.task != null && !tasks.includes(input.task)) throw new Error('Please say whether you want stock, centre contacts or donation camps.');
  p.task = input.task ?? 'stock';
  if (input.state != null) {
    const state = catalog.states.find(s => clean(s.stateName) === clean(input.state));
    if (!state) throw new Error('I could not match that state. Please say the state again.');
    p.state = state.stateName;
    if (input.district != null) {
      const district = state.districts.find(d => clean(d.districtName) === clean(input.district));
      if (!district) throw new Error('That district does not match the selected state. Please clarify your location.');
      p.district = district.districtName;
    } else if (p.task === 'stock' && state.districts.length === 1 && clean(state.districts[0].districtName) === clean(state.stateName)) {
      p.district = state.districts[0].districtName;
    }
  } else if (input.district != null) {
    const matches = catalog.states.flatMap(state => state.districts
      .filter(district => clean(district.districtName) === clean(input.district))
      .map(district => [state.stateName, district.districtName]));
    if (matches.length === 1) [p.state, p.district] = matches[0];
  }
  if (p.task === 'camps') {
    p.startDate = validateDate(input.startDate);
    p.endDate = validateDate(input.endDate);
    if (p.startDate && p.endDate && (p.endDate < p.startDate || Date.parse(p.endDate) - Date.parse(p.startDate) > 30 * day)) {
      throw new Error('Please choose a camp date range of up to 31 days.');
    }
  }
  if (p.task !== 'stock') return p;
  if (input.group != null) {
    if (!groups.includes(input.group)) throw new Error('Please confirm the blood group, including positive or negative.');
    p.group = input.group;
  }
  if (input.component != null) {
    if (!componentNames.includes(input.component)) throw new Error('Please say the component exactly as your doctor requested.');
    p.component = input.component;
  }
  if (input.units != null) {
    if (!Number.isInteger(input.units) || input.units < 1 || input.units > 100) throw new Error('Please confirm the number of units, between 1 and 100.');
    p.units = input.units;
  }
  p.governmentOnly = input.governmentOnly === true;
  return p;
}

export function mergePlan(current, change) {
  const task = change.task ?? current.task;
  const plan = task === current.task ? { ...current }
    : { ...emptyPlan, task, state: current.state, district: current.district };
  if (change.state != null && clean(change.state) !== clean(plan.state)) {
    plan.district = null;
  } else if (change.district && clean(change.district) !== clean(plan.district) && change.state == null) {
    const state = catalog.states.find(item => item.stateName === plan.state);
    if (!state?.districts.some(item => clean(item.districtName) === clean(change.district))) plan.state = null;
  }
  if (change.startDate != null || change.endDate != null) {
    plan.startDate = null;
    plan.endDate = null;
  }
  for (const field of editableFields) {
    if ((field === 'group' || field === 'component') && change[field] === unclear) plan[field] = null;
    else if (change[field] != null) plan[field] = change[field];
  }
  return validatePlan(plan);
}
export function missingFields(p) {
  if (p.task === 'camps' || p.task === 'directory') return p.state ? [] : ['state'];
  return ['state', 'district', 'group', 'component'].filter(k => !p[k]);
}
export function sourceParams(p) {
  const validated = validatePlan(p);
  if (missingFields(validated).length) throw new Error('Confirm the location, blood group and component before searching.');
  const { stateCode, districtCode } = locationCodes(validated);
  return new URLSearchParams({ stateCode, districtId: districtCode, componentId: catalog.components.find(c => c.componentName === validated.component).componentCode });
}

export function locationCodes(plan) {
  const state = catalog.states.find(item => item.stateName === plan.state);
  return {
    stateCode: state.stateCode,
    districtCode: state.districts.find(item => item.districtName === plan.district)?.districtCode,
  };
}

export function campDates(plan, today = indiaDate()) {
  const dates = { startDate: plan.startDate || today, endDate: plan.endDate || plan.startDate || addDays(today, 6) };
  if (dates.startDate < today) throw new Error('Please say a date from today onward for upcoming camps.');
  validatePlan({ ...plan, ...dates });
  return dates;
}

function publicPhone(value) {
  const phone = String(value ?? '').trim();
  const digits = phone.replace(/\D/g, '');
  return /^\+?[\d ()-]+$/.test(phone) && digits.length >= 7 && digits.length <= 13 && !/^0+$/.test(digits) ? phone : null;
}

export function normalizeDiscovery(rows, plan) {
  if (!Array.isArray(rows)) throw new Error('e-RaktKosh returned an unexpected response. Please retry.');
  if (plan.task === 'directory') return rows
    .filter(row => typeof row?.hospitalName === 'string' && row.hospitalName.trim())
    .map(row => ({ id: String(row.hospitalCode), name: row.hospitalName.trim(), phone: publicPhone(row.mobileNo) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return rows.flatMap(row => {
    const date = String(row?.dateToSort ?? '').slice(0, 10);
    if (typeof row?.campName !== 'string' || !row.campName.trim() ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < plan.startDate || date > plan.endDate) return [];
    return [{
      id: String(row.campReqNo), name: row.campName.trim(), date, time: row.campTime || null,
      venue: row.campVenue || null, host: row.hospName || null, phone: publicPhone(row.contact),
    }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export function discoveryDemoRows(plan) {
  if (plan.task === 'directory') return [
    { hospitalCode: 'sample-1', hospitalName: 'Example Community Blood Centre' },
    { hospitalCode: 'sample-2', hospitalName: 'Example Hospital Blood Centre' },
  ];
  return [{
    campReqNo: 'sample-1', campName: 'Example Community Donation Camp', campVenue: 'Fictional community hall, Chandigarh',
    dateToSort: plan.startDate, campTime: '10:00–15:00', hospName: 'Example Community Blood Centre',
  }];
}
export function quantities(text) {
  const result = {};
  for (const token of String(text || '').split(',')) {
    const m = token.trim().match(/^(Oh|AB|A|B|O)([+-])\s*Ve\s*:\s*(-?\d+)$/i);
    if (m) result[`${m[1].toLowerCase()}${m[2]}`] = Number(m[3]);
  }
  return result;
}
export function normalizeRows(rows, p, now = Date.now()) {
  if (!Array.isArray(rows)) throw new Error('The source returned an unexpected response. Please try again.');
  return rows.filter(row => row && typeof row === 'object').map((row, index) => {
    const component = row.components?.[p.component] || {};
    const all = { ...quantities(component.not_available_WithQty), ...quantities(component.available_WithQty) };
    const key = p.group.replace(/ve/i, '').toLowerCase();
    const raw = all[key];
    const warnings = [];
    const name = String(row.hospitalname || 'Unnamed blood centre');
    const suspicious = /\b(demo\w*|test)\b/i.test(name);
    if (suspicious) warnings.push('Source marks this as a demo or test listing.');
    if (raw != null && raw < 0) warnings.push('Source contains an invalid stock value.');
    const stock = Number.isInteger(raw) && raw >= 0 && !suspicious ? raw : null;
    const rawDate = String(row.entrydate || '');
    const validDate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rawDate);
    const date = validDate ? Date.parse(rawDate.replace(' ', 'T') + '+05:30') : NaN;
    const age = Number.isFinite(date) ? (now - date) / 3600000 : null;
    const freshness = age == null || age < -0.1 ? 'unknown' : age > 24 ? 'old' : 'recent';
    if (freshness === 'unknown') warnings.push('Update time is missing or invalid.');
    if (freshness === 'old') warnings.push('Stock report is more than 24 hours old.');
    const phoneRaw = String(row.hospitalcontact || '').match(/Phone:\s*([+\d ()-]+)/i)?.[1]?.trim();
    const digits = (phoneRaw || '').replace(/\D/g, '');
    const phone = digits.length >= 7 && digits.length <= 13 && !/^0+$/.test(digits) ? phoneRaw : null;
    return { id: String(row.hospitalCode || index), name, address: String(row.hospitaladd || 'Address not supplied'), category: row.hospitalType || 'Not supplied', phone, stock, freshness, updatedAt: Number.isFinite(date) ? new Date(date).toISOString() : null, warnings, suspicious,
      meetsQuantity: stock != null && stock >= (p.units || 1) };
  }).filter(row => !p.governmentOnly || /govt|government/i.test(row.category))
    .sort((a, b) => Number(a.suspicious) - Number(b.suspicious) || Number(b.meetsQuantity) - Number(a.meetsQuantity) || Number(a.freshness !== 'recent') - Number(b.freshness !== 'recent') || (b.stock ?? -1) - (a.stock ?? -1));
}
export function demoPlan(step, current) {
  if (step === 0) return { ...emptyPlan, state: 'Chandigarh', district: 'Chandigarh', group: 'O+Ve', units: 2 };
  if (step === 4 || step === 5) return { ...emptyPlan, task: step === 4 ? 'directory' : 'camps', state: 'Chandigarh', district: 'Chandigarh' };
  if (!current?.state) throw new Error('Start with the example request.');
  if (step === 3) return { ...current, component: 'Packed Red Blood Cells' };
  if (step === 1) return { ...current, governmentOnly: true };
  return { ...current, group: 'B-Ve' };
}
export function demoRows(component) {
  return [
    { hospitalCode: 'sample-1', hospitalname: 'Example Government Blood Centre', hospitalType: 'Govt.', hospitaladd: 'Sector 32, Chandigarh. Fictional demonstration record.', entrydate: null, components: { [component]: { available_WithQty: 'O+Ve : 8, B-Ve : 1' } } },
    { hospitalCode: 'sample-2', hospitalname: 'Example Community Blood Centre', hospitalType: 'Charitable/Vol', hospitaladd: 'Sector 37, Chandigarh. Fictional demonstration record.', entrydate: '2026-01-01 09:00:00', components: { [component]: { available_WithQty: 'O+Ve : 12, B-Ve : 3' } } },
    { hospitalCode: 'sample-3', hospitalname: 'Example Hospital Blood Centre', hospitalType: 'Private', hospitaladd: 'Sector 16, Chandigarh. Fictional demonstration record.', entrydate: null, components: { [component]: { not_available_WithQty: 'O+Ve : 0, B-Ve : -100' } } }
  ];
}
