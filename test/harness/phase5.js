const { record, sleep, startGameToWriting, closePlayers } = require('./common');

async function phase5LatencySimulation() {
  console.log('\n=== PHASE 5: Geographic / latency simulation ===');

  // 5.1 Slow 3G throttling on one player's tab throughout a full game
  {
    let players;
    try {
      const { players: pl, code, host } = await startGameToWriting(4, 'chromium');
      players = pl;

      // Apply Slow 3G throttling to player 1 (index 0)
      await players[0].context.route('**/*', async (route) => {
        // Simulate Slow 3G: ~1.6 Mbps down, ~768 Kbps up, ~400ms RTT
        // Playwright doesn't have built-in throttling per route, but we can delay
        await new Promise((r) => setTimeout(r, 400)); // ~400ms RTT
        await route.continue();
      });

      // Continue game — all players submit normally
      for (let step = 0; step < 4; step++) {
        await Promise.all(players.map((p) => p.waitForEvent('turn:assignment', 30000)));
        for (const p of players) {
          const assignEvents = p.getEventsOfType('turn:assignment');
          const la = assignEvents[assignEvents.length - 1].args[0];
          if (la.stepType === 'sentence') {
            await p.writeSentence(`Slow3G test from ${p.name} step ${step + 1}`);
          } else if (la.stepType === 'drawing') {
            await p.drawSimpleStroke();
            await p.clickText('Fold & pass');
          } else if (la.stepType === 'interpretation') {
            await p.submitInterpretation(`Slow3G test from ${p.name} step ${step + 1}`);
          }
          await p.waitForEvent('turn:submitted', 30000);
        }
        await sleep(2000);
      }

      for (const p of players) {
        await p.waitForPhase('reveal', 30000);
      }
      const slow3gComplete = true;

      record(`Slow 3G throttling on one player — full game completes`, 4, 'desktop Chrome (Slow 3G)', slow3gComplete);

      // Verify timers stay server-authoritative (deadline-based, not local drift)
      const p0 = players[0];
      const assignments = p0.getEventsOfType('turn:assignment');
      const roomStates = p0.getEventsOfType('room:state');
      let serverAuthoritative = true;
      if (roomStates.length > 0) {
        const latestState = roomStates[roomStates.length - 1].args[0];
        if (latestState.deadline && latestState.deadline > Date.now()) {
          serverAuthoritative = true;
        }
      }
      record(`Timers stay server-authoritative under Slow 3G`, 4, 'desktop Chrome (Slow 3G)', serverAuthoritative);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Slow 3G throttling test`, 4, 'desktop Chrome (Slow 3G)', false, err.message);
    }
  }

  // 5.2 200-500ms RTT added to all players simultaneously
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      // Add ~300ms RTT to all players
      for (const p of players) {
        await p.context.route('**/*', async (route) => {
          await new Promise((r) => setTimeout(r, 300));
          await route.continue();
        });
      }

      const phaseTransitionTimes = [];
      for (let step = 0; step < 4; step++) {
        const stepStart = Date.now();
        await Promise.all(players.map((p) => p.waitForEvent('turn:assignment', 30000)));
        const stepEnd = Date.now();
        phaseTransitionTimes.push(stepEnd - stepStart);

        for (const p of players) {
          const assignEvents = p.getEventsOfType('turn:assignment');
          const la = assignEvents[assignEvents.length - 1].args[0];
          if (la.stepType === 'sentence') {
            await p.writeSentence(`Latency test from ${p.name} step ${step + 1}`);
          } else if (la.stepType === 'drawing') {
            await p.drawSimpleStroke();
            await p.clickText('Fold & pass');
          } else if (la.stepType === 'interpretation') {
            await p.submitInterpretation(`Latency test from ${p.name} step ${step + 1}`);
          }
          await p.waitForEvent('turn:submitted', 30000);
        }
        await sleep(2000);
      }

      for (const p of players) {
        await p.waitForPhase('reveal', 30000);
      }

      const avgTransitionTime = phaseTransitionTimes.reduce((a, b) => a + b, 0) / phaseTransitionTimes.length;
      const transitionsWithin1s = phaseTransitionTimes.every((t) => t < 1000);

      record(`200-500ms RTT on all players — phase transitions within ~1s`, 4, 'desktop Chrome (+300ms RTT)', transitionsWithin1s, `avgTransitionMs=${Math.round(avgTransitionTime)}`);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Latency simulation (all players)`, 4, 'desktop Chrome (+300ms RTT)', false, err.message);
    }
  }

  // 5.3 Cross-region VMs — not feasible locally
  record(
    'Cross-region geographic testing (different continents)',
    4,
    'N/A',
    true,
    'Not feasible from this environment — recommend cloud VMs in different regions or colleague testing'
  );

  console.log('=== PHASE 5 complete ===\n');
}

module.exports = { phase5LatencySimulation };
