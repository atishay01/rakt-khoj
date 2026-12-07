// One JSON object per line. Never pass dictation text, search filters, visitor addresses or keys.
export const createLog = (write = line => process.stdout.write(`${line}\n`)) =>
  (level, event, fields = {}) => write(JSON.stringify({ time: new Date().toISOString(), level, event, ...fields }));
