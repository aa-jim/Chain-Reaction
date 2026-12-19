const { phase0PreFlight } = require('./phase0');
const { phase1CoreGameLoop } = require('./phase1');
const { phase2TimersAndAutoPass } = require('./phase2');
const { phase3DisconnectReconnect } = require('./phase3');
const { phase4DeviceBrowserViewport } = require('./phase4');
const { phase5LatencySimulation } = require('./phase5');
const { phase6RoomLifecycle } = require('./phase6');
const { phase7InputValidation } = require('./phase7');
const { RESULTS, record } = require('./common');

async function generateReport() {
  const total = RESULTS.length;
  const passed = RESULTS.filter((r) => r.pass).length;
  const failed = RESULTS.filter((r) => !r.pass).length;

  let md = `# Chain Reaction — End-to-End Test Report\n\n`;
  md += `Generated: ${new Date().toISOString()}\n`;
  md += `Client: https://chain-reaction-84i.pages.dev/\n`;
  md += `Server: https://chain-reaction-server-hylm.onrender.com\n\n`;
  md += `## Summary\n\n`;
  md += `| Total | Passed | Failed | Pass Rate |\n`;
  md += `|-------|--------|--------|-----------|\n`;
  md += `| ${total} | ${passed} | ${failed} | ${((passed / total) * 100).toFixed(1)}% |\n\n`;

  md += `## Test Results\n\n`;
  md += `| # | Scenario | Players | Devices | Result | Details |\n`;
  md += `|---|----------|---------|---------|--------|---------|\n`;

  for (let i = 0; i < RESULTS.length; i++) {
    const r = RESULTS[i];
    md += `| ${i + 1} | ${r.scenario} | ${r.playerCount} | ${r.devices} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.details || ''} |\n`;
  }

  md += `\n## Known Pre-existing Issues (from PROBLEMS.md — not counted as new defects)\n\n`;
  md += `1. Redis/Docker unavailable locally for run-time verification (production uses Redis per healthz).\n`;
  md += `2. No Figma variables/styles (tokens from raw layer audit).\n`;
  md += `3. Voting timer default 120s, unspecified by product.\n`;
  md += `4. Turn-receipt dwell at global timeout (1600ms client-side hold).\n`;
  md += `5. Responsive/QA pass not exhaustive (38 screens × states not fully screenshot-diffed).\n`;
  md += `6. Dev command port collision (5173/3001).\n`;
  md += `7. Rate limiting is basic/in-memory per-socket.\n`;
  md += `8. Reconnect overlay copy during initial join can show "Finding your seat…".\n\n`;

  const fs = require('fs');
  const reportPath = 'test/reports/test-report.md';
  fs.writeFileSync(reportPath, md);
  console.log(`\nReport written to ${reportPath}`);
  console.log(`\nSUMMARY: ${passed}/${total} passed, ${failed} failed`);
}

async function main() {
  console.log('========================================');
  console.log('Chain Reaction — End-to-End Test Suite');
  console.log('========================================');

  try {
    await phase0PreFlight();
  } catch (err) {
    console.error('Phase 0 failed:', err.message);
  }

  try {
    await phase1CoreGameLoop();
  } catch (err) {
    console.error('Phase 1 failed:', err.message);
  }

  try {
    await phase2TimersAndAutoPass();
  } catch (err) {
    console.error('Phase 2 failed:', err.message);
  }

  try {
    await phase3DisconnectReconnect();
  } catch (err) {
    console.error('Phase 3 failed:', err.message);
  }

  try {
    await phase4DeviceBrowserViewport();
  } catch (err) {
    console.error('Phase 4 failed:', err.message);
  }

  try {
    await phase5LatencySimulation();
  } catch (err) {
    console.error('Phase 5 failed:', err.message);
  }

  try {
    await phase6RoomLifecycle();
  } catch (err) {
    console.error('Phase 6 failed:', err.message);
  }

  try {
    await phase7InputValidation();
  } catch (err) {
    console.error('Phase 7 failed:', err.message);
  }

  await generateReport();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
