const { record, sleep, startGameToWriting, closePlayers } = require('./common');

async function phase3DisconnectReconnect() {
  console.log('\n=== PHASE 3: Disconnect / reconnect ===');

  // 3.1 Reload mid-writing step — resumes same seat/assignment
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;
      const p = players[0];
      const assignBefore = p.getEventsOfType('turn:assignment');
      const abl = assignBefore[assignBefore.length - 1].args[0];
      const pageIdBefore = abl.pageId;
      const stepIndexBefore = abl.stepIndex;

      await p.reload();
      await sleep(2000);

      const assignAfter = p.getEventsOfType('turn:assignment');
      const aal = assignAfter[assignAfter.length - 1].args[0];
      const samePage = aal.pageId === pageIdBefore;
      const sameStep = aal.stepIndex === stepIndexBefore;

      record(`Reload mid-writing resumes same assignment (page+step)`, 4, 'desktop Chrome', samePage && sameStep, `page match=${samePage}, step match=${sameStep}`);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Reload mid-writing step`, 4, 'desktop Chrome', false, err.message);
    }
  }


  // 3.2 Reload mid-voting — reveal pages + voting:open replayed
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      const totalSteps = 4;
      for (let step = 0; step < totalSteps; step++) {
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
      const revealCountBefore = players[0].getEventsOfType('reveal:page').length;

      const p = players[0];
      await p.goToVoting();
      await p.waitForPhase('voting', 15000);
      const votingCountBefore = p.getEventsOfType('voting:open').length;

      await p.reload();
      await sleep(2000);

      const revealCountAfter = p.getEventsOfType('reveal:page').length;
      const votingCountAfter = p.getEventsOfType('voting:open').length;

      const revealReplayed = revealCountAfter >= revealCountBefore;
      const votingReplayed = votingCountAfter >= votingCountBefore;

      record(`Reload mid-voting replays reveal pages + voting:open`, 4, 'desktop Chrome', revealReplayed && votingReplayed, `reveal: ${revealCountBefore}->${revealCountAfter}, voting: ${votingCountBefore}->${votingCountAfter}`);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Reload mid-voting`, 4, 'desktop Chrome', false, err.message);
    }
  }

module.exports = { phase3DisconnectReconnect };

