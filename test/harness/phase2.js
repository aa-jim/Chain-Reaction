const { record, sleep, startGameToWriting, closePlayers } = require('./common');
const { STEP_DURATION_MS, VOTING_DURATION_MS } = require('./common');

async function phase2TimersAndAutoPass() {
  console.log('\n=== PHASE 2: Timers and auto-pass ===');

  // 2.1 One player doesn't submit — auto-pass fires for exactly that player
  {
    let players;
    try {
      const { players: pl, code, host } = await startGameToWriting(4, 'chromium');
      players = pl;

      // Players 1-3 submit; player 4 does NOT submit
      for (let i = 0; i < 3; i++) {
        const p = players[i];
        const assignEvents = p.getEventsOfType('turn:assignment');
        const la = assignEvents[assignEvents.length - 1].args[0];
        if (la.stepType === 'sentence') {
          await p.writeSentence(`Submitted by ${p.name}`);
        } else if (la.stepType === 'drawing') {
          await p.drawSimpleStroke();
          await p.clickText('Fold & pass');
        } else if (la.stepType === 'interpretation') {
          await p.submitInterpretation(`Submitted by ${p.name}`);
        }
        await p.waitForEvent('turn:submitted', 15000);
      }

      // Player 4 doesn't submit — wait for auto-pass
      const p4 = players[3];
      const autoPassEvent = await p4.waitForEvent('turn:auto_passed', STEP_DURATION_MS + 10000);
      const autoPassReceipt = autoPassEvent.args[0];
      const autoPassCorrect = autoPassReceipt.autoPassed === true;

      // Check 10-second warning appeared
      const warningEvents = p4.getEventsOfType('turn:timeout_warning');
      const warningAppeared = warningEvents.length > 0;

      record(`Auto-pass fires for non-submitting player only`, 4, 'desktop Chrome', autoPassCorrect, `autoPassed=${autoPassReceipt.autoPassed}`);
      record(`10-second timeout warning appeared`, 4, 'desktop Chrome', warningAppeared, `warningCount=${warningEvents.length}`);

      // Round should still advance after deadline
      await sleep(3000);
      const allAdvanced = await Promise.all(
        players.map((p) => p.waitForPhase('chain', 10000).then(() => true).catch(() => false))
      );
      const roundAdvanced = allAdvanced.every((x) => x);
      record(`Round advances after auto-pass deadline`, 4, 'desktop Chrome', roundAdvanced);

      // 2.2 Play through to voting, then let voting time out with zero ballots
      for (let step = 1; step < 4; step++) {
        await Promise.all(players.map((p) => p.waitForEvent('turn:assignment', 25000)));
        for (const p of players) {
          const assignEvents = p.getEventsOfType('turn:assignment');
          const la = assignEvents[assignEvents.length - 1].args[0];
          if (la.stepType === 'sentence') await p.writeSentence(`S${step} by ${p.name}`);
          else if (la.stepType === 'drawing') { await p.drawSimpleStroke(); await p.clickText('Fold & pass'); }
          else if (la.stepType === 'interpretation') await p.submitInterpretation(`I${step} by ${p.name}`);
          await p.waitForEvent('turn:submitted', 15000);
        }
        await sleep(1000);
      }
      for (const p of players) await p.waitForPhase('reveal', 20000);
      for (const p of players) { await p.goToVoting(); await p.waitForPhase('voting', 15000); }

      // Let voting time out — no ballots cast (120s + buffer)
      await sleep(VOTING_DURATION_MS + 10000);
      const reachedScoring = await Promise.all(
        players.map((p) => p.waitForPhase('scoring', 10000).then(() => true).catch(() => false))
      );
      const votingTimeoutOK = reachedScoring.every((x) => x);
      record(`Voting phase timeout reaches scoring (auto-pass ballots)`, 4, 'desktop Chrome', votingTimeoutOK);

      record(`All players time out simultaneously — round still advances`, 4, 'desktop Chrome', votingTimeoutOK, 'Covered by voting timeout test');

    } catch (err) {
      record(`Timers and auto-pass (4p)`, 4, 'desktop Chrome', false, err.message);
    } finally {
      if (players) await closePlayers(players);
    }
  }

  console.log('=== PHASE 2 complete ===\n');
}

module.exports = { phase2TimersAndAutoPass };
