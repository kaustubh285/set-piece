import { describe, expect, test } from "bun:test";
import {
  CEILING, MAX_BIDS, promoteYouth, signFreeAgent, SQUAD_MAX, createSeason, ledgerNet, listMarket, makeOffer, marketValue, nextSeason, overall, quickWeek, renewContract, sellPlayer, sellQuote,
  tierOf, transferAsk, userTeam, userTier, wageBill, windowKey, windowNote, type Player, type SeasonState,
} from "../src";

const rich = (s: SeasonState) => {
  s.club.cash = 500e6;
  s.club.wageBudget = 1e9;
  return s;
};
const afford = (s: SeasonState, f: Parameters<typeof listMarket>[1] = {}) =>
  listMarket(s, { ...f, limit: 400 }).find((r) => !transferAsk(s, r.player.id)!.blocked);
const total = (s: SeasonState) => s.teams.reduce((n, t) => n + t.players.length, 0);
const finish = (s: SeasonState) => {
  s = { ...s, board: { ...s.board, canSack: false } };
  while (s.phase === "season") s = quickWeek(s);
  return s;
};

describe("the window", () => {
  test("it is open early, in winter and in the off-season, and shut in between", () => {
    let s = createSeason("win");
    expect(windowKey(s)).not.toBeNull();
    s = { ...s, board: { ...s.board, canSack: false } };
    for (let i = 0; i < 4; i++) s = quickWeek(s);
    expect(windowKey(s)).toBeNull();
    expect(windowNote(s).open).toBe(false);
    for (let i = 4; i < 15; i++) s = quickWeek(s);
    expect(windowKey(s)).not.toBeNull();
    for (let i = 15; i < 19; i++) s = quickWeek(s);
    expect(windowKey(s)).toBeNull();
    s = finish(s);
    expect(windowKey(s)).not.toBeNull();
  });

  test("a bid in a shut window is refused before anything happens", () => {
    let s = rich(createSeason("shut"));
    s = { ...s, board: { ...s.board, canSack: false } };
    for (let i = 0; i < 6; i++) s = quickWeek(s);
    rich(s);
    const row = listMarket(s)[0]!;
    const cash = s.club.cash;
    const r = makeOffer(s, row.player.id, row.fee * 2, 2);
    expect(r.ok).toBe(false);
    expect(r.note).toContain("shut");
    expect(s.club.cash).toBe(cash);
  });
});

describe("prices", () => {
  test("a better player costs more, and a younger or longer-contracted one costs more than an older one", () => {
    const s = createSeason("price");
    const base: Player = { ...userTeam(s).players[0]! };
    const lift = (p: Player, by: number): Player => ({ ...p, attrs: Object.fromEntries(Object.entries(p.attrs).map(([k, v]) => [k, Math.min(20, v + by)])) as unknown as Player["attrs"] });
    expect(marketValue(s, lift(base, 3))).toBeGreaterThan(marketValue(s, base));
    expect(marketValue(s, { ...base, age: 21 })).toBeGreaterThan(marketValue(s, { ...base, age: 33 }));
    expect(marketValue(s, { ...base, contract: { wage: 1, expires: s.year + 3 } })).toBeGreaterThan(marketValue(s, { ...base, contract: { wage: 1, expires: s.year } }));
  });

  test("value does not depend on which tier the player is in, only on the player", () => {
    const s = createSeason("scale");
    const p = userTeam(s).players[0]!;
    const before = marketValue(s, p);
    const moved = { ...s, userTeamId: s.tiers[0]![0]! };
    expect(marketValue(moved, p)).toBe(before);
  });

  test("the market list is filtered, sorted and never includes your own players", () => {
    const s = createSeason("list");
    const mine = new Set(userTeam(s).players.map((p) => p.id));
    const all = listMarket(s, { limit: 500 });
    expect(all.some((r) => mine.has(r.player.id))).toBe(false);
    expect(listMarket(s, { tier: 3, pos: "GK" }).every((r) => r.tier === 3 && r.player.pos === "GK")).toBe(true);
    expect(listMarket(s, { maxAge: 22 }).every((r) => (r.player.age ?? 0) <= 22)).toBe(true);
    const cheap = listMarket(s, { sort: "fee", limit: 30 });
    for (let i = 1; i < cheap.length; i++) expect(cheap[i]!.fee).toBeGreaterThanOrEqual(cheap[i - 1]!.fee);
    expect(listMarket(s, { maxFee: 100_000, limit: 500 }).every((r) => r.fee <= 100_000)).toBe(true);
  });
});

