// Checks that the public e-RaktKosh endpoints still answer in the shape the app understands.
// Run with: npm run canary. Exits with code 1 when something looks broken.
import { pathToFileURL } from 'node:url';
import { campDates, groups } from '../server/domain.mjs';
import { sourcesFor } from '../server/eraktkosh.mjs';
import { createUpstream } from '../server/upstream.mjs';

const location = { state: 'Chandigarh', district: 'Chandigarh', governmentOnly: false };
const stock = { ...location, task: 'stock', component: 'Packed Red Blood Cells', group: 'O+Ve', units: 1 };

export async function runCanary({ upstream = createUpstream(), report = console.log } = {}) {
  const camps = { ...location, task: 'camps' };
  const plans = [stock, { ...location, task: 'directory' }, { ...camps, ...campDates(camps) }];
  let healthy = true;
  for (const plan of plans) {
    for (const source of sourcesFor(plan)) {
      try {
        const { data } = await upstream.get(source);
        const centres = source.centres(data, Date.now());
        // Having no camps in a week is normal. Having no centres in Chandigarh is not.
        if (plan.task !== 'camps' && !centres.length) throw new Error('no centres returned');
        // A changed quantity format would otherwise show every centre as "stock unknown".
        if (plan.task === 'stock' && !groups.some(group => sourcesFor({ ...plan, group })
          .find(item => item.name === source.name).centres(data, Date.now()).some(centre => centre.stock !== null))) {
          throw new Error('no stock quantity could be read for any blood group');
        }
        report(`ok    ${source.name} (${centres.length} listings)`);
      } catch (error) {
        healthy = false;
        report(`FAIL  ${source.name}: ${error.reason || error.message}`);
      }
    }
  }
  return healthy;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runCanary() ? 0 : 1;
}
