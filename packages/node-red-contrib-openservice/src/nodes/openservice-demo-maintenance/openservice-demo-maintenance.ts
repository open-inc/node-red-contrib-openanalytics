import type { Node, NodeAPI, NodeDef } from "node-red";

import { registerLookup } from "../../lib/lookup";
import { clientFor } from "../../lib/client";
import { maintenanceTick } from "../../lib/demo/maintenance";
import { ensureDemoWorld } from "../../lib/demo/masterdata";
import { isWorkingTime } from "../../lib/demo/random";
import { idList, numberSetting, onInput } from "../../lib/node";

interface Config extends NodeDef {
  server: string;
  tenant: string;
  technicians: string;
  findingChance: string;
  oneOffChance: string;
  workingHoursOnly: boolean;
}

/**
 * DEMO DATA — simulates the maintenance work on the demo plans: every input is
 * one tick that performs what is due (with the plan's punctuality), sometimes
 * with a finding, and now and then adds a one-off appointment. Not for
 * production tenants.
 */
module.exports = function (RED: NodeAPI) {
  // The editor pickers need the route before any node is deployed.
  registerLookup(RED);
  function OpenServiceDemoMaintenance(this: Node, config: Config) {
    RED.nodes.createNode(this, config);
    onInput(RED, this, async (msg) => {
      if (config.workingHoursOnly && msg.force !== true && !isWorkingTime()) {
        return { msg: null, status: "Feierabend" };
      }
      const client = clientFor(RED, config, msg);
      client.assertUsable();
      const technicianIds = idList(config.technicians);
      const world = await ensureDemoWorld(client, { technicianIds });
      const result = await maintenanceTick(client, world, {
        technicianIds,
        findingChance: numberSetting(config.findingChance) ?? 10,
        oneOffChance: numberSetting(config.oneOffChance) ?? 2,
      });
      msg.payload = result;
      return {
        msg,
        status: `${result.performed.length} durchgeführt, ${result.findings.length} Befunde, +${result.created.length} Termine`,
      };
    });
  }
  RED.nodes.registerType(
    "openservice-demo-maintenance",
    OpenServiceDemoMaintenance,
  );
};
