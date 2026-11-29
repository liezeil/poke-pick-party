// Runs every *.test.js in this folder as a child process; exits non-zero if any fail.
const { readdirSync } = require('fs');
const { spawnSync } = require('child_process');
const path = require('path');
const files = readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' });
  if (r.status !== 0) { failed++; console.error(`FAIL: ${f}`); }
}
console.log(`\n${files.length - failed}/${files.length} test files passed`);
process.exit(failed ? 1 : 0);
