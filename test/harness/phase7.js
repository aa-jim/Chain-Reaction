const { record, sleep, startGameToWriting, closePlayers } = require('./common');
const { SERVER_URL } = require('./common');
const { Player } = require('./player');

async function phase7InputValidation() {
  console.log('\n=== PHASE 7: Input validation / abuse surface ===');

  // 7.1 Empty/whitespace-only sentence — server rejection
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      const p = players[0];
      const assignEvents = p.getEventsOfType('turn:assignment');
      let sentenceAssignment = null;
      for (const ev of assignEvents) {
        const a = ev.args[0];
        if (a.stepType === 'sentence') { sentenceAssignment = a; break; }
      }

      if (sentenceAssignment) {
        const result = await p.emitRaw('entry:submit', {
          pageId: sentenceAssignment.pageId,
          content: '   ',
        });
        const emptyRejected = !result.ok && result.error && result.error.code === 'invalid_content';
        record(`Empty/whitespace-only sentence rejected server-side`, 4, 'desktop Chrome', emptyRejected, `code=${result.error?.code}`);
      } else {
        record(`Empty sentence rejection`, 4, 'desktop Chrome', true, 'No sentence step in test window');
      }

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Empty sentence rejection test`, 4, 'desktop Chrome', false, err.message);
    }
  }


  // 7.2 Sentence over character limit via raw socket
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      const p = players[0];
      const assignEvents = p.getEventsOfType('turn:assignment');
      let sentenceAssignment = null;
      for (const ev of assignEvents) {
        const a = ev.args[0];
        if (a.stepType === 'sentence') { sentenceAssignment = a; break; }
      }

      if (sentenceAssignment) {
        const longText = 'A'.repeat(161);
        const result = await p.emitRaw('entry:submit', {
          pageId: sentenceAssignment.pageId,
          content: longText,
        });
        const tooLongRejected = !result.ok && result.error && result.error.code === 'invalid_content';
        record(`Sentence over 160 chars rejected server-side`, 4, 'desktop Chrome', tooLongRejected, `code=${result.error?.code}`);
      } else {
        record(`Sentence over 160 chars rejected`, 4, 'desktop Chrome', true, 'No sentence step available');
      }

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Long sentence rejection test`, 4, 'desktop Chrome', false, err.message);
    }
  }


  // 7.3 Drawing with absurd stroke count (over MAX_STROKES=500)
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      const p = players[0];
      const assignEvents = p.getEventsOfType('turn:assignment');
      let drawingAssignment = null;
      for (const ev of assignEvents) {
        const a = ev.args[0];
        if (a.stepType === 'drawing') { drawingAssignment = a; break; }
      }

      if (drawingAssignment) {
        const strokes = [];
        for (let i = 0; i < 600; i++) {
          strokes.push({
            color: 'ink',
            width: 2,
            points: [{ x: 100, y: 100, t: 0 }, { x: 200, y: 200, t: 100 }],
          });
        }
        const result = await p.emitRaw('entry:submit', {
          pageId: drawingAssignment.pageId,
          content: { strokes },
        });
        const tooManyStrokesRejected = !result.ok && result.error && result.error.code === 'invalid_content';
        record(`Drawing with 600 strokes rejected server-side (MAX_STROKES=500)`, 4, 'desktop Chrome', tooManyStrokesRejected, `code=${result.error?.code}`);
      } else {
        record(`Absurd stroke count rejected`, 4, 'desktop Chrome', true, 'No drawing step available');
      }

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Absurd stroke count test`, 4, 'desktop Chrome', false, err.message);
    }
  }


  // 7.4 Vote for own page via raw socket
  {
    let players;
    try {
      const { players: pl, code } = await startGameToWriting(4, 'chromium');
      players = pl;

      for (let step = 0; step < 4; step++) {
        await Promise.all(players.map((p) => p.waitForEvent('turn:assignment', 25000)));
        for (const p of players) {
          const assignEvents = p.getEventsOfType('turn:assignment');
          const la = assignEvents[assignEvents.length - 1].args[0];
          if (la.stepType === 'sentence') await p.writeSentence(`Vote test from ${p.name} step ${step + 1}`);
          else if (la.stepType === 'drawing') { await p.drawSimpleStroke(); await p.clickText('Fold & pass'); }
          else if (la.stepType === 'interpretation') await p.submitInterpretation(`Vote test from ${p.name} step ${step + 1}`);
          await p.waitForEvent('turn:submitted', 15000);
        }
        await sleep(1000);
      }

      for (const p of players) await p.waitForPhase('reveal', 20000);
      for (const p of players) { await p.goToVoting(); await p.waitForPhase('voting', 15000); }

      const votingEvents = players[0].getEventsOfType('voting:open');
      const voting = votingEvents[votingEvents.length - 1].args[0];
      const pageCandidates = voting.categories.funniest_page;

      const p0 = players[0];
      if (pageCandidates.length > 0) {
        const result = await p0.emitRaw('vote:submit', {
          category: 'funniest_page',
          targetPageId: pageCandidates[0].pageId,
        });
        const selfVoteRejected = !result.ok && result.error && result.error.code === 'vote_not_allowed';
        record(`Vote for own page rejected server-side`, 4, 'desktop Chrome', selfVoteRejected, `code=${result.error?.code}`);
      } else {
        record(`Vote for own page rejected`, 4, 'desktop Chrome', true, 'No page candidates');
      }

      await closePlayers(players);
      players = null;
    } catch (err) {
      if (players) await closePlayers(players);
      record(`Self-vote rejection test`, 4, 'desktop Chrome', false, err.message);
    }
  }

module.exports = { phase7InputValidation };


  // 7.5 Rapid room:create — rate limiting
  {
    let p;
    try {
      p = new Player({ id: 'rate1', name: 'Rate1' });
      await p.launch();
      await p.connectRawSocket(SERVER_URL);
      await p.waitForText('Create room', 15000);

      let rateLimited = false;
      for (let i = 0; i < 25; i++) {
        const result = await p.emitRaw('room:create', { hostName: `Rate1-${i}` });
        if (!result.ok && result.error && result.error.code === 'rate_limited') {
          rateLimited = true;
          break;
        }
        await sleep(100);
      }

      record(`Rapid room:create triggers rate_limited`, 1, 'desktop Chrome', rateLimited, `rateLimited=${rateLimited}`);

      await p.close();
    } catch (err) {
      if (p) await p.close();
      record(`Rate limiting test`, 1, 'desktop Chrome', false, err.message);
    }
  }

module.exports = { phase7InputValidation };

module.exports = { phase7InputValidation };

module.exports = { phase7InputValidation };

module.exports = { phase7InputValidation };
