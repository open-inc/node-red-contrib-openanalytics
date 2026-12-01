// The demo simulations over weeks of simulated time, against the mock server:
// do they produce a plausible, consistent history?
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

import { createMockParse } from "./mock-parse.mjs";

const require = createRequire(import.meta.url);
const { OpenServiceClient } = require("../dist/lib/client.js");
const { ensureDemoWorld } = require("../dist/lib/demo/masterdata.js");
const { ticketTick, scenarioKeyOf } = require("../dist/lib/demo/tickets.js");
const {
  maintenanceTick,
  nextDue,
  delayDays,
} = require("../dist/lib/demo/maintenance.js");
const { isWorkingTime, berlinIso } = require("../dist/lib/demo/random.js");
const { DEMO_PLANS, DEMO_SCENARIOS } = require("../dist/lib/demo/catalogue.js");

const DAY = 86400000;

/** Seeded PRNG, so a failing run can be reproduced. */
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function setup() {
  const mock = createMockParse();
  const url = await mock.listen();
  // Uses openinc-parse's own API layer, as the nodes do.
  const {
    initParseApi,
  } = require("@openinc/node-red-contrib-openinc-parse/dist/nodes/shared/parse-api.js");
  const server = {
    serverUrl: url,
    appId: "app",
    useMasterKey: true,
    credentials: { masterKey: "mk" },
  };
  initParseApi(server);
  for (const [category, order] of [
    ["inbox", 1],
    ["active", 2],
    ["pending", 3],
    ["done", 4],
    ["cancelled", 5],
  ]) {
    mock.insert("OD3_Service_Status", {
      category,
      order,
      deleted: false,
      tenant: mock.ptr("OD3_Tenant", "T1"),
    });
  }
  const client = new OpenServiceClient(server, "T1", "U1");
  const world = await ensureDemoWorld(
    client,
    { ownerId: "U1", technicianIds: ["U2", "U3"] },
    { refresh: true },
  );
  return { mock, client, world };
}

describe("ticket simulation", () => {
  it("raises and works tickets through valid transitions", async () => {
    const { mock, client, world } = await setup();
    const random = mulberry32(7);
    const options = {
      reporterIds: ["U1"],
      technicianIds: ["U2", "U3"],
      newTicketChance: 40,
      progressChance: 50,
      maxOpen: 6,
      maxChanges: 3,
    };
    for (let tick = 0; tick < 150; tick++) {
      const result = await ticketTick(client, world, options, random);
      assert.ok(result.open <= options.maxOpen);
    }
    const tickets = mock.rows("OD3_Service_Ticket");
    const statuses = new Map(
      mock.rows("OD3_Service_Status").map((s) => [s.objectId, s.category]),
    );
    const byCategory = {};
    for (const ticket of tickets) {
      const category = statuses.get(ticket.status.objectId);
      byCategory[category] = (byCategory[category] ?? 0) + 1;
      assert.ok(
        DEMO_SCENARIOS.some((s) => s.key === scenarioKeyOf(ticket.origin)),
      );
      if (category === "done" && ticket.failureStart) {
        assert.ok(ticket.failureEnd, "a closed failure has an end");
        assert.ok(ticket.actualDuration > 0);
      }
      if (category !== "inbox" && category !== "cancelled") {
        assert.ok(ticket.assignedUsers?.length, "worked tickets are assigned");
      }
    }
    assert.ok(tickets.length > 20, `created ${tickets.length}`);
    assert.ok(byCategory.done > 10, JSON.stringify(byCategory));
    assert.ok(mock.rows("OD3_Chat_Message").length > tickets.length);
    // One open ticket per scenario at a time.
    const openKeys = tickets
      .filter(
        (t) => !["done", "cancelled"].includes(statuses.get(t.status.objectId)),
      )
      .map((t) => scenarioKeyOf(t.origin));
    assert.equal(new Set(openKeys).size, openKeys.length);
    await mock.close();
  });
});

