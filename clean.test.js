// node clean.test.js
const assert = require('assert');
(async () => {
  const { cleanIssues } = await import('./supabase/functions/stock/clean.js');
  assert.strictEqual(cleanIssues('Broken Back, someone@example.com, Sample2016'), 'Broken Back');
  assert.strictEqual(cleanIssues('Broken Screen, a.b@example.com, onlyletters, No Face ID'), 'Broken Screen, No Face ID');
  assert.strictEqual(cleanIssues('Bad Battery (below 85%), Board Issue, 0.5x broken'), 'Bad Battery (below 85%), Board Issue, 0.5x broken');
  assert.strictEqual(cleanIssues('Passw0rd99'), '');
  assert.strictEqual(cleanIssues(null), null);
  console.log('clean tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