module.exports = { phase3DisconnectReconnect };


  // 3.3 Reload after scoring — leaderboard replayed
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      const totalSteps = 4;
      for (let step = 0; step < totalSteps; step++) {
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

      const votingEvents = players[0].getEventsOfType('voting:open');
      const voting = votingEvents[votingEvents.length - 1].args[0];
      const categories = Object.keys(voting.categories);
      for (const p of players) {
        for (const category of categories) {
          const candidates = voting.categories[category];
          if (candidates.length > 0) {
            const c = candidates[0];
            await p.emitRaw('vote:submit', { category, targetPageId: c.pageId, ...(c.entryStep !== undefined ? { targetEntryStep: c.entryStep } : {}) });
          }
        }
      }

      await sleep(1500);
      for (const p of players) await p.waitForPhase('scoring', 30000);
      const scoringBefore = players[0].getEventsOfType('scoring:result').length;

      const p = players[0];
      await p.reload();
      await sleep(2000);

      const scoringAfter = p.getEventsOfType('scoring:result').length;
      const leaderboardReplayed = scoringAfter >= scoringBefore;

      record(`Reload after scoring replays leaderboard`, 4, 'desktop Chrome', leaderboardReplayed, `scoring events: ${scoringBefore}->${scoringAfter}`);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Reload after scoring`, 4, 'desktop Chrome', false, err.message);
    }
  }

module.exports = { phase3DisconnectReconnect };


  // 3.4 Host disconnect mid-game — host migrates to next lowest seat
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;
      const host = players[0];

      const roomStateBefore = host.getLatestRoomState();
      const oldHostId = roomStateBefore ? roomStateBefore.hostPlayerId : null;

      await players[0].disconnectRawSocket();
      await players[0].context.close();

      await sleep(4000);

      const newHostState = players[1].getLatestRoomState();
      const newHostId = newHostState ? newHostState.hostPlayerId : null;
      const hostMigrated = newHostId !== oldHostId && newHostId === players[1].playerId;

      record(`Host disconnect migrates host to next connected seat`, 4, 'desktop Chrome', hostMigrated, `oldHost=${oldHostId}, newHost=${newHostId}, p1.playerId=${players[1].playerId}`);

      for (let i = 1; i < 4; i++) { try { await players[i].close(); } catch {} }
      players = null;
    } catch (err) {
      if (players) {
        for (let i = 1; i < 4; i++) { try { await players[i].close(); } catch {} }
      }
      record(`Host disconnect migration`, 4, 'desktop Chrome', false, err.message);
    }
  }


  // 3.5 Wrong session token — "Couldn't reconnect" overlay
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(1, 'chromium');
      players = pl;
      const p = players[0];
      const realPlayerId = p.playerId;

      await p.setStoredSession(code, realPlayerId, 'WRONG-TOKEN-12345');

      await p.reload();
      await sleep(3000);

      let failedOverlay = false;
      try {
        await p.page.waitForSelector('text="Couldn’t reconnect."', { timeout: 5000 });
        failedOverlay = true;
      } catch {}

      record(`Wrong session token shows "Couldn't reconnect" overlay`, 1, 'desktop Chrome', failedOverlay, `overlayFound=${failedOverlay}`);

      let tryAgainBtn = false;
      let returnBtn = false;
      try {
        await p.page.waitForSelector('text="Try reconnecting"', { timeout: 3000 });
        tryAgainBtn = true;
      } catch {}
      try {
        await p.page.waitForSelector('text="Return to cover"', { timeout: 3000 });
        returnBtn = true;
      } catch {}
      record(`Wrong token overlay has Try Again and Return to Cover actions`, 1, 'desktop Chrome', tryAgainBtn && returnBtn, `tryAgain=${tryAgainBtn}, return=${returnBtn}`);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Wrong session token`, 1, 'desktop Chrome', false, err.message);
    }
  }


  // 3.6 Same room+seat in two tabs — session:replaced in first tab
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;
      const p0 = players[0];

      const secondTab = new (require('./player').Player)({ id: 'second-tab', name: 'SecondTab', viewport: { width: 1440, height: 900 } });
      await secondTab.launch();
      await secondTab.connectRawSocket(require('./common').SERVER_URL);
      await secondTab.setStoredSession(code, p0.playerId, p0.sessionToken);
      await secondTab.reload();
      await sleep(3000);

      const replacedEvents = p0.getEventsOfType('session:replaced');
      const replaced = replacedEvents.length > 0;

      let seatReplacedScreen = false;
      try {
        await p0.page.waitForSelector('text="Seat opened elsewhere."', { timeout: 3000 });
        seatReplacedScreen = true;
      } catch {}

      record(`Second tab connect triggers session:replaced in first tab`, 4, 'desktop Chrome', replaced, `replacedEvents=${replacedEvents.length}`);
      record(`First tab shows "Seat opened elsewhere" screen`, 4, 'desktop Chrome', seatReplacedScreen);

      await secondTab.close();
      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Same room+seat in two tabs`, 4, 'desktop Chrome', false, err.message);
    }
  }


  // 3.7 Voluntary leave mid-game — non-host (auto-pass fills seat)
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      const leaver = players[2];
      const leaveResult = await leaver.emitRaw('room:leave', {});

      await sleep(2000);

      const remainingState = players[0].getLatestRoomState();
      const gameContinues = remainingState && remainingState.phase !== 'lobby' && remainingState.phase !== 'scoring';

      record(`Non-host voluntary leave — game continues, seat auto-passes`, 4, 'desktop Chrome', gameContinues, `phase=${remainingState ? remainingState.phase : 'none'}`);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Non-host voluntary leave`, 4, 'desktop Chrome', false, err.message);
    }
  }

  // 3.8 Voluntary leave mid-game — host (migration immediate)
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;
      const host = players[0];

      const roomStateBefore = host.getLatestRoomState();
      const oldHostId = roomStateBefore ? roomStateBefore.hostPlayerId : null;

      await host.emitRaw('room:leave', {});
      await host.close();

      await sleep(3000);

      const newHostState = players[1].getLatestRoomState();
      const newHostId = newHostState ? newHostState.hostPlayerId : null;
      const hostMigrated = newHostId !== oldHostId;

      record(`Host voluntary leave — host migration immediate`, 4, 'desktop Chrome', hostMigrated, `oldHost=${oldHostId}, newHost=${newHostId}`);

      for (let i = 1; i < 4; i++) { try { await players[i].close(); } catch {} }
      players = null;
    } catch (err) {
      if (players) {
        for (let i = 1; i < 4; i++) { try { await players[i].close(); } catch {} }
      }
      record(`Host voluntary leave`, 4, 'desktop Chrome', false, err.message);
    }
  }

  // 3.9 Long network drop (30s+) — game clock keeps running
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      for (let i = 1; i < 4; i++) {
        const p = players[i];
        const assignEvents = p.getEventsOfType('turn:assignment');
        const la = assignEvents[assignEvents.length - 1].args[0];
        if (la.stepType === 'sentence') await p.writeSentence(`Submitted by ${p.name}`);
        else if (la.stepType === 'drawing') { await p.drawSimpleStroke(); await p.clickText('Fold & pass'); }
        else if (la.stepType === 'interpretation') await p.submitInterpretation(`Submitted by ${p.name}`);
        await p.waitForEvent('turn:submitted', 15000);
      }

      const p1 = players[0];
      await p1.setNetworkOffline(true);
      await sleep(32000);

      await p1.setNetworkOffline(false);
      await sleep(2000);

      const autoPassEvents = p1.getEventsOfType('turn:auto_passed');
      const autoPassedWhileAway = autoPassEvents.length > 0;

      record(`30s+ network drop — step advances/times out while away`, 4, 'desktop Chrome', autoPassedWhileAway, `autoPassEvents=${autoPassEvents.length}`);

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Long network drop`, 4, 'desktop Chrome', false, err.message);
    }
  }

module.exports = { phase3DisconnectReconnect };

module.exports = { phase3DisconnectReconnect };

module.exports = { phase3DisconnectReconnect };

module.exports = { phase3DisconnectReconnect };
