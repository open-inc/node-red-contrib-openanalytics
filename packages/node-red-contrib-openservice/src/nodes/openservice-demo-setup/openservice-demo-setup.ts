import type { Node, NodeAPI, NodeDef } from "node-red";

import { registerLookup } from "../../lib/lookup";
import { clientFor } from "../../lib/client";
import { ensureDemoWorld } from "../../lib/demo/masterdata";
import { idList, onInput } from "../../lib/node";

interface Config extends NodeDef {
  server: string;
  tenant: string;
  plantSource: string;
  owner: string;
  technicians: string;
}

/**
 * DEMO DATA — creates the master data of the open.SERVICE demo world
 * (statuses, tags, projects, plant and machines, templates, recurring plans)
 * in the chosen tenant. Idempotent. Not for production tenants.
 */
module.exports = function (RED: NodeAPI) {
  // The editor pickers need the route before any node is deployed.
  registerLookup(RED);
  function OpenServiceDemoSetup(this: Node, config: Config) {
    RED.nodes.createNode(this, config);
    onInput(RED, this, async (msg) => {
      const client = clientFor(
        RED,
        { ...config, actingUser: config.owner },
        msg,
      );
      client.assertUsable();
      const world = await ensureDemoWorld(
        client,
        {
          plantSource: config.plantSource || undefined,
          ownerId: config.owner || undefined,
          technicianIds: idList(config.technicians),
        },
        { refresh: true },
      );
      msg.payload = world;
      return {
        msg,
        status: world.created.length
          ? `${world.created.length} neu angelegt`
          : "vollständig",
      };
    });
  }
  RED.nodes.registerType("openservice-demo-setup", OpenServiceDemoSetup);
};
