import type { Node, NodeAPI, NodeDef } from "node-red";

import { registerLookup } from "../../lib/lookup";
import { clientFor, FUNCTIONS } from "../../lib/client";
import { mergeParams, onInput } from "../../lib/node";

interface Config extends NodeDef {
  server: string;
  tenant: string;
  actingUser: string;
  statusCategory: string;
  comment: string;
}

/**
 * Change an open.SERVICE ticket (`openinc-openservice-update-ticket`): status,
 * fields, failure window, comment. The ticket comes from `msg.payload.ticketId`,
 * `msg.ticketId` or `msg.payload.origin`.
 */
module.exports = function (RED: NodeAPI) {
  // The editor pickers need the route before any node is deployed.
  registerLookup(RED);
  function OpenServiceTicketUpdate(this: Node, config: Config) {
    RED.nodes.createNode(this, config);
    onInput(RED, this, async (msg) => {
      const client = clientFor(RED, config, msg);
      const params = mergeParams(
        {
          ticketId: typeof msg.ticketId === "string" ? msg.ticketId : undefined,
          statusCategory: config.statusCategory,
          comment: config.comment,
        },
        msg.payload,
      );
      const result = await client.run<{
        ticketId: string;
        changed: string[];
        commentId?: string;
      }>(FUNCTIONS.updateTicket, params);
      msg.payload = result;
      msg.ticketId = result.ticketId;
      const what = [
        result.changed.length ? result.changed.join(", ") : "",
        result.commentId ? "Kommentar" : "",
      ]
        .filter(Boolean)
        .join(" + ");
      return { msg, status: what || "keine Änderung" };
    });
  }
  RED.nodes.registerType("openservice-ticket-update", OpenServiceTicketUpdate);
};
