import { CLASSES, FUNCTIONS, type OpenServiceClient, pointer } from "../client";
import {
  DEMO_FINDINGS,
  DEMO_ONE_OFFS,
  DEMO_PLANS,
  type Punctuality,
} from "./catalogue";
import { demoOrigin, demoOriginPattern, type DemoWorld } from "./masterdata";
import { chance, DAY_MS, pick } from "./random";

export interface MaintenanceSimulationOptions {
  /** Who performs — required: a signed-off protocol names a person. */
  technicianIds: string[];
  /** Percent per execution: a finding becomes a follow-up ticket. */
  findingChance: number;
  /** Percent per tick: an extra one-off appointment, as an alarm would make. */
  oneOffChance: number;
}

export interface MaintenanceSimulationResult {
  performed: { scheduleId: string; title: string; occurrence: string }[];
  findings: { ticketId: string; title: string }[];
  created: { scheduleId: string; title: string }[];
}

/**
 * One tick of the maintenance simulation — see the help of the
 * `openservice-demo-maintenance` node.
 *
 * The simulation counts in days (`intervalDays` of the catalogue) rather than
 * evaluating the RRULE: every demo plan is created by this package with a rule
 * that matches its interval, and occurrences then fall on `dtstart + k ·
 * interval`. Each execution names the occurrence it settles, so the plan pages
 * pair executions and appointments as facts, not guesses.
 */
export async function maintenanceTick(
  client: OpenServiceClient,
  world: DemoWorld,
  options: MaintenanceSimulationOptions,
  random = Math.random,
  now = new Date(),
): Promise<MaintenanceSimulationResult> {
  const result: MaintenanceSimulationResult = {
    performed: [],
    findings: [],
    created: [],
  };
  if (options.technicianIds.length === 0) {
    throw new Error(
      "Mindestens einen Techniker wählen — ein abgeschlossenes Protokoll braucht eine Person.",
    );
  }

  const plans = await client.find(CLASSES.schedule, {
    where: {
      ...client.tenantConstraint(),
      origin: { $regex: demoOriginPattern("schedule") },
      deletedAt: { $exists: false },
    },
    limit: 500,
  });

  for (const plan of plans) {
    if (plan.active === false) continue;
    if (plan.pausedUntil && new Date(plan.pausedUntil.iso) > now) continue;

    const key = String(plan.origin).split(":")[3] ?? "";
    const entry = DEMO_PLANS.find((candidate) => candidate.key === key);
    const last = (
      await client.find(CLASSES.execution, {
        where: {
          schedule: pointer(CLASSES.schedule, plan.objectId),
          completedAt: { $exists: true },
        },
        order: "-completedAt",
        limit: 1,
      })
    )[0];

    const due = nextDue(plan, entry?.intervalDays, last, now);
    if (!due) continue;
    const delay = delayDays(
      entry?.punctuality ?? "steady",
      `${plan.objectId}:${due.toISOString()}`,
      entry?.intervalDays,
    );
    if (now.getTime() < due.getTime() + delay * DAY_MS) continue;

    const technician = pick(options.technicianIds, random)!;
    await client.run(FUNCTIONS.recordExecution, {
      scheduleId: plan.objectId,
      occurrence: due.toISOString(),
      completedAt: now.toISOString(),
      actingUserId: technician,
    });
    result.performed.push({
      scheduleId: plan.objectId,
      title: plan.title,
      occurrence: due.toISOString(),
    });

    // Sometimes a maintenance turns something up — a follow-up ticket.
    const finding =
      entry && chance(options.findingChance, random)
        ? pick(
            DEMO_FINDINGS.filter((item) => item.template === entry.template),
            random,
          )
        : undefined;
    if (finding) {
      const ticket = await client.run<{ ticketId: string }>(
        FUNCTIONS.createTicket,
        {
          title: `${finding.title} (${plan.title.split(" — ")[0]})`,
          description: `${finding.description}\n\nWartungsplan: ${plan.title}`,
          equipmentId: plan.equipment?.objectId,
          projectId: world.projects.production,
          statusCategory: "inbox",
          priority: 40,
          tagIds: [world.tags.service, world.tags.mechanical].filter(Boolean),
          dueDate: new Date(now.getTime() + 7 * DAY_MS).toISOString(),
          actingUserId: technician,
          origin: demoOrigin(
            "ticket",
            `finding-${entry!.template}:${now.getTime().toString(36)}`,
          ),
        },
      );
      result.findings.push({ ticketId: ticket.ticketId, title: finding.title });
    }
  }

  // ── Now and then an unplanned appointment ───────────────────────────────
  if (chance(options.oneOffChance, random)) {
    const oneOff = pick(DEMO_ONE_OFFS, random)!;
    const created = await client.run<{ scheduleId: string }>(
      FUNCTIONS.createSchedule,
      {
        templateId: world.templates[oneOff.template],
        equipmentId: world.equipment[oneOff.equipment],
        title: oneOff.title,
        dueInDays: oneOff.dueInDays,
        assignedUserIds: options.technicianIds,
        origin: demoOrigin("schedule", `oneoff-${now.getTime().toString(36)}`),
        calendarSync: false,
      },
    );
    result.created.push({
      scheduleId: created.scheduleId,
      title: oneOff.title,
    });
  }

  return result;
}

/**
 * The appointment a plan waits on, or `undefined` when there is none (a
 * one-off already performed, a plan without a readable start).
 *
 * After a long pause (the flow was stopped) the plan does not replay every
 * missed appointment: those stay missed, as they would in reality, and the
 * simulation picks up at the latest one that is due.
 */
export function nextDue(
  plan: Record<string, any>,
  intervalDays: number | undefined,
  last: Record<string, any> | undefined,
  now: Date,
): Date | undefined {
  const start = plan.cadence?.dtstart
    ? new Date(plan.cadence.dtstart)
    : undefined;
  const oneOff = /(^|;)COUNT=1(;|$)/.test(plan.cadence?.rrule ?? "");

  if (oneOff || !intervalDays) {
    return last ? undefined : start;
  }

  const lastOccurrence = last?.occurrence?.iso
    ? new Date(last.occurrence.iso)
    : undefined;
  let due = lastOccurrence
    ? new Date(lastOccurrence.getTime() + intervalDays * DAY_MS)
    : start;
  if (!due || Number.isNaN(due.getTime())) return undefined;

  const step = intervalDays * DAY_MS;
  while (due.getTime() + step <= now.getTime()) {
    due = new Date(due.getTime() + step);
  }
  return due;
}

/**
 * How many days after the due date the plan is performed — fixed per
 * appointment (hashed from it), so the decision does not change from tick to
 * tick. Always well inside the interval: a delay past the next appointment
 * would let `nextDue` skip ahead before this one is ever performed.
 */
export function delayDays(
  punctuality: Punctuality,
  seed: string,
  intervalDays?: number,
): number {
  const roll = hash(seed);
  const delay =
    punctuality === "steady"
      ? roll * 1
      : punctuality === "late"
        ? 2 + roll * 3
        : roll * 14;
  return intervalDays ? Math.min(delay, intervalDays * 0.7) : delay;
}

/** FNV-1a, mapped to `[0, 1)`. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return (value >>> 0) / 0x100000000;
}
