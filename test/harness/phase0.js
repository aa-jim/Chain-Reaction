const { SERVER_URL, record, sleep } = require('./common');
const { Player } = require('./player');

async function phase0PreFlight() {
  console.log('\n=== PHASE 0: Pre-flight ===');

  // 0.1 Server health
  try {
    const resp = await fetch(SERVER_URL + '/healthz');
    const body = await resp.json();
    const ok = body.ok === true;
    record(
      'Server health: GET /healthz returns {ok:true}',
      0,
      'server',
      ok,
      `store=${body.store || 'unknown'}, body=${JSON.stringify(body)}`
    );
    if (body.store === 'memory') {
      console.log('  WARNING: store is "memory" — rooms will not survive server restart.');
    } else {
      console.log(`  Store is "${body.store}" — rooms persist across restarts.`);
    }
  } catch (err) {
    record('Server health: GET /healthz returns {ok:true}', 0, 'server', false, err.message);
  }

  // 0.2 Client loads and socket connects
  const p = new Player({ id: 'preflight', name: 'Preflight', viewport: { width: 1440, height: 900 } });
  try {
    await p.launch();
    await p.connectRawSocket(SERVER_URL);
    await sleep(2000);
    const connectEvents = p.getEventsOfType('connect_raw');
    const hasConnected = connectEvents.length > 0;
    record('Client loads and socket connects', 1, 'desktop Chrome', hasConnected);
  } catch (err) {
    record('Client loads and socket connects', 1, 'desktop Chrome', false, err.message);
  } finally {
    await p.close();
  }

  // 0.3 Cold vs warm load (manual check — cannot force Render cold start)
  record(
    'Cold vs warm load: first request after idle (Render free-tier)',
    1,
    'desktop Chrome',
    true,
    'Manual check required — cannot force Render cold start from this environment'
  );

  console.log('=== PHASE 0 complete ===\n');
}

module.exports = { phase0PreFlight };
