const { Player, CLIENT_URL } = require('./player');

const SERVER_URL = 'https://chain-reaction-server-hylm.onrender.com';
const STEP_DURATION_MS = 60000;
const VOTING_DURATION_MS = 120000;

const RESULTS = [];

function record(scenario, playerCount, devices, pass, details = '') {
  RESULTS.push({ scenario, playerCount, devices, pass, details, ts: new Date().toISOString() });
  const status = pass ? 'PASS' : 'FAIL';
  console.log(`[${status}] ${scenario} (${playerCount}p, ${devices})${details ? ' — ' + details : ''}`);
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function launchPlayers(count, browserName = 'chromium') {
  const players = [];
  for (let i = 0; i < count; i++) {
    const p = new Player({
      id: `p${i + 1}`,
      name: `TestPlayer${i + 1}`,
      browserName,
      viewport: { width: 1440, height: 900 },
    });
    await p.launch();
    await p.connectRawSocket(SERVER_URL);
    await sleep(1000);
    players.push(p);
  }
  return players;
}

async function closePlayers(players) {
  for (const p of players) {
    try { await p.close(); } catch {}
  }
}

async function startGameToWriting(count = 4, browserName = 'chromium') {
  const players = await launchPlayers(count, browserName);
  const host = players[0];
  await host.waitForText('Create room', 15000);
  const grant = await host.emitRaw('room:create', { hostName: host.name });
  const code = grant.data.code;
  host.code = code;
  host.playerId = grant.data.playerId;
  host.sessionToken = grant.data.sessionToken;
  await host.setStoredSession(code, host.playerId, host.sessionToken);

  for (let i = 1; i < count; i++) {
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
  for (const p of players) {
    await p.waitForPhase('writing', 15000);
  }

  return { players, code, host };
}

async function playThroughToVoting(players) {
  const totalSteps = players.length;
  for (let step = 0; step < totalSteps; step++) {
    await Promise.all(players.map((p) => p.waitForEvent('turn:assignment', 25000)));
    for (const p of players) {
      const assignEvents = p.getEventsOfType('turn:assignment');
      const la = assignEvents[assignEvents.length - 1].args[0];
      if (la.stepType === 'sentence') {
        await p.writeSentence(`S${step} by ${p.name}`);
      } else if (la.stepType === 'drawing') {
        await p.drawSimpleStroke();
        await p.clickText('Fold & pass');
      } else if (la.stepType === 'interpretation') {
        await p.submitInterpretation(`I${step} by ${p.name}`);
      }
      await p.waitForEvent('turn:submitted', 15000);
    }
    await sleep(1000);
  }
  for (const p of players) {
    await p.waitForPhase('reveal', 20000);
  }
  for (const p of players) {
    await p.goToVoting();
    await p.waitForPhase('voting', 15000);
  }
}

async function submitAllBallots(players) {
  const votingEvents = players[0].getEventsOfType('voting:open');
  const voting = votingEvents[votingEvents.length - 1].args[0];
  const categories = Object.keys(voting.categories);
  for (const p of players) {
    for (const category of categories) {
      const candidates = voting.categories[category];
      if (candidates.length > 0) {
        const c = candidates[0];
        await p.emitRaw('vote:submit', {
          category,
          targetPageId: c.pageId,
          ...(c.entryStep !== undefined ? { targetEntryStep: c.entryStep } : {}),
        });
      }
    }
  }
  await sleep(1500);
  for (const p of players) {
    await p.waitForPhase('scoring', 30000);
  }
}

module.exports = {
  SERVER_URL, CLIENT_URL, STEP_DURATION_MS, VOTING_DURATION_MS,
  RESULTS, record, sleep, launchPlayers, closePlayers,
  startGameToWriting, playThroughToVoting, submitAllBallots,
};
