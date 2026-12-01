import { CLASSES, FUNCTIONS, type OpenServiceClient } from "../client";
import {
  DEMO_DUPLICATE_COMMENT,
  DEMO_SCENARIOS,
  type Scenario,
} from "./catalogue";
import { demoOrigin, demoOriginPattern, type DemoWorld } from "./masterdata";
import { between, chance, DAY_MS, pick, pickWeighted } from "./random";

export interface TicketSimulationOptions {
  /** Who reports new tickets (creator). */
  reporterIds: string[];
  /** Who works and closes them. */
  technicianIds: string[];
  /** Percent per tick. */
  newTicketChance: number;
  /** Percent per open ticket and tick. */
  progressChance: number;
  maxOpen: number;
  maxChanges: number;
  /** Create a ticket regardless of chance (still within `maxOpen`). */
  forceNew?: boolean;
}

export interface TicketSimulationResult {
  created: { ticketId: string; title: string }[];
  changed: { ticketId: string; title: string; to: string }[];
  open: number;
}

/** A ticket stays put this long after a change — nobody works that fast. */
const MIN_STEP_MS = 20 * 60 * 1000;

const RESUME_COMMENTS = [
  "Teile sind da, es geht weiter.",
  "Termin bestätigt, ich übernehme wieder.",
];
const GENERIC_RESOLUTION = [
  "Erledigt, Anlage läuft wieder.",
  "Behoben und geprüft.",
];

/**
 * One tick of the ticket simulation — see the help of the
 * `openservice-demo-tickets` node. Everything goes through the automation
 * endpoints, so every hook (numbers, ACL, closing stamp, notifications) runs
 * as for a ticket a person works.
 */
export async function ticketTick(
  client: OpenServiceClient,
  world: DemoWorld,
  options: TicketSimulationOptions,
  random = Math.random,
): Promise<TicketSimulationResult> {
  const result: TicketSimulationResult = { created: [], changed: [], open: 0 };

  const open = (
    await client.find(CLASSES.ticket, {
      where: {
        ...client.tenantConstraint(),
        origin: { $regex: demoOriginPattern("ticket") },
        deleted: false,
      },
      include: "status",
      order: "-createdAt",
      limit: 500,
    })
  ).filter(
    (ticket) =>
      ticket.status?.category !== "done" &&
      ticket.status?.category !== "cancelled",
  );
  result.open = open.length;

  // ── Progress on what is open ────────────────────────────────────────────
  const candidates = shuffle(open, random).filter(
    (ticket) =>
      Date.now() - new Date(ticket.updatedAt).getTime() >= MIN_STEP_MS &&
      chance(options.progressChance, random),
  );
  for (const ticket of candidates.slice(0, Math.max(0, options.maxChanges))) {
    const change = nextStep(ticket, options, random);
    if (!change) continue;
    await client.run(FUNCTIONS.updateTicket, {
      ticketId: ticket.objectId,
      ...change.params,
    });
    result.changed.push({
      ticketId: ticket.objectId,
      title: ticket.title,
      to: change.to,
    });
  }

  // ── Something new goes wrong ────────────────────────────────────────────
  if (
    open.length < options.maxOpen &&
    (options.forceNew || chance(options.newTicketChance, random))
  ) {
    // One open ticket per scenario: the same pump does not fail twice at once.
    const busy = new Set(open.map((ticket) => scenarioKeyOf(ticket.origin)));
    const scenario = pickWeighted(
      DEMO_SCENARIOS.filter((entry) => !busy.has(entry.key)),
      random,
    );
    if (scenario) {
      const created = await client.run<{ ticketId: string }>(
        FUNCTIONS.createTicket,
        newTicketParams(scenario, world, options, random),
      );
      result.created.push({
        ticketId: created.ticketId,
        title: scenario.title,
      });
      result.open += 1;
    }
  }

  return result;
}

