const fs = require("fs");
const path = require("path");
const sim = require("./simulation-signal.js");

const ratesData = { base: "EUR", rates: { EUR: 1, USD: 1.25, CNY: 8 } };

describe("Décompte des simulations (simulation-signal.js)", () => {
  test("mêmes tranches que le worker", () => {
    const worker = fs.readFileSync(path.join(__dirname, "workers/store-telemetry.js"), "utf8");
    const block = worker.match(/const AMOUNT_BANDS = \[([\s\S]*?)\];/)[1];
    const workerBands = [...block.matchAll(/\[(\d+), (\d+|Infinity), "([^"]+)"\]/g)].map((m) => [
      Number(m[1]),
      m[2] === "Infinity" ? Infinity : Number(m[2]),
      m[3],
    ]);
    expect(sim.BANDS).toEqual(workerBands);
  });

  test("tranche calculée sur l'équivalent en euros, jamais sans taux", () => {
    expect(sim.amountBand(sim.eurEquivalent(150, "EUR", null))).toBe("100-200");
    expect(sim.amountBand(sim.eurEquivalent(250, "USD", ratesData))).toBe("200-300"); // 200 EUR
    expect(sim.amountBand(sim.eurEquivalent(8000, "CNY", ratesData))).toBe("1000-1500"); // 1 000 EUR
    expect(sim.eurEquivalent(100, "GBP", ratesData)).toBeNull();
    expect(sim.amountBand(0)).toBeNull();
    expect(sim.amountBand("abc")).toBeNull();
    expect(sim.amountBand(5000)).toBe("5000+");
  });

  test("montant de référence le plus proche", () => {
    expect([30, 149, 150, 349, 350, 749, 750, 9000].map(sim.amountRef)).toEqual([100, 100, 200, 200, 500, 500, 1000, 1000]);
    expect(sim.amountRef(null)).toBeNull();
  });

  describe("suivi des saisies", () => {
    let sent;
    let tracker;
    let rates;

    beforeEach(() => {
      jest.useFakeTimers();
      sent = [];
      rates = ratesData;
      tracker = sim.createTracker({ send: (p) => sent.push(p), getRates: () => rates });
    });

    afterEach(() => jest.useRealTimers());

    test("une saisie au clavier compte une seule simulation, 2 secondes après la dernière frappe", () => {
      for (const amount of ["2", "25", "250"]) {
        tracker.change("EUR", "XOF", amount);
        jest.advanceTimersByTime(500);
      }
      expect(sent).toEqual([]);
      jest.advanceTimersByTime(2000);
      expect(sent).toEqual([{ corridor: "EUR/XOF", band: "200-300", ref: 200 }]);
    });

    test("pas de double compte pour le même corridor et la même tranche", () => {
      tracker.change("EUR", "XOF", "250");
      jest.advanceTimersByTime(2000);
      tracker.change("EUR", "XOF", "260");
      jest.advanceTimersByTime(2000);
      tracker.change("EUR", "NGN", "260");
      jest.advanceTimersByTime(2000);
      expect(sent).toEqual([
        { corridor: "EUR/XOF", band: "200-300", ref: 200 },
        { corridor: "EUR/NGN", band: "200-300", ref: 200 },
      ]);
    });

    test("la page quittée avant le délai compte quand même la simulation", () => {
      tracker.change("USD", "NGN", "250");
      tracker.flush();
      expect(sent).toEqual([{ corridor: "USD/NGN", band: "200-300", ref: 200 }]);
      tracker.flush();
      expect(sent).toHaveLength(1);
    });

    test("rien n'est envoyé sans taux pour convertir, ni pour un montant ou des devises invalides", () => {
      rates = null;
      tracker.change("USD", "NGN", "250");
      jest.advanceTimersByTime(2000);
      rates = ratesData;
      tracker.change("EUR", "XOF", "");
      jest.advanceTimersByTime(2000);
      tracker.change("EUR", "<b>", "100");
      jest.advanceTimersByTime(2000);
      expect(sent).toEqual([]);
    });
  });

  test("respecte Global Privacy Control et Do Not Track", () => {
    for (const navigator of [{ globalPrivacyControl: true }, { doNotTrack: "1" }]) {
      const listeners = [];
      const win = {
        navigator,
        document: { readyState: "complete", getElementById: () => ({ addEventListener: (t) => listeners.push(t) }) },
        addEventListener: (t) => listeners.push(t),
        fetch: jest.fn(),
      };
      sim.start(win);
      expect(listeners).toEqual([]);
    }
  });

  test("ignore les changements faits par le script et n'envoie que corridor et tranche", () => {
    jest.useFakeTimers();
    const handlers = {};
    const values = { sourceCurrency: "EUR", targetCurrency: "XOF", sendAmount: "150" };
    const win = {
      navigator: {},
      __XAALYA_RATES_CACHE__: ratesData,
      document: {
        readyState: "complete",
        addEventListener: (type, fn) => (handlers[`document:${type}`] = fn),
        getElementById: (id) => ({
          selectedOptions: [{ dataset: { pays: "FR" } }],
          get value() {
            return values[id];
          },
          addEventListener: (type, fn) => (handlers[`${id}:${type}`] = fn),
        }),
      },
      addEventListener: () => {},
      fetch: jest.fn(() => Promise.resolve()),
    };
    sim.start(win);
    handlers["sendAmount:input"]({ isTrusted: false });
    jest.advanceTimersByTime(3000);
    expect(win.fetch).not.toHaveBeenCalled();

    handlers["sendAmount:input"]({ isTrusted: true });
    jest.advanceTimersByTime(2000);
    expect(win.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = win.fetch.mock.calls[0];
    expect(url).toBe("https://xaalya-store-telemetry.xaalya.workers.dev/sim");
    expect(JSON.parse(init.body)).toEqual({ corridor: "EUR/XOF", band: "100-200", ref: 200, depart: "FR", arrivee: "FR" });
    expect(init.credentials).toBe("omit");

    // Départ vers un opérateur : compté une fois, même après un double clic.
    const lien = { dataset: { operator: "wise", rail: "banque" } };
    const clic = { isTrusted: true, target: { closest: () => lien } };
    handlers["document:click"]({ ...clic, isTrusted: false });
    handlers["document:click"](clic);
    handlers["document:click"](clic);
    expect(win.fetch).toHaveBeenCalledTimes(2);
    const [clickUrl, clickInit] = win.fetch.mock.calls[1];
    expect(clickUrl).toBe(sim.CLICK_ENDPOINT);
    expect(JSON.parse(clickInit.body)).toEqual({ corridor: "EUR/XOF", ref: 200, operator: "wise", rail: "banque", depart: "FR", arrivee: "FR" });
    jest.useRealTimers();
  });
});
