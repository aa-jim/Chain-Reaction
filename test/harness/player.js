const { chromium, firefox, webkit } = require('playwright');
const { io } = require('socket.io-client');

const CLIENT_URL = 'https://chain-reaction-84i.pages.dev/';

const BROWSER_LAUNCHERS = { chromium, firefox, webkit };

class Player {
  constructor({ id, name, browserName = 'chromium', viewport = { width: 1440, height: 900 } } = {}) {
    this.id = id;
    this.name = name;
    this.browserName = browserName;
    this.viewport = viewport;

    this.browser = null;
    this.context = null;
    this.page = null;
    this.socket = null;

    this.code = null;
    this.playerId = null;
    this.sessionToken = null;

    // Raw socket events captured as { event, args, ts }
    this.events = [];
  }

  // ---------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------

  async launch() {
    const launcher = BROWSER_LAUNCHERS[this.browserName] || chromium;
    this.browser = await launcher.launch({ headless: true });
    this.context = await this.browser.newContext({ viewport: this.viewport });
    this.page = await this.context.newPage();
    await this.page.goto(CLIENT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  }

  async close() {
    try {
      if (this.socket) this.socket.disconnect();
    } catch {}
    try {
      if (this.page) await this.page.close();
    } catch {}
    try {
      if (this.context) await this.context.close();
    } catch {}
    try {
      if (this.browser) await this.browser.close();
    } catch {}
  }

  // ---------------------------------------------------------------------
  // Raw socket (for server-truth inspection / direct event driving)
  // ---------------------------------------------------------------------

  async connectRawSocket(serverUrl) {
    return new Promise((resolve, reject) => {
      this.socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
        reconnection: false,
      });

      const timer = setTimeout(() => reject(new Error(`${this.id}: raw socket connect timeout`)), 15000);

      this.socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      this.socket.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      this.socket.onAny((event, ...args) => {
        this.events.push({ event, args, ts: Date.now() });
      });
    });
  }

  /** Emits an event on the raw socket with an ack callback and resolves with the ack payload. */
  async emitRaw(event, payload = {}, timeoutMs = 10000) {
    if (!this.socket) throw new Error(`${this.id}: raw socket not connected`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${this.id}: ack timeout for ${event}`)),
        timeoutMs,
      );
      this.socket.emit(event, payload, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
    });
  }

  getEventsOfType(eventName) {
    return this.events.filter((e) => e.event === eventName);
  }

  /** Resolves once at least one event of this type has been recorded (polling the buffer). */
  async waitForEvent(eventName, timeoutMs = 15000) {
    const start = Date.now();
    const existing = this.getEventsOfType(eventName);
    if (existing.length > 0) return existing[existing.length - 1];

    return new Promise((resolve, reject) => {
      const check = () => {
        const matches = this.getEventsOfType(eventName);
        if (matches.length > 0) {
          resolve(matches[matches.length - 1]);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`${this.id}: timed out waiting for raw event "${eventName}"`));
          return;
        }
        setTimeout(check, 150);
      };
      check();
    });
  }

  /** Resolves once room:state (raw or seen via waitForPhase) reports the given phase. */
  async waitForPhase(phase, timeoutMs = 15000) {
    const start = Date.now();
    const check = () => {
      const states = this.getEventsOfType('room:state');
      const last = states[states.length - 1];
      if (last && last.args[0] && last.args[0].phase === phase) return true;
      return false;
    };

    if (check()) return;

    return new Promise((resolve, reject) => {
      const poll = () => {
        if (check()) {
          resolve();
          return;
        }
        if (Date.now() - start > timeoutMs) {
          const states = this.getEventsOfType('room:state');
          const last = states[states.length - 1];
          reject(
            new Error(
              `${this.id}: timed out waiting for phase "${phase}" (last seen: ${
                last ? last.args[0].phase : 'none'
              })`,
            ),
          );
          return;
        }
        setTimeout(poll, 150);
      };
      poll();
    });
  }

  // ---------------------------------------------------------------------
  // Browser-side session wiring
  // ---------------------------------------------------------------------

  /** Writes the {code, playerId, sessionToken} the client expects in localStorage, then navigates in. */
  async setStoredSession(code, playerId, sessionToken) {
    const normalized = code.trim().toUpperCase();
    await this.page.evaluate(
      ({ normalized, playerId, sessionToken }) => {
        const key = `exquisite-chain:session:${normalized}`;
        window.localStorage.setItem(
          key,
          JSON.stringify({ code: normalized, playerId, sessionToken }),
        );
      },
      { normalized, playerId, sessionToken },
    );
    await this.page.goto(`${CLIENT_URL}room/${normalized}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
  }

  // ---------------------------------------------------------------------
  // Browser-side UI actions
  // ---------------------------------------------------------------------

  async waitForText(text, timeoutMs = 15000) {
    await this.page.getByText(text, { exact: false }).first().waitFor({ timeout: timeoutMs });
  }

  async clickText(text, timeoutMs = 15000) {
    await this.page.getByText(text, { exact: false }).first().click({ timeout: timeoutMs });
  }

  async setReady(ready = true) {
    const label = ready ? /ready/i : /not ready/i;
    try {
      await this.page.getByRole('button', { name: label }).first().click({ timeout: 10000 });
    } catch {
      // Fall back to raw socket if the UI control can't be found/clicked.
      await this.emitRaw('room:ready', { ready });
    }
  }

  async writeSentence(text) {
    const textarea = this.page.locator('#write-input');
    await textarea.waitFor({ timeout: 15000 });
    await textarea.fill(text);
    await this.clickText('Fold & pass');
  }

  async drawSimpleStroke() {
    const canvas = this.page.locator('canvas[data-drawing]').first();
    await canvas.waitFor({ timeout: 15000 });
    const box = await canvas.boundingBox();
    if (!box) throw new Error(`${this.id}: drawing canvas has no bounding box`);

    const startX = box.x + box.width * 0.25;
    const startY = box.y + box.height * 0.25;
    const endX = box.x + box.width * 0.75;
    const endY = box.y + box.height * 0.75;

    await this.page.mouse.move(startX, startY);
    await this.page.mouse.down();
    await this.page.mouse.move((startX + endX) / 2, (startY + endY) / 2, { steps: 5 });
    await this.page.mouse.move(endX, endY, { steps: 5 });
    await this.page.mouse.up();
  }

  async submitInterpretation(text) {
    const textarea = this.page.locator('#interpret-input');
    await textarea.waitFor({ timeout: 15000 });
    await textarea.fill(text);
    await this.clickText('Fold & pass');
  }

  async goToVoting() {
    try {
      await this.clickText('Go to voting', 10000);
    } catch {
      // Already past reveal, or button not present yet — ignore.
    }
  }
}

module.exports = { Player, CLIENT_URL };