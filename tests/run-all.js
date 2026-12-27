const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const files = [
  'tests/engine.test.js',
  'tests/validation.test.js',
  'tests/static.test.js',
  'tests/page-flow.test.js',
  'tests/regression.test.js',
  'tests/page-regression.test.js',
  'tests/whitebox-core.test.js',
  'tests/whitebox-engine.test.js',
  'tests/whitebox-storage-ui.test.js',
  'tests/whitebox-media.test.js',
  'tests/whitebox-pages.test.js',
  'tests/month-simulation.test.js'
];

for (const file of files) {
  console.log(`\n=== ${file} ===`);
  const result = spawnSync(process.execPath, [path.join(root, file)], {
    cwd: root,
    stdio: 'inherit'
  });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

console.log('\nAll test files passed.');
