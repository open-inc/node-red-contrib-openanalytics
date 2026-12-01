import type { Node, NodeAPI } from "node-red";

/**
 * What `@openinc/node-red-contrib-openinc-parse` puts on its config node
 * (`openinc-parse-config`). This package reuses that node for the connection —
 * server URL, app id, master key or session — instead of shipping a second
 * one, so a flow that already talks to Parse needs nothing new.
 */
export interface ParseConfigNode extends Node<{
  masterKey?: string;
  sessionToken?: string;
  restApiKey?: string;
  javascriptKey?: string;
}> {
  serverUrl: string;
  appId: string;
  useMasterKey?: boolean;
  api: {
    request: (
      method: string,
      path: string,
      body?: unknown,
      query?: Record<string, string>,
    ) => Promise<{ status: "success" | "error"; payload: any }>;
  };
}

/** A Parse error, carried through so `catch` nodes see code and message. */
export class OpenServiceError extends Error {
  constructor(
    message: string,
    readonly code?: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "OpenServiceError";
  }
}

/** The automation endpoints of the Parse server (`automation/README.md`). */
export const FUNCTIONS = {
  createTicket: "openinc-openservice-create-ticket",
  updateTicket: "openinc-openservice-update-ticket",
  createSchedule: "openinc-openservice-create-schedule",
  recordExecution: "openinc-openservice-record-execution",
} as const;

/** The open.SERVICE classes the nodes read directly. */
export const CLASSES = {
  tenant: "OD3_Tenant",
  user: "_User",
  role: "_Role",
  source: "OD3_Source",
  ticket: "OD3_Service_Ticket",
  status: "OD3_Service_Status",
  project: "OD3_Service_Project",
  tag: "OD3_Service_Tag",
  equipment: "OD3_Service_Equipment",
  formConfig: "OD3_Service_FormConfig",
  template: "OD3_Service_Schedule_Template",
  schedule: "OD3_Service_Schedule",
  execution: "OD3_Service_Schedule_Execution",
} as const;

export interface FindOptions {
  where?: Record<string, unknown>;
  order?: string;
  limit?: number;
  skip?: number;
  keys?: string;
  include?: string;
}

/**
 * The connection of one node to open.SERVICE: the Parse config node plus the
 * tenant and the acting user the node is set up for.
 *
 * **Two ways to authenticate**, decided by the config node:
 *
 * - **master key** (`Use Master Key` ticked): the server writes as itself;
 *   the tenant has to be named, and the acting user — creator, comment author,
 *   performer — is a user *of that tenant* the node names. What the demo
 *   Node-RED uses.
 * - **session token** of a technical user: the server applies every
 *   permission and ACL as in the frontend; tenant and actor are the user's.
 *   The recommended way for production.
 */
export class OpenServiceClient {
  constructor(
    private readonly server: ParseConfigNode,
    private readonly tenantId?: string,
    private readonly actingUserId?: string,
  ) {}

  /** Whether calls carry the master key. */
  get master(): boolean {
    return !!this.server.useMasterKey && !!this.server.credentials?.masterKey;
  }

  /** The tenant calls write into — required with the master key. */
  get tenant(): string | undefined {
    return this.tenantId;
  }

  /** Throws when the configuration cannot work — before anything is sent. */
  assertUsable(): void {
    if (!this.server?.api) {
      throw new OpenServiceError(
        "Keine Parse-Verbindung: openinc-parse-config wählen (Paket @openinc/node-red-contrib-openinc-parse).",
      );
    }
    if (this.master && !this.tenantId) {
      throw new OpenServiceError(
        "Mit Master-Key muss ein Mandant gewählt sein (Node-Einstellung oder msg.tenantId).",
      );
    }
    if (!this.master && !this.server.credentials?.sessionToken) {
      throw new OpenServiceError(
        "Die Parse-Verbindung braucht Master-Key oder das Session-Token eines technischen Benutzers.",
      );
    }
  }

  /**
   * Call a cloud function. With the master key, `tenantId` and `actingUserId`
   * are added — the server ignores neither and refuses a call without a
   * tenant.
   */
  async run<T>(name: string, params: Record<string, unknown>): Promise<T> {
    this.assertUsable();
    const body: Record<string, unknown> = { ...params };
    if (this.master) {
      body.tenantId ??= this.tenantId;
      if (this.actingUserId) body.actingUserId ??= this.actingUserId;
    }
    const result = await this.server.api.request(
      "POST",
      `/functions/${name}`,
      stripUndefined(body),
    );
    if (result.status === "error") {
      throw new OpenServiceError(
        `${name}: ${result.payload?.error ?? "Fehler"}`,
        result.payload?.code,
        result.payload,
      );
    }
    return result.payload?.result as T;
  }

  /** Query a class (REST `GET /classes`). */
  async find<T = Record<string, any>>(
    className: string,
    options: FindOptions = {},
  ): Promise<T[]> {
    this.assertUsable();
    const query: Record<string, string> = {};
    if (options.where) query.where = JSON.stringify(options.where);
    if (options.order) query.order = options.order;
    if (options.limit !== undefined) query.limit = String(options.limit);
    if (options.skip !== undefined) query.skip = String(options.skip);
    if (options.keys) query.keys = options.keys;
    if (options.include) query.include = options.include;
    const result = await this.server.api.request(
      "GET",
      `/classes/${className}`,
      undefined,
      query,
    );
    if (result.status === "error") {
      throw new OpenServiceError(
        `${className}: ${result.payload?.error ?? "Fehler"}`,
        result.payload?.code,
        result.payload,
      );
    }
    return (result.payload?.results ?? []) as T[];
  }

  /** Create an object (REST `POST /classes`) — returns its id. */
  async create(
    className: string,
    data: Record<string, unknown>,
  ): Promise<string> {
    this.assertUsable();
    const result = await this.server.api.request(
      "POST",
      `/classes/${className}`,
      stripUndefined(data),
    );
    if (result.status === "error") {
      throw new OpenServiceError(
        `${className}: ${result.payload?.error ?? "Fehler"}`,
        result.payload?.code,
        result.payload,
      );
    }
    return result.payload?.objectId as string;
  }

  /** `where` constraint on the tenant, for direct class queries. */
  tenantConstraint(): Record<string, unknown> {
    return this.tenantId
      ? { tenant: pointer(CLASSES.tenant, this.tenantId) }
      : {};
  }
}

/** A Parse pointer in REST shape. */
export function pointer(className: string, objectId: string) {
  return { __type: "Pointer", className, objectId };
}

/** A Parse date in REST shape. */
export function parseDate(date: Date) {
  return { __type: "Date", iso: date.toISOString() };
}

function stripUndefined(value: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  );
}

/**
 * The client a node uses for one message: the node's tenant and acting user,
 * each overridable per message (`msg.tenantId`, `msg.actingUserId`).
 */
export function clientFor(
  RED: NodeAPI,
  config: { server?: string; tenant?: string; actingUser?: string },
  msg: Record<string, any> = {},
): OpenServiceClient {
  const server = RED.nodes.getNode(config.server ?? "") as
    ParseConfigNode | undefined;
  return new OpenServiceClient(
    server as ParseConfigNode,
    stringOr(msg.tenantId, config.tenant),
    stringOr(msg.actingUserId, config.actingUser),
  );
}

function stringOr(value: unknown, fallback?: string): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  return fallback?.trim() || undefined;
}
