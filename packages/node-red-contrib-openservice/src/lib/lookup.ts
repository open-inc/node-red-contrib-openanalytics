import type { NodeAPI } from "node-red";

import { CLASSES, type ParseConfigNode, pointer } from "./client";

/**
 * Pickers of the node editors: tenants, form configs, templates, machines, …
 *
 * The editor runs in the browser and must not hold Parse credentials, so it
 * asks the runtime, which queries with the credentials of the (deployed)
 * `openinc-parse-config` node — the same pattern `openinc-parse` uses for its
 * schema button.
 *
 * `GET /openservice/lookup?server=<config id>&kind=<kind>&tenant=<id>`
 * → `{ ok, items: [{ value, label }] }`
 */
const KINDS: Record<
  string,
  {
    className: string;
    label: (row: any) => string;
    value?: (row: any) => string;
    where?: (tenant?: string) => Record<string, unknown>;
    order?: string;
    keys?: string;
  }
> = {
  tenant: {
    className: CLASSES.tenant,
    label: (row) => row.label ?? row.name ?? row.objectId,
    order: "label",
  },
  user: {
    className: CLASSES.user,
    label: (row) =>
      [row.firstname, row.lastname].filter(Boolean).join(" ") ||
      row.name ||
      row.username ||
      row.email ||
      row.objectId,
    keys: "username,firstname,lastname,name,email",
    order: "username",
    where: (tenant) =>
      tenant ? { tenant: pointer(CLASSES.tenant, tenant) } : {},
  },
  source: {
    className: CLASSES.source,
    label: (row) => `${row.name ?? row.tag} (${row.tag})`,
    value: (row) => row.tag,
    order: "name",
    where: (tenant) =>
      tenant ? { tenant: pointer(CLASSES.tenant, tenant) } : {},
  },
  formConfig: {
    className: CLASSES.formConfig,
    label: (row) => row.label ?? row.objectId,
    order: "label",
    where: (tenant) =>
      tenant ? { tenant: pointer(CLASSES.tenant, tenant) } : {},
  },
  template: {
    className: CLASSES.template,
    label: (row) => row.title ?? row.objectId,
    order: "title",
    where: (tenant) => ({
      deletedAt: { $exists: false },
      ...(tenant ? { tenant: pointer(CLASSES.tenant, tenant) } : {}),
    }),
  },
  equipment: {
    className: CLASSES.equipment,
    label: (row) => row.label ?? row.objectId,
    order: "label",
    where: (tenant) => ({
      deleted: { $ne: true },
      ...(tenant ? { tenant: pointer(CLASSES.tenant, tenant) } : {}),
    }),
  },
  project: {
    className: CLASSES.project,
    label: (row) => row.label ?? row.objectId,
    order: "label",
    where: (tenant) => ({
      deleted: { $ne: true },
      ...(tenant ? { tenant: pointer(CLASSES.tenant, tenant) } : {}),
    }),
  },
  schedule: {
    className: CLASSES.schedule,
    label: (row) => row.title ?? row.objectId,
    order: "title",
    where: (tenant) => ({
      deletedAt: { $exists: false },
      ...(tenant ? { tenant: pointer(CLASSES.tenant, tenant) } : {}),
    }),
  },
};

/** Admin apps the route is registered on — once each, whichever node loads first. */
const registered = new WeakSet<object>();

/** Register the lookup route once, whichever node module loads first. */
export function registerLookup(RED: NodeAPI): void {
  if (registered.has(RED.httpAdmin)) return;
  registered.add(RED.httpAdmin);

  RED.httpAdmin.get(
    "/openservice/lookup",
    RED.auth.needsPermission("flows.read"),
    async (req: any, res: any) => {
      const kind = KINDS[String(req.query.kind ?? "")];
      const server = RED.nodes.getNode(String(req.query.server ?? "")) as
        ParseConfigNode | undefined;
      if (!kind) {
        res.status(400).send({ ok: false, error: "Unbekannte Liste" });
        return;
      }
      if (!server?.api) {
        res.send({
          ok: false,
          error:
            "Parse-Verbindung nicht gefunden — erst die Verbindung deployen, dann laden.",
        });
        return;
      }
      const tenant = req.query.tenant ? String(req.query.tenant) : undefined;
      const query: Record<string, string> = { limit: "1000" };
      const where = kind.where?.(tenant);
      if (where && Object.keys(where).length) {
        query.where = JSON.stringify(where);
      }
      if (kind.order) query.order = kind.order;
      if (kind.keys) query.keys = kind.keys;

      const result = await server.api.request(
        "GET",
        `/classes/${kind.className}`,
        undefined,
        query,
      );
      if (result.status === "error") {
        res.send({ ok: false, error: result.payload?.error ?? "Fehler" });
        return;
      }
      const items = (result.payload?.results ?? []).map((row: any) => ({
        value: kind.value?.(row) ?? row.objectId,
        label: kind.label(row),
      }));
      res.send({ ok: true, items });
    },
  );
}
