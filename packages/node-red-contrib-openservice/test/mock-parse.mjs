// A small in-memory stand-in for the Parse REST API and the open.SERVICE
// automation endpoints — enough to run the nodes end to end without a server.
// It mirrors the *contract* of the endpoints (parameters, results, master-key
// rules), not their implementation; that is tested in the Parse server repo.
import http from "node:http";

export function createMockParse({ masterKey = "mk", appId = "app" } = {}) {
  const store = new Map();
  const calls = [];
  let counter = 0;
  const id = () => `id${(++counter).toString(36).padStart(5, "0")}`;
  const rows = (className) => {
    if (!store.has(className)) store.set(className, []);
    return store.get(className);
  };
  const ptr = (className, objectId) => ({
    __type: "Pointer",
    className,
    objectId,
  });
  const date = (value) => ({
    __type: "Date",
    iso: new Date(value).toISOString(),
  });
  // Every write looks an hour old, so the simulation's "nobody works that
  // fast" pause never blocks a test.
  const stamp = () => new Date(Date.now() - 3600 * 1000).toISOString();

  function insert(className, data) {
    const row = {
      ...data,
      objectId: id(),
      createdAt: stamp(),
      updatedAt: stamp(),
    };
    rows(className).push(row);
    return row;
  }

  function matches(row, where) {
    for (const [key, cond] of Object.entries(where ?? {})) {
      if (key === "$or") {
        if (!cond.some((sub) => matches(row, sub))) return false;
        continue;
      }
      const value = row[key];
      if (cond && typeof cond === "object" && cond.__type === "Pointer") {
        if (value?.objectId !== cond.objectId) return false;
      } else if (cond && typeof cond === "object" && !Array.isArray(cond)) {
        if ("$regex" in cond && !new RegExp(cond.$regex).test(value ?? ""))
          return false;
        if ("$exists" in cond && (value !== undefined) !== cond.$exists)
          return false;
        if ("$ne" in cond && value === cond.$ne) return false;
      } else if (value !== cond) return false;
    }
    return true;
  }

  function find(className, query) {
    const where = query.where ? JSON.parse(query.where) : {};
    let result = rows(className).filter((row) => matches(row, where));
    if (query.order) {
      const desc = query.order.startsWith("-");
      const field = query.order.replace(/^-/, "");
      const val = (row) => row[field]?.iso ?? row[field] ?? "";
      result = [...result].sort((a, b) =>
        val(a) < val(b)
          ? desc
            ? 1
            : -1
          : val(a) > val(b)
            ? desc
              ? -1
              : 1
            : 0,
      );
    }
    if (query.limit) result = result.slice(0, Number(query.limit));
    if (query.include) {
      result = result.map((row) => {
        const copy = { ...row };
        for (const field of query.include.split(",")) {
          const p = copy[field];
          if (p?.objectId) {
            copy[field] = rows(p.className).find(
              (r) => r.objectId === p.objectId,
            );
          }
        }
        return copy;
      });
    }
    return result;
  }

  function statusByCategory(tenantId, category) {
    return rows("OD3_Service_Status").find(
      (row) =>
        row.category === category &&
        (!row.tenant || row.tenant.objectId === tenantId),
    );
  }

  function isOpen(ticket) {
    const status = rows("OD3_Service_Status").find(
      (row) => row.objectId === ticket.status?.objectId,
    );
    return !["done", "cancelled"].includes(status?.category);
  }

  const functions = {
    "openinc-openservice-create-ticket"(p, tenant) {
      if (p.unique && p.origin) {
        const open = rows("OD3_Service_Ticket").find(
          (t) => t.origin === p.origin && isOpen(t),
        );
        if (open) return { ticketId: open.objectId, created: false };
      }
      const status = statusByCategory(tenant, p.statusCategory ?? "inbox");
      if (!status) throw { code: 102, error: "no inbox status" };
      if (!p.title) throw { code: 102, error: "A ticket needs a title" };
      const ticket = insert("OD3_Service_Ticket", {
        tenant: ptr("OD3_Tenant", tenant),
        status: ptr("OD3_Service_Status", status.objectId),
        title: p.title,
        description: p.description,
        origin: p.origin,
        equipment: p.equipmentId
          ? ptr("OD3_Service_Equipment", p.equipmentId)
          : undefined,
        priority: p.priority,
        assignedUsers: p.assignedUserIds,
        tags: p.tagIds,
        failureStart: p.failureStart ? date(p.failureStart) : undefined,
        createdBy: p.actingUserId ? ptr("_User", p.actingUserId) : undefined,
        number: rows("OD3_Service_Ticket").length + 1,
        deleted: false,
      });
      return {
        ticketId: ticket.objectId,
        created: true,
        origin: p.origin,
        number: ticket.number,
      };
    },
    "openinc-openservice-update-ticket"(p, tenant) {
      const ticket = rows("OD3_Service_Ticket").find(
        (t) => t.objectId === p.ticketId && t.tenant.objectId === tenant,
      );
      if (!ticket) throw { code: 101, error: "No ticket" };
      const changed = [];
      if (p.statusCategory) {
        const status = statusByCategory(tenant, p.statusCategory);
        ticket.status = ptr("OD3_Service_Status", status.objectId);
        changed.push("status");
      }
      if (p.assignedUserIds) {
        ticket.assignedUsers = p.assignedUserIds;
        changed.push("assignedUsers");
      }
      if (p.failureEnd) {
        ticket.failureEnd = date(p.failureEnd);
        changed.push("failureEnd");
      }
      if (p.actualDuration != null) {
        ticket.actualDuration = p.actualDuration;
        changed.push("actualDuration");
      }
      let commentId;
      if (p.comment) {
        commentId = insert("OD3_Chat_Message", {
          context: JSON.stringify(["service", "ticket", ticket.objectId]),
          text: p.comment,
          author: p.actingUserId ? ptr("_User", p.actingUserId) : undefined,
        }).objectId;
      }
      return {
        ticketId: ticket.objectId,
        changed,
        commentId,
        statusId: ticket.status.objectId,
      };
    },
    "openinc-openservice-create-schedule"(p, tenant) {
      if (p.unique && p.origin) {
        const existing = rows("OD3_Service_Schedule").find(
          (s) => s.origin === p.origin,
        );
        if (existing) return { scheduleId: existing.objectId, created: false };
      }
      const cadence =
        p.cadence ??
        (p.dueInDays != null
          ? {
              kind: "rrule",
              rrule: "FREQ=DAILY;COUNT=1",
              dtstart: new Date(
                Date.now() + p.dueInDays * 86400000,
              ).toISOString(),
              timezone: p.timezone ?? "Europe/Berlin",
            }
          : undefined);
      const template = rows("OD3_Service_Schedule_Template").find(
        (t) => t.objectId === p.templateId,
      );
      const plan = insert("OD3_Service_Schedule", {
        tenant: ptr("OD3_Tenant", tenant),
        title: p.title ?? template?.title,
        origin: p.origin,
        cadence,
        steps: template?.steps ?? [],
        active: true,
        equipment: p.equipmentId
          ? ptr("OD3_Service_Equipment", p.equipmentId)
          : undefined,
        calendarSync: p.calendarSync,
      });
      return {
        scheduleId: plan.objectId,
        created: true,
        due: cadence?.dtstart,
      };
    },
    "openinc-openservice-record-execution"(p, tenant) {
      if (!p.actingUserId) throw { code: 102, error: "needs a person" };
      const execution = insert("OD3_Service_Schedule_Execution", {
        tenant: ptr("OD3_Tenant", tenant),
        schedule: ptr("OD3_Service_Schedule", p.scheduleId),
        occurrence: p.occurrence ? date(p.occurrence) : undefined,
        completedAt: date(p.completedAt ?? Date.now()),
        performedBy: ptr("_User", p.actingUserId),
      });
      return {
        executionId: execution.objectId,
        scheduleId: p.scheduleId,
        completedAt: execution.completedAt.iso,
      };
    },
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let body = "";
    for await (const chunk of req) body += chunk;
    const data = body ? JSON.parse(body) : {};
    const send = (status, payload) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    const master = req.headers["x-parse-master-key"] === masterKey;
    if (req.headers["x-parse-application-id"] !== appId)
      return send(403, { error: "unauthorized" });

    const fn = url.pathname.match(/^\/parse\/functions\/(.+)$/);
    if (fn && req.method === "POST") {
      calls.push({ name: fn[1], params: data, master });
      if (!master) return send(403, { code: 119, error: "master only (mock)" });
      if (!data.tenantId)
        return send(400, { code: 119, error: "unknown tenant" });
      try {
        return send(200, { result: functions[fn[1]](data, data.tenantId) });
      } catch (error) {
        return send(400, error);
      }
    }
    const cls = url.pathname.match(/^\/parse\/classes\/([^/]+)$/);
    if (cls && req.method === "GET") {
      return send(200, {
        results: find(cls[1], Object.fromEntries(url.searchParams)),
      });
    }
    if (cls && req.method === "POST") {
      calls.push({ name: `create:${cls[1]}`, params: data, master });
      const row = insert(cls[1], data);
      return send(201, { objectId: row.objectId, createdAt: row.createdAt });
    }
    send(404, { error: "not found" });
  });

  return {
    store,
    calls,
    rows,
    insert,
    ptr,
    listen: () =>
      new Promise((resolve) =>
        server.listen(0, "127.0.0.1", () =>
          resolve(`http://127.0.0.1:${server.address().port}/parse`),
        ),
      ),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