describe("buying", () => {
  test("a bid at the asking price always goes through, and money, squad and ledger all move together", () => {
    const s = rich(createSeason("buy"));
    const row = afford(s, { tier: 3 })!;
    const ask = transferAsk(s, row.player.id)!;
    const cash = s.club.cash, n = total(s), mine = userTeam(s).players.length, sellerN = ask.seller.players.length;
    const r = makeOffer(s, row.player.id, ask.fee, 3);
    expect(r.ok).toBe(true);
    expect(s.club.cash).toBe(cash - ask.fee);
    expect(s.club.ledger.feesOut).toBe(ask.fee);
    expect(userTeam(s).players.length).toBe(mine + 1);
    expect(ask.seller.players.length).toBe(sellerN);
    expect(total(s)).toBe(n + 1);
    const p = userTeam(s).players.find((x) => x.id === row.player.id)!;
    expect(p.contract).toEqual({ wage: ask.wage, expires: s.year + 3 });
    expect(p.apps).toBe(0);
    expect(p.fromAcademy).toBe(false);
    expect(transferAsk(s, row.player.id)).toBeNull();
    expect(ledgerNet(s.club.ledger)).toBeLessThan(0);
  });

  test("a lowball bid is rejected, says close or far, and talks end after the bid limit", () => {
    const s = rich(createSeason("lowball"));
    const row = afford(s, { tier: 3 })!;
    const id = row.player.id;
    const cash = s.club.cash;
    const hints = new Set<string>();
    for (let i = 0; i < MAX_BIDS; i++) {
      const r = makeOffer(s, id, 1000, 2);
      expect(r.ok).toBe(false);
      hints.add(r.hint ?? "");
    }
    expect(hints.has("far")).toBe(true);
    expect(s.club.cash).toBe(cash);
    const ended = makeOffer(s, id, 1e9, 2);
    expect(ended.ok).toBe(false);
    expect(ended.note).toContain("ended talks");
    expect(transferAsk(s, id)!.bidsLeft).toBe(0);
  });

  test("the sensible price to pay sits between half the ask and the ask: haggling can save money", () => {
    let saved = 0, tried = 0;
    for (let i = 0; i < 30; i++) {
      const s = rich(createSeason(`hag${i}`));
      const row = afford(s, { tier: 3 });
      if (!row) continue;
      const ask = transferAsk(s, row.player.id)!;
      tried++;
      if (makeOffer(s, row.player.id, Math.round(ask.fee * 0.9), 2).ok) saved++;
    }
    expect(tried).toBeGreaterThan(20);
    expect(saved).toBeGreaterThan(3);
    expect(saved).toBeLessThan(tried);
  });

  test("being unable to afford the fee or the wages stops the deal before any money moves", () => {
    const s = createSeason("broke");
    s.club.cash = 1000;
    s.club.wageBudget = 1e9;
    const row = afford(s, { tier: 3 })!;
    const before = JSON.stringify(s.club);
    expect(makeOffer(s, row.player.id, row.fee, 2).note).toContain("cannot afford");
    expect(JSON.stringify(s.club)).toBe(before);
    const t = createSeason("wagecap");
    t.club.cash = 1e9;
    t.club.wageBudget = wageBill(userTeam(t));
    const r2 = afford(t, { tier: 3 })!;
    expect(makeOffer(t, r2.player.id, r2.fee, 2).note).toContain("wage budget");
  });

  test("a full squad cannot sign anyone", () => {
    const s = rich(createSeason("full"));
    const row = afford(s, { tier: 3 })!;
    while (userTeam(s).players.length < SQUAD_MAX) userTeam(s).players.push({ ...userTeam(s).players[0]!, id: `x${userTeam(s).players.length}` });
    expect(makeOffer(s, row.player.id, row.fee * 2, 2).note).toContain("full");
  });

  test("players will not drop two levels, and stars want higher football than a small club gives", () => {
    const s = rich(createSeason("tiers"));
    const top = listMarket(s, { tier: 0, limit: 400 });
    expect(top.length).toBeGreaterThan(0);
    for (const r of top.slice(0, 40)) {
      const a = transferAsk(s, r.player.id)!;
      expect(a.blocked).not.toBeNull();
    }
    const stars = listMarket(s, { tier: 3, limit: 400 }).filter((r) => overall(r.player) > CEILING[3]!);
    for (const r of stars) expect(transferAsk(s, r.player.id)!.blocked).toContain("higher-level");
  });

  test("a seller signs a replacement at once, so squads keep their size and every club keeps two keepers", () => {
    for (const pos of ["GK", "DF", "MF", "FW"] as const) {
      const s = rich(createSeason(`spare-${pos}`));
      const row = afford(s, { tier: 3, pos })!;
      expect(row).toBeDefined();
      const seller = transferAsk(s, row.player.id)!.seller;
      const size = seller.players.length;
      const gks = seller.players.filter((p) => p.pos === "GK").length;
      const ids = new Set(s.teams.flatMap((t) => t.players.map((p) => p.id)));
      expect(makeOffer(s, row.player.id, transferAsk(s, row.player.id)!.fee, 2).ok).toBe(true);
      expect(seller.players.length).toBe(size);
      expect(seller.players.filter((p) => p.pos === "GK").length).toBeGreaterThanOrEqual(Math.min(2, gks));
      const after = s.teams.flatMap((t) => t.players.map((p) => p.id));
      expect(new Set(after).size).toBe(after.length);
      const added = after.filter((id) => !ids.has(id));
      expect(added.length).toBe(1);
    }
  });

  test("selling two players from one club in a row never reuses a replacement's id", () => {
    const s = rich(createSeason("twice"));
    const rows = listMarket(s, { tier: 3, limit: 400 }).filter((r) => !transferAsk(s, r.player.id)!.blocked);
    const club = rows[0]!.team.id;
    const same = rows.filter((r) => r.team.id === club).slice(0, 3);
    for (const r of same) makeOffer(s, r.player.id, transferAsk(s, r.player.id)!.fee, 2);
    const ids = s.teams.flatMap((t) => t.players.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("the key players of a club cost half as much again", () => {
    const s = createSeason("key");
    const team = s.teams.find((t) => t.id !== s.userTeamId)!;
    const best = [...team.players].sort((a, b) => overall(b) - overall(a))[0]!;
    const worst = [...team.players].sort((a, b) => overall(a) - overall(b))[0]!;
    expect(transferAsk(s, best.id)!.key).toBe(true);
    expect(transferAsk(s, worst.id)!.key).toBe(false);
    expect(transferAsk(s, best.id)!.fee / marketValue(s, best)).toBeGreaterThan(transferAsk(s, worst.id)!.fee / marketValue(s, worst));
  });
});

describe("selling", () => {
  test("the players you start with can be sold from day one", () => {
    const s = createSeason("day-one");
    for (const p of userTeam(s).players) expect(sellQuote(s, p.id).blocked).toBeNull();
  });

  test("a free agent or a promoted graduate is also held for the season they arrive", () => {
    const s = rich(createSeason("held"));
    const fa = s.freeAgents[0]!;
    expect(signFreeAgent(s, fa.id).ok).toBe(true);
    expect(sellQuote(s, fa.id).blocked).toContain("only just arrived");
    const y = s.academy[0]!;
    expect(promoteYouth(s, y.id).ok).toBe(true);
    expect(sellQuote(s, y.id).blocked).toContain("promoted");
  });

  test("a sale moves the player to another club, brings in cash, and is booked in the ledger", () => {
    const s = createSeason("sell");
    const p = userTeam(s).players[0]!;
    const q = sellQuote(s, p.id);
    expect(q.blocked).toBeNull();
    const cash = s.club.cash, n = total(s);
    const r = sellPlayer(s, p.id);
    expect(r.ok).toBe(true);
    expect(s.club.cash).toBe(cash + q.fee);
    expect(s.club.ledger.feesIn).toBe(q.fee);
    expect(userTeam(s).players.some((x) => x.id === p.id)).toBe(false);
    expect(s.lineup.includes(p.id)).toBe(false);
    expect(q.buyer!.players.some((x) => x.id === p.id)).toBe(true);
    expect(total(s)).toBe(n);
  });

  test("you always get less than the asking price for the same player, so flipping never pays", () => {
    for (let i = 0; i < 15; i++) {
      const s = createSeason(`flip${i}`);
      for (const p of userTeam(s).players) {
        const sale = sellQuote(s, p.id).fee;
        const value = marketValue(s, p);
        expect(sale).toBeLessThanOrEqual(Math.round(value * 1.05) + 1000);
        // What a rival would ask for the same man is at least his value.
        expect(Math.round(value * 1.2 / 1000) * 1000).toBeGreaterThan(sale);
      }
    }
  });

  test("a new signing, a fresh graduate, and a thin squad cannot be sold", () => {
    const s = rich(createSeason("block"));
    const row = afford(s, { tier: 3 })!;
    makeOffer(s, row.player.id, transferAsk(s, row.player.id)!.fee, 2);
    expect(sellQuote(s, row.player.id).blocked).toContain("only just arrived");
    const t = createSeason("thin");
    userTeam(t).players = userTeam(t).players.slice(0, 17);
    expect(sellQuote(t, userTeam(t).players[0]!.id).blocked).toContain("at least");
  });
});

describe("transfers across a career", () => {
  test("a career with buying and selling stays valid and deterministic, and players are never duplicated", () => {
    const run = () => {
      let s = createSeason("career-tx");
      s = { ...s, board: { ...s.board, canSack: false } };
      for (let y = 0; y < 3; y++) {
        rich(s);
        const row = afford(s, { tier: userTier(s), maxAge: 26 });
        if (row) makeOffer(s, row.player.id, transferAsk(s, row.player.id)!.fee, 2);
        s = finish(s);
        for (const id of [...s.offseason!.expiring]) renewContract(s, id, 2);
        s = nextSeason(s);
      }
      const ids = s.teams.flatMap((t) => t.players.map((p) => p.id));
      expect(new Set(ids).size).toBe(ids.length);
      for (const t of s.teams) expect(t.players.length).toBeLessThanOrEqual(SQUAD_MAX);
      for (const t of s.tiers.flat()) expect(tierOf(s, t)).toBeGreaterThanOrEqual(0);
      return JSON.stringify([s.club.cash, userTeam(s).players.map((p) => p.id), s.tiers]);
    };
    expect(run()).toBe(run());
  });
});
