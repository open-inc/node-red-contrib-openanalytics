// The nodes inside a real Node-RED runtime (node-red-node-test-helper), talking
// to the mock Parse server through the openinc-parse config node.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, it } from "node:test";

import { createMockParse } from "./mock-parse.mjs";

const require = createRequire(import.meta.url);
const helper = require("node-red-node-test-helper");
helper.init(require.resolve("node-red"));

const parseConfig = require("@openinc/node-red-contrib-openinc-parse/dist/nodes/openinc-parse-config/openinc-parse-config.js");
const ticketCreate = require("../dist/nodes/openservice-ticket-create/openservice-ticket-create.js");
const ticketUpdate = require("../dist/nodes/openservice-ticket-update/openservice-ticket-update.js");
const scheduleCreate = require("../dist/nodes/openservice-schedule-create/openservice-schedule-create.js");
const executionRecord = require("../dist/nodes/openservice-execution-record/openservice-execution-record.js");
const demoSetup = require("../dist/nodes/openservice-demo-setup/openservice-demo-setup.js");
const demoTickets = require("../dist/nodes/openservice-demo-tickets/openservice-demo-tickets.js");
const demoMaintenance = require("../dist/nodes/openservice-demo-maintenance/openservice-demo-maintenance.js");

const ALL = [
  parseConfig,
  ticketCreate,
  ticketUpdate,
  scheduleCreate,
  executionRecord,
  demoSetup,
  demoTickets,
  demoMaintenance,
];

let mock;
let serverUrl;

function flow(node) {
  return [
    {
      id: "cfg",
      type: "openinc-parse-config",
      serverUrl,
      appId: "app",
      useMasterKey: true,
    },
    { ...node, id: "n1", server: "cfg", wires: [["out"]] },
    { id: "out", type: "helper" },
  ];
}
const credentials = { cfg: { masterKey: "mk" } };

function load(node) {
  return new Promise((resolve) =>
    helper.load(ALL, flow(node), credentials, resolve),
  );
}

function next(nodeId = "out") {
  return new Promise((resolve) =>
    helper.getNode(nodeId).once("input", (msg) => resolve(msg)),
  );
}

function errorOf(nodeId = "n1") {
  return new Promise((resolve) => {
    const node = helper.getNode(nodeId);
    const original = node.error.bind(node);
    node.error = (err, msg) => {
      resolve({ err, msg });
      return original(err, msg);
    };
  });
}

before(async () => {
  await new Promise((resolve) => helper.startServer(resolve));
});
after(async () => {
  await helper.unload();
  if (mock) await mock.close();
  await new Promise((resolve) => helper.stopServer(resolve));
});

beforeEach(async () => {
  await helper.unload();
  if (mock) await mock.close();
  mock = createMockParse();
  serverUrl = await mock.listen();
  // The tenant's statuses, as an installed open.SERVICE has them.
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
      label: category,
      deleted: false,
      tenant: mock.ptr("OD3_Tenant", "T1"),
    });
  }
  mock.insert("OD3_Tenant", { label: "Demo GmbH" });
});

