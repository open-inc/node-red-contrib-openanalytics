import type { Node, NodeAPI, NodeDef } from "node-red";

import { registerLookup } from "../../lib/lookup";
import { clientFor, FUNCTIONS } from "../../lib/client";
import { idList, mergeParams, numberSetting, onInput } from "../../lib/node";

interface Config extends NodeDef {
  server: string;
  tenant: string;
  actingUser: string;
  formConfig: string;
  title: string;
  description: string;
  equipment: string;
  project: string;
  statusCategory: string;
  priority: string;
  assignedUsers: string;
  origin: string;
  unique: boolean;
}

/**
 * Create an open.SERVICE ticket (`openinc-openservice-create-ticket`).
 *
 * Settings are defaults; `msg.payload` overrides any of them and may carry
 * every other parameter of the endpoint (dates, tags, `ticket` template …).
 */
module.exports = function (RED: NodeAPI) {
  // The editor pickers need the route before any node is deployed.
  registerLookup(RED);
  function OpenServiceTicketCreate(this: Node, config: Config) {
    RED.nodes.createNode(this, config);
    onInput(RED, this, async (msg) => {
      const client = clientFor(RED, config, msg);
      const params = mergeParams(
        {
          formConfigId: config.formConfig,
          title: config.title,
          description: config.description,
          equipmentId: config.equipment,
          projectId: config.project,
          statusCategory: config.statusCategory,
          priority: numberSetting(config.priority),
          assignedUserIds: idList(config.assignedUsers).length
            ? idList(config.assignedUsers)
            : undefined,
          origin: config.origin,
          unique: config.unique || undefined,
        },
        msg.payload,
      );
      const result = await client.run<{
        ticketId: string;
        created: boolean;
        number?: number;
      }>(FUNCTIONS.createTicket, params);
      msg.payload = result;
      msg.ticketId = result.ticketId;
      return {
        msg,
        status: `${result.created ? "angelegt" : "vorhanden"} ${result.number != null ? `#${result.number}` : result.ticketId}`,
      };
    });
  }
  RED.nodes.registerType("openservice-ticket-create", OpenServiceTicketCreate);
};