/** What a new ticket of `scenario` looks like. */
export function newTicketParams(
  scenario: Scenario,
  world: DemoWorld,
  options: Pick<TicketSimulationOptions, "reporterIds">,
  random = Math.random,
): Record<string, unknown> {
  const now = new Date();
  const equipmentId = scenario.equipment
    ? world.equipment[scenario.equipment]
    : undefined;
  return {
    title: scenario.title,
    description: scenario.description,
    equipmentId,
    projectId: world.projects[scenario.project],
    statusCategory: "inbox",
    priority: scenario.priority,
    tagIds: scenario.tags
      .map((tag) => world.tags[tag])
      .filter((id): id is string => !!id),
    startDate: now.toISOString(),
    // Due by the end of the given day, at least four hours out.
    dueDate: new Date(
      now.getTime() + Math.max(scenario.dueInDays * DAY_MS, 4 * 3600 * 1000),
    ).toISOString(),
    // A fault on a machine is a failure: its window feeds MTBF and MTTR.
    failureStart:
      scenario.kind === "fault" && equipmentId ? now.toISOString() : undefined,
    estimatedDuration: Math.round(
      (scenario.repairMinutes[0] + scenario.repairMinutes[1]) / 2,
    ),
    actingUserId: pick(options.reporterIds, random),
    origin: demoOrigin(
      "ticket",
      `${scenario.key}:${now.getTime().toString(36)}`,
    ),
  };
}

/**
 * The next step of an open ticket, by its status category:
 * inbox → active (or, rarely, cancelled as a duplicate),
 * active → pending (when the scenario can wait) or done,
 * pending → active.
 */
function nextStep(
  ticket: Record<string, any>,
  options: TicketSimulationOptions,
  random: () => number,
): { to: string; params: Record<string, unknown> } | undefined {
  const scenario = DEMO_SCENARIOS.find(
    (entry) => entry.key === scenarioKeyOf(ticket.origin),
  );
  const assigned: string | undefined = Array.isArray(ticket.assignedUsers)
    ? ticket.assignedUsers.find((id: unknown) => typeof id === "string")
    : undefined;
  const technician =
    assigned && options.technicianIds.includes(assigned)
      ? assigned
      : pick(options.technicianIds, random);

  switch (ticket.status?.category) {
    case "inbox":
    case "backlog":
      if (chance(3, random)) {
        return {
          to: "cancelled",
          params: {
            statusCategory: "cancelled",
            comment: DEMO_DUPLICATE_COMMENT,
            actingUserId: technician,
          },
        };
      }
      return {
        to: "active",
        params: {
          statusCategory: "active",
          assignedUserIds: technician ? [technician] : undefined,
          comment: pick(scenario?.start ?? ["Bin dran."], random),
          actingUserId: technician,
        },
      };

    case "active":
      if (scenario?.waiting.length && chance(30, random)) {
        return {
          to: "pending",
          params: {
            statusCategory: "pending",
            comment: pick(scenario.waiting, random),
            actingUserId: technician,
          },
        };
      }
      return {
        to: "done",
        params: {
          statusCategory: "done",
          comment: pick(scenario?.resolution ?? GENERIC_RESOLUTION, random),
          failureEnd: ticket.failureStart
            ? new Date().toISOString()
            : undefined,
          actualDuration: scenario
            ? between(
                scenario.repairMinutes[0],
                scenario.repairMinutes[1],
                random,
              )
            : between(30, 120, random),
          actingUserId: technician,
        },
      };

    case "pending":
      return {
        to: "active",
        params: {
          statusCategory: "active",
          comment: pick(RESUME_COMMENTS, random),
          actingUserId: technician,
        },
      };

    default:
      return undefined;
  }
}

/** `automation:demo:ticket:<scenario>:<stamp>` → `<scenario>`. */
export function scenarioKeyOf(origin: unknown): string | undefined {
  if (typeof origin !== "string") return undefined;
  return origin.split(":")[3];
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
