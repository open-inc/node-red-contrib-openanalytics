import type { Node, NodeAPI, NodeMessage } from "node-red";

import { OpenServiceError } from "./client";
import { registerLookup } from "./lookup";

/**
 * The parameters a call sends: the node's settings, overridden by whatever
 * `msg.payload` carries. Empty settings are left out, so an unset field in the
 * editor never overwrites a server-side default.
 */
export function mergeParams(
  settings: Record<string, unknown>,
  payload: unknown,
): Record<string, unknown> {
  const fromSettings = Object.fromEntries(
    Object.entries(settings).filter(
      ([, value]) => value !== undefined && value !== null && value !== "",
    ),
  );
  const fromMessage =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  return { ...fromSettings, ...fromMessage };
}

/** A comma- or line-separated list of ids from a settings field. */
export function idList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v) => typeof v === "string");
  if (typeof value !== "string") return [];
  return value
    .split(/[\s,;]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** A number from a settings field, or `undefined` for an empty one. */
export function numberSetting(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

type Send = (msg: NodeMessage | (NodeMessage | null)[]) => void;
type Done = (err?: Error) => void;

/**
 * Wire a node's input to `work`: status while it runs, the result on the
 * output, an error the `catch` node can handle — the same for every node of
 * this package.
 */
export function onInput(
  RED: NodeAPI,
  node: Node,
  work: (msg: NodeMessage & Record<string, any>) => Promise<{
    msg?: NodeMessage | null;
    status: string;
  }>,
): void {
  registerLookup(RED);
  node.on("input", async (msg: any, send: Send, done: Done) => {
    node.status({ fill: "blue", shape: "dot", text: "läuft …" });
    try {
      const result = await work(msg);
      node.status({ fill: "green", shape: "dot", text: result.status });
      if (result.msg) send(result.msg);
      done();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error ?? "Fehler");
      node.status({ fill: "red", shape: "dot", text: shorten(message) });
      msg.error = {
        message,
        code: error instanceof OpenServiceError ? error.code : undefined,
      };
      done(error instanceof Error ? error : new Error(message));
    }
  });
}

function shorten(text: string): string {
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}
