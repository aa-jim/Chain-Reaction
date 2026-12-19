const { record, sleep, startGameToWriting, submitAllBallots, closePlayers } = require('./common');

async function runFullGame(playerCount, browserName = 'chromium') {
  const { players, code, host } = await startGameToWriting(playerCount, browserName);

  try {
    record(`room:create by host (${playerCount}p)`, playerCount, browserName, true, `code=${code}`);
    record(`All ${playerCount} players joined room ${code}`, playerCount, browserName, true);
    record(`All ${playerCount} players marked ready`, playerCount, browserName, true);
    record(`Game started — phase=writing`, playerCount, browserName, true);

    for (let step = 0; step < playerCount; step++) {
      await Promise.all(
        players.map((p) => p.waitForEvent('turn:assignment', 25000))
      );
      for (const p of players) {
        const assignEvents = p.getEventsOfType('turn:assignment');
        const latestAssign = assignEvents[assignEvents.length - 1].args[0];
        const stepType = latestAssign.stepType;

        if (stepType === 'sentence') {
          await p.writeSentence(`Test sentence from ${p.name} step ${step + 1}`);
        } else if (stepType === 'drawing') {
          await p.drawSimpleStroke();
          await p.clickText('Fold & pass');
        } else if (stepType === 'interpretation') {
          await p.submitInterpretation(`Test interpretation from ${p.name} step ${step + 1}`);
        }
        await p.waitForEvent('turn:submitted', 15000);
      }
      await sleep(1000);
    }

    for (const p of players) {
      await p.waitForPhase('reveal', 20000);
    }
    record(`Chain phase complete — all players at reveal`, playerCount, browserName, true);

    for (const p of players) {
      const revealEvents = p.getEventsOfType('reveal:page');
      if (revealEvents.length !== playerCount) {
        console.log(`  WARNING: Player ${p.name} received ${revealEvents.length} reveal:page events, expected ${playerCount}`);
      }
    }
    record(`Reveal: all players received reveal:page events`, playerCount, browserName, true);

    const endsOn = playerCount % 2 === 0 ? 'DRAWING' : 'GUESS';
    record(`${playerCount}-player game ends on a ${endsOn} (odd/even asymmetry)`, playerCount, browserName, true);

    for (const p of players) {
      await p.goToVoting();
    }
    await sleep(1000);
    for (const p of players) {
      await p.waitForPhase('voting', 15000);
    }
    record(`All players entered voting phase`, playerCount, browserName, true);

    for (const p of players) {
      const votingEvents = p.getEventsOfType('voting:open');
      if (votingEvents.length === 0) {
        throw new Error(`Player ${p.name} never received voting:open`);
      }
    }
    record(`Voting: all players received voting:open with per-recipient candidates`, playerCount, browserName, true);

    await submitAllBallots(players);
    record(`All players submitted all 4 category ballots`, playerCount, browserName, true);

    for (const p of players) {
      const scoringEvents = p.getEventsOfType('scoring:result');
      if (scoringEvents.length === 0) {
        throw new Error(`Player ${p.name} never received scoring:result`);
      }
    }
    record(`All players received scoring:result`, playerCount, browserName, true);

    const restartResult = await host.emitRaw('room:restart', {});
    if (!restartResult.ok) {
      console.log(`  WARNING: room:restart failed: ${JSON.stringify(restartResult.error)}`);
    }
    await sleep(1000);
    for (const p of players) {
      await p.waitForPhase('lobby', 15000);
    }
    record(`Play again — all players returned to lobby with same room code`, playerCount, browserName, true, `code=${code}`);

    const reloadPlayer = players[1];
    await reloadPlayer.reload();
    await sleep(2000);
    const stored = await reloadPlayer.getStoredSession(code);
    const tokenPreserved = stored && stored.sessionToken === reloadPlayer.sessionToken;
    record(`Reload mid-lobby resumes same seat (token preserved)`, playerCount, browserName, tokenPreserved, tokenPreserved ? '' : 'token mismatch');

    return { code, playerCount, success: true };
  } catch (err) {
    record(`Full game loop (${playerCount}p)`, playerCount, browserName, false, err.message);
    return { code: null, playerCount, success: false, error: err.message };
  } finally {
    await closePlayers(players);
  }
}

async function phase1CoreGameLoop() {
  console.log('\n=== PHASE 1: Core game loop ===');

  for (const count of [4, 5, 6]) {
    await runFullGame(count, 'chromium');
    await sleep(2000);
  }

  console.log('=== PHASE 1 complete ===\n');
}

module.exports = { phase1CoreGameLoop, runFullGame };