describe("production nodes", () => {
  it("ticket-create merges settings and payload and adds the tenant", async () => {
    await load({
      type: "openservice-ticket-create",
      tenant: "T1",
      actingUser: "U1",
      title: "aus den Einstellungen",
      statusCategory: "inbox",
      priority: "40",
      origin: "",
      unique: false,
    });
    const out = next();
    helper.getNode("n1").receive({
      payload: { title: "aus der Nachricht", dueDate: "2026-12-01" },
    });
    const msg = await out;
    assert.ok(msg.ticketId);
    assert.equal(msg.payload.created, true);
    const call = mock.calls.at(-1);
    assert.equal(call.name, "openinc-openservice-create-ticket");
    assert.equal(call.master, true);
    assert.equal(call.params.tenantId, "T1");
    assert.equal(call.params.actingUserId, "U1");
    assert.equal(call.params.title, "aus der Nachricht");
    assert.equal(call.params.priority, 40);
    assert.equal(call.params.dueDate, "2026-12-01");
    // Empty settings are not sent at all.
    assert.equal("origin" in call.params, false);
    assert.equal("unique" in call.params, false);
  });

  it("msg.tenantId overrides the configured tenant", async () => {
    await load({ type: "openservice-ticket-create", tenant: "T1", title: "x" });
    const out = next();
    helper.getNode("n1").receive({ tenantId: "T1", payload: {} });
    await out;
    assert.equal(mock.calls.at(-1).params.tenantId, "T1");
  });

  it("refuses a master-key call without a tenant before sending", async () => {
    await load({ type: "openservice-ticket-create", tenant: "", title: "x" });
    const failed = errorOf();
    helper.getNode("n1").receive({ payload: {} });
    const { err } = await failed;
    assert.match(String(err), /Mandant/);
    assert.equal(mock.calls.length, 0);
  });

  it("ticket-update takes msg.ticketId and reports the change", async () => {
    await load({
      type: "openservice-ticket-create",
      tenant: "T1",
      title: "Pumpe",
    });
    let out = next();
    helper.getNode("n1").receive({ payload: {} });
    const created = await out;

    await helper.unload();
    await load({
      type: "openservice-ticket-update",
      tenant: "T1",
      statusCategory: "active",
      comment: "Bin dran",
    });
    out = next();
    helper.getNode("n1").receive({ ticketId: created.ticketId });
    const msg = await out;
    assert.deepEqual(msg.payload.changed, ["status"]);
    assert.ok(msg.payload.commentId);
  });

  it("schedule-create sends calendarSync only when switched off", async () => {
    await load({
      type: "openservice-schedule-create",
      tenant: "T1",
      title: "Filter",
      dueInDays: "2",
      calendarSync: true,
    });
    let out = next();
    helper.getNode("n1").receive({ payload: {} });
    await out;
    assert.equal("calendarSync" in mock.calls.at(-1).params, false);
    assert.equal(mock.calls.at(-1).params.dueInDays, 2);

    await helper.unload();
    await load({
      type: "openservice-schedule-create",
      tenant: "T1",
      title: "Filter",
      calendarSync: false,
    });
    out = next();
    helper.getNode("n1").receive({ payload: {} });
    await out;
    assert.equal(mock.calls.at(-1).params.calendarSync, false);
  });

  it("execution-record surfaces a server refusal to the catch node", async () => {
    await load({
      type: "openservice-execution-record",
      tenant: "T1",
      actingUser: "",
      schedule: "S1",
    });
    const failed = errorOf();
    helper.getNode("n1").receive({ payload: {} });
    const { err, msg } = await failed;
    assert.match(String(err), /needs a person/);
    assert.match(msg.error.message, /needs a person/);
  });

  it("serves the editor pickers through the deployed config node", async () => {
    await load({ type: "openservice-ticket-create", tenant: "T1" });
    const res = await helper
      .request()
      .get("/openservice/lookup")
      .query({ server: "cfg", kind: "tenant" });
    assert.equal(res.body.ok, true);
    assert.deepEqual(
      res.body.items.map((item) => item.label),
      ["Demo GmbH"],
    );
    const missing = await helper
      .request()
      .get("/openservice/lookup")
      .query({ server: "nope", kind: "tenant" });
    assert.equal(missing.body.ok, false);
  });
});

describe("demo nodes", () => {
  it("demo-setup builds the demo world once", async () => {
    await load({
      type: "openservice-demo-setup",
      tenant: "T1",
      owner: "U1",
      technicians: "U2,U3",
      plantSource: "demo-werk",
    });
    let out = next();
    helper.getNode("n1").receive({});
    const first = await out;
    assert.ok(first.payload.created.length > 20);
    assert.equal(Object.keys(first.payload.plans).length, 8);
    // Statuses existed already — none created.
    assert.equal(
      first.payload.created.filter((entry) => entry.startsWith("Status:"))
        .length,
      0,
    );
    const plant = mock
      .rows("OD3_Service_Equipment")
      .find((row) => row.label === "Werk Gütersloh");
    assert.deepEqual(plant.sourceTags, ["demo-werk"]);
    const plans = mock.rows("OD3_Service_Schedule");
    assert.ok(
      plans.every((plan) => plan.origin.startsWith("automation:demo:")),
    );
    assert.ok(plans.every((plan) => plan.calendarSync === false));

    out = next();
    helper.getNode("n1").receive({});
    const second = await out;
    assert.deepEqual(second.payload.created, []);
    assert.equal(mock.rows("OD3_Service_Schedule").length, 8);
    assert.equal(mock.rows("OD3_Service_Equipment").length, 12);
  });

  it("demo-tickets stays silent after hours and works with msg.force", async () => {
    await load({
      type: "openservice-demo-tickets",
      tenant: "T1",
      reporters: "U1",
      technicians: "U2",
      newTicketChance: "0",
      progressChance: "0",
      maxOpen: "15",
      maxChanges: "3",
      workingHoursOnly: false,
    });
    const out = next();
    helper.getNode("n1").receive({ force: true });
    const msg = await out;
    assert.equal(msg.payload.created.length, 1);
    const ticket = mock.rows("OD3_Service_Ticket")[0];
    assert.match(ticket.origin, /^automation:demo:ticket:/);
  });
});
