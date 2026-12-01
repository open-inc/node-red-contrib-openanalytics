import type { Node, NodeAPI, NodeDef } from "node-red";

import { registerLookup } from "../../lib/lookup";
import { clientFor, FUNCTIONS } from "../../lib/client";
import { mergeParams, numberSetting, onInput } from "../../lib/node";

interface Config extends NodeDef {
  server: string;
  tenant: string;
  actingUser: string;
  template: string;
  equipment: string;
  title: string;
  dueInDays: string;
  origin: string;
  unique: boolean;
  calendarSync: boolean;
}

/**
 * Create an open.SERVICE maintenance plan (`openinc-openservice-create-schedule`)
 * — a single appointment (`dueInDays` / `msg.payload.due`) or recurring
 * (`msg.payload.cadence`, or the template's cadence from `startAt`).
 */
module.exports = function (RED: NodeAPI) {
  // The editor pickers need the route before any node is deployed.
  registerLookup(RED);
  function OpenServiceScheduleCreate(this: Node, config: Config) {
    RED.nodes.createNode(this, config);
    onInput(RED, this, async (msg) => {
      const client = clientFor(RED, config, msg);
      const params = mergeParams(
        {
          templateId: config.template,
          equipmentId: config.equipment,
          title: config.title,
          dueInDays: numberSetting(config.dueInDays),
          origin: config.origin,
          unique: config.unique || undefined,
          // Only sent when switched off — the server syncs by default.
          calendarSync: config.calendarSync === false ? false : undefined,
        },
        msg.payload,
      );
      const result = await client.run<{
        scheduleId: string;
        created: boolean;
        due?: string;
      }>(FUNCTIONS.createSchedule, params);
      msg.payload = result;
      msg.scheduleId = result.scheduleId;
      return {
        msg,
        status: `${result.created ? "angelegt" : "vorhanden"} ${result.scheduleId}`,
      };
    });
  }
  RED.nodes.registerType(
    "openservice-schedule-create",
    OpenServiceScheduleCreate,
  );
};
