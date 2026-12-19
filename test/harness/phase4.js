const { record, sleep, closePlayers } = require('./common');

const BREAKPOINTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'phone', width: 390, height: 844 },
];

const BROWSERS = ['chromium', 'firefox', 'webkit'];

async function phase4DeviceBrowserViewport() {
  console.log('\n=== PHASE 4: Device / browser / viewport matrix ===');

  for (const bp of BREAKPOINTS) {
    for (const browserName of BROWSERS) {
      let players;
      try {
        players = await launchPlayersAtBreakpoint(4, browserName, bp);

        const host = players[0];
        await host.waitForText('Create room', 15000);
        const grant = await host.emitRaw('room:create', { hostName: host.name });
        const code = grant.data.code;
        host.code = code;
        host.playerId = grant.data.playerId;
        host.sessionToken = grant.data.sessionToken;
        await host.setStoredSession(code, host.playerId, host.sessionToken);

        for (let i = 1; i < 4; i++) {
          const player = players[i];
          await player.waitForText('Join a room', 15000);
          const jGrant = await player.emitRaw('room:join', { code, name: player.name });
          player.code = jGrant.data.code;
          player.playerId = jGrant.data.playerId;
          player.sessionToken = jGrant.data.sessionToken;
          await player.setStoredSession(code, player.playerId, player.sessionToken);
        }

        for (const p of players) {
          await p.waitForPhase('lobby', 15000);
          await p.setReady(true);
        }
        await sleep(1000);
        await host.emitRaw('room:start', {});
        await sleep(1000);

        const allWriting = await Promise.all(
          players.map((p) => p.waitForPhase('writing', 15000).then(() => true).catch(() => false))
        );

        const mastheadVisible = await checkElementVisible(players[0], 'Chain Reaction');
        const allPass = allWriting.every((x) => x) && mastheadVisible;

        record(`Matrix: ${browserName} @ ${bp.width}x${bp.height} — lobby→writing`, 4, `${browserName} ${bp.name}`, allPass, `allWriting=${allWriting.every(Boolean)}, masthead=${mastheadVisible}`);

        await closePlayers(players);
        players = null;
      } catch (err) {
        if (players) await closePlayers(players);
        record(`Matrix: ${browserName} @ ${bp.width}x${bp.height}`, 4, `${browserName} ${bp.name}`, false, err.message);
      }
      await sleep(1000);
    }
  }

  console.log('=== PHASE 4 complete ===\n');
}

async function launchPlayersAtBreakpoint(count, browserName, bp) {
  const { chromium, firefox, webkit } = require('playwright');
  const launcher = { chromium, firefox, webkit }[browserName] || chromium;

  const players = [];
  for (let i = 0; i < count; i++) {
    const { Player } = require('./player');
    const p = new Player({
      id: `p${i + 1}`,
      name: `TestPlayer${i + 1}`,
      browserName,
      viewport: { width: bp.width, height: bp.height },
    });
    await p.launch();
    await p.connectRawSocket(require('./common').SERVER_URL);
    await sleep(1000);
    players.push(p);
  }
  return players;
}

async function checkElementVisible(player, text) {
  try {
    await player.page.waitForSelector(`text="${text}"`, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

module.exports = { phase4DeviceBrowserViewport };
