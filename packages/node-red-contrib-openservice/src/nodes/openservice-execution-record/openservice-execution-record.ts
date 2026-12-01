import type { Node, NodeAPI, NodeDef } from "node-red";

import { registerLookup } from "../../lib/lookup";
import { clientFor, FUNCTIONS } from "../../lib/client";
import { mergeParams, onInput } from "../../lib/node";

interface Config extends NodeDef {
  server: string;
  tenant: string;
  actingUser: string;
  schedule: string;
  description: string;
}

/**
 * Record a maintenance as performed (`openinc-openservice-record-execution`).
 * The plan comes from the settings, `msg.scheduleId`,
 * `msg.payload.scheduleId` or `msg.payload.scheduleOrigin`.
 */
module.exports = function (RED: NodeAPI) {
  // The editor pickers need the route before any node is deployed.
  registerLookup(RED);
  function OpenServiceExecutionRecord(this: Node, config: Config) {
    RED.nodes.createNode(this, config);
    onInput(RED, this, async (msg) => {
      const client = clientFor(RED, config, msg);
      const params = mergeParams(
        {
          scheduleId:
            config.schedule ||
            (typeof msg.scheduleId === "string" ? msg.scheduleId : undefined),
          description: config.description,
        },
        msg.payload,
      );
      const result = await client.run<{
        executionId: string;
        completedAt?: string;
      }>(FUNCTIONS.recordExecution, params);
      msg.payload = result;
      msg.executionId = result.executionId;
      return {
        msg,
        status: `${result.completedAt ? "abgeschlossen" : "eröffnet"} ${result.executionId}`,
      };
    });
  }
  RED.nodes.registerType(
    "openservice-execution-record",
    OpenServiceExecutionRecord,
  );
};
