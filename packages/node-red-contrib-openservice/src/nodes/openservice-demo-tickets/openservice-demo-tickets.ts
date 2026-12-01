import type { Node, NodeAPI, NodeDef } from "node-red";

import { registerLookup } from "../../lib/lookup";
import { clientFor } from "../../lib/client";
import { ensureDemoWorld } from "../../lib/demo/masterdata";
import { isWorkingTime } from "../../lib/demo/random";
import { ticketTick } from "../../lib/demo/tickets";
import { idList, numberSetting, onInput } from "../../lib/node";

interface Config extends NodeDef {
  server: string;
  tenant: string;
  reporters: string;
  technicians: string;
  newTicketChance: string;
  progressChance: string;
  maxOpen: string;
  maxChanges: string;
  workingHoursOnly: boolean;
}

/**
 * DEMO DATA — simulates the ticket work of a maintenance team: every input is
 * one tick that may raise a ticket and move open demo tickets along. Not for
 * production tenants.
 */
module.exports = function (RED: NodeAPI) {
  // The editor pickers need the route before any node is deployed.
  registerLookup(RED);
  function OpenServiceDemoTickets(this: Node, config: Config) {
    RED.nodes.createNode(this, config);
    onInput(RED, this, async (msg) => {
      const force = msg.force === true;
      if (config.workingHoursOnly && !force && !isWorkingTime()) {
        return { msg: null, status: "Feierabend" };
      }
      const client = clientFor(RED, config, msg);
      client.assertUsable();
      const technicianIds = idList(config.technicians);
      const world = await ensureDemoWorld(client, { technicianIds });
      const result = await ticketTick(client, world, {
        reporterIds: idList(config.reporters),
        technicianIds,
        newTicketChance: numberSetting(config.newTicketChance) ?? 15,
        progressChance: numberSetting(config.progressChance) ?? 20,
        maxOpen: numberSetting(config.maxOpen) ?? 15,
        maxChanges: numberSetting(config.maxChanges) ?? 3,
        forceNew: force,
      });
      msg.payload = result;
      return {
        msg,
        status: `+${result.created.length} neu, ${result.changed.length} geändert, ${result.open} offen`,
      };
    });
  }
  RED.nodes.registerType("openservice-demo-tickets", OpenServiceDemoTickets);
};