describe("maintenance simulation", () => {
  it("performs each plan once per occurrence, with its punctuality", async () => {
    const { mock, client, world } = await setup();
    const random = mulberry32(11);
    const start = Date.now();
    const options = {
      technicianIds: ["U2", "U3"],
      findingChance: 10,
      oneOffChance: 0,
    };
    // 120 days, a tick every 4 hours.
    for (let t = 0; t <= 120 * 6; t++) {
      await maintenanceTick(
        client,
        world,
        options,
        random,
        new Date(start + t * 4 * 3600 * 1000),
      );
    }
    const executions = mock.rows("OD3_Service_Schedule_Execution");
    for (const plan of DEMO_PLANS) {
      const id = world.plans[plan.key];
      const own = executions.filter((e) => e.schedule.objectId === id);
      const occurrences = own.map((e) => e.occurrence.iso);
      assert.equal(
        new Set(occurrences).size,
        occurrences.length,
        `${plan.key}: an occurrence settled twice`,
      );
      const expected = Math.floor((120 - plan.firstInDays) / plan.intervalDays);
      assert.ok(
        own.length >= expected - 1 && own.length <= expected + 1,
        `${plan.key}: ${own.length} executions, expected ~${expected}`,
      );
      for (const execution of own) {
        const late =
          (Date.parse(execution.completedAt.iso) -
            Date.parse(execution.occurrence.iso)) /
          DAY;
        assert.ok(late >= 0, `${plan.key}: performed before it was due`);
        if (plan.punctuality === "steady") assert.ok(late < 1.2, `${late}`);
        if (plan.punctuality === "late") assert.ok(late >= 2, `${late}`);
      }
    }
    assert.ok(
      mock.rows("OD3_Service_Ticket").some((t) => /finding-/.test(t.origin)),
      "some maintenance raised a finding",
    );
    await mock.close();
  });

  it("picks up at the latest due appointment after a pause", () => {
    const now = new Date("2026-06-01T12:00:00Z");
    const plan = {
      cadence: { rrule: "FREQ=WEEKLY", dtstart: "2026-01-05T06:00:00Z" },
    };
    const last = { occurrence: { iso: "2026-01-05T06:00:00.000Z" } };
    const due = nextDue(plan, 7, last, now);
    assert.ok(due <= now && due.getTime() + 7 * DAY > now.getTime());
  });

  it("performs a one-off once", () => {
    const plan = {
      cadence: { rrule: "FREQ=DAILY;COUNT=1", dtstart: "2026-01-05T06:00:00Z" },
    };
    assert.equal(
      nextDue(plan, undefined, undefined, new Date())?.toISOString(),
      "2026-01-05T06:00:00.000Z",
    );
    assert.equal(
      nextDue(plan, undefined, { occurrence: {} }, new Date()),
      undefined,
    );
  });

  it("keeps the delay inside the interval", () => {
    for (let i = 0; i < 200; i++) {
      assert.ok(delayDays("erratic", `p${i}`, 7) <= 4.9);
    }
  });
});

describe("clock", () => {
  it("knows Berlin working hours across DST", () => {
    assert.equal(isWorkingTime(new Date("2026-11-19T06:30:00Z")), true); // Thu 07:30
    assert.equal(isWorkingTime(new Date("2026-11-19T21:30:00Z")), false); // Thu 22:30
    assert.equal(isWorkingTime(new Date("2026-11-21T10:00:00Z")), false); // Sat
    assert.equal(isWorkingTime(new Date("2026-07-01T04:30:00Z")), true); // Wed 06:30 CEST
  });

  it("writes plan starts with the offset in force", () => {
    assert.match(
      berlinIso(new Date("2026-11-19T12:00:00Z"), 0, 7),
      /T07:00:00\+01:00$/,
    );
    assert.match(
      berlinIso(new Date("2026-07-01T12:00:00Z"), 0, 7),
      /T07:00:00\+02:00$/,
    );
  });
});
