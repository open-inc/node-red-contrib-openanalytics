import { CLASSES, FUNCTIONS, type OpenServiceClient, pointer } from "../client";
import {
  DEMO_EQUIPMENT,
  DEMO_PLANS,
  DEMO_PROJECTS,
  DEMO_SOURCE,
  DEMO_STATUSES,
  DEMO_TAGS,
  DEMO_TEMPLATES,
  type EquipmentKey,
  type ProjectKey,
  type StatusCategory,
  type TagKey,
  type TemplateKey,
} from "./catalogue";
import { berlinIso, DEMO_TIMEZONE } from "./random";

/** Ids of the demo world in one tenant, by catalogue key. */
export interface DemoWorld {
  statuses: Partial<Record<StatusCategory, string>>;
  tags: Partial<Record<TagKey, string>>;
  projects: Partial<Record<ProjectKey, string>>;
  equipment: Partial<Record<EquipmentKey, string>>;
  templates: Partial<Record<TemplateKey, string>>;
  /** Plan key → plan id. */
  plans: Record<string, string>;
  /** What this call created, as `<class>:<label>`. */
  created: string[];
}

export interface DemoSetupOptions {
  /** Source tag of the plant — inherited by every machine (KPIs). */
  plantSource?: string;
  /** Project manager and owner of the plans. */
  ownerId?: string;
  /** Assigned to the plans. */
  technicianIds?: string[];
}

/** `automation:demo:<kind>:<key>` — see `parseAutomationOrigin` in open.SERVICE. */
export function demoOrigin(kind: string, key: string): string {
  return `automation:${DEMO_SOURCE}:${kind}:${key}`;
}

/** The regular expression matching every demo origin of a kind. */
export function demoOriginPattern(kind: string): string {
  return `^automation:${DEMO_SOURCE}:${kind}:`;
}

const TICKET_TAG_TYPE = CLASSES.ticket;
const EQUIPMENT_TAG_TYPE = CLASSES.equipment;

/** Cached worlds, so a simulation tick does not re-read all master data. */
const cache = new Map<string, { world: DemoWorld; at: number }>();
const CACHE_MS = 30 * 60 * 1000;

/**
 * Make sure the demo world exists in the client's tenant, and return its ids.
 *
 * **Idempotent.** Master data has no origin column, so it is found again by
 * its label within the tenant (the demo tenant is the demo's own); plans by
 * their origin (`unique`). Only what is missing is created — a second run
 * changes nothing, and a record somebody deleted comes back.
 */
export async function ensureDemoWorld(
  client: OpenServiceClient,
  options: DemoSetupOptions = {},
  { refresh = false }: { refresh?: boolean } = {},
): Promise<DemoWorld> {
  const cacheKey = `${client.tenant ?? "session"}`;
  const cached = cache.get(cacheKey);
  if (!refresh && cached && Date.now() - cached.at < CACHE_MS) {
    return cached.world;
  }

  const world: DemoWorld = {
    statuses: {},
    tags: {},
    projects: {},
    equipment: {},
    templates: {},
    plans: {},
    created: [],
  };
  const tenant = client.tenantConstraint();
  const owner = options.ownerId
    ? pointer(CLASSES.user, options.ownerId)
    : undefined;

  // ── Statuses: only categories the tenant has no status of ───────────────
  const statuses = await client.find(CLASSES.status, {
    where: {
      $or: [tenant.tenant ? tenant : {}, { tenant: { $exists: false } }],
      deleted: false,
    },
    order: "order",
    limit: 1000,
  });
  for (const status of DEMO_STATUSES) {
    const existing =
      statuses.find((row) => row.category === status.category && row.tenant) ??
      statuses.find((row) => row.category === status.category);
    if (existing) {
      world.statuses[status.category] = existing.objectId;
      continue;
    }
    world.statuses[status.category] = await client.create(CLASSES.status, {
      ...status,
      deleted: false,
      ...tenant,
    });
    world.created.push(`Status:${status.label}`);
  }

  // ── Tags ────────────────────────────────────────────────────────────────
  const tags = await client.find(CLASSES.tag, {
    where: { ...tenant, deleted: { $ne: true } },
    limit: 1000,
  });
  for (const [key, tag] of Object.entries(DEMO_TAGS) as [
    TagKey,
    (typeof DEMO_TAGS)[TagKey],
  ][]) {
    const type = tag.type === "ticket" ? TICKET_TAG_TYPE : EQUIPMENT_TAG_TYPE;
    const existing = tags.find(
      (row) => row.label === tag.label && row.type === type,
    );
    world.tags[key] =
      existing?.objectId ??
      (await client.create(CLASSES.tag, {
        label: tag.label,
        color: tag.color,
        type,
        deleted: false,
        ...tenant,
      }));
    if (!existing) world.created.push(`Tag:${tag.label}`);
  }

  // ── Projects ────────────────────────────────────────────────────────────
  const projects = await client.find(CLASSES.project, {
    where: { ...tenant, deleted: { $ne: true } },
    limit: 1000,
  });
  for (const [key, project] of Object.entries(DEMO_PROJECTS) as [
    ProjectKey,
    (typeof DEMO_PROJECTS)[ProjectKey],
  ][]) {
    const existing = projects.find((row) => row.label === project.label);
    world.projects[key] =
      existing?.objectId ??
      (await client.create(CLASSES.project, {
        ...project,
        manager: owner,
        defaultStatus: world.statuses.inbox
          ? pointer(CLASSES.status, world.statuses.inbox)
          : undefined,
        deleted: false,
        ticketCounter: 0,
        ...tenant,
      }));
    if (!existing) world.created.push(`Projekt:${project.label}`);
  }

  // ── Equipment: plant → halls → machines ─────────────────────────────────
  const equipment = await client.find(CLASSES.equipment, {
    where: { ...tenant, deleted: { $ne: true } },
    limit: 1000,
  });
  for (const entry of DEMO_EQUIPMENT) {
    const parentId = entry.parent ? world.equipment[entry.parent] : undefined;
    const existing = equipment.find(
      (row) =>
        row.label === entry.label &&
        (row.parent?.objectId ?? undefined) === parentId,
    );
    if (existing) {
      world.equipment[entry.key] = existing.objectId;
      continue;
    }
    world.equipment[entry.key] = await client.create(CLASSES.equipment, {
      label: entry.label,
      parent: parentId ? pointer(CLASSES.equipment, parentId) : undefined,
      // Plain ids, like every reference list of open.SERVICE.
      tags: world.tags[entry.tag] ? [world.tags[entry.tag]] : [],
      // The plant carries the source; halls and machines inherit it, which is
      // what the KPI job reads to put MTBF/MTTR next to the sensor data.
      sourceTags:
        entry.key === "plant" && options.plantSource
          ? [options.plantSource]
          : undefined,
      deleted: false,
      ...tenant,
    });
    world.created.push(`Maschine:${entry.label}`);
  }

  // ── Templates ───────────────────────────────────────────────────────────
  const templates = await client.find(CLASSES.template, {
    where: { ...tenant, deletedAt: { $exists: false } },
    limit: 1000,
  });
  for (const [key, template] of Object.entries(DEMO_TEMPLATES) as [
    TemplateKey,
    (typeof DEMO_TEMPLATES)[TemplateKey],
  ][]) {
    const existing = templates.find((row) => row.title === template.title);
    if (existing) {
      world.templates[key] = existing.objectId;
      continue;
    }
    world.templates[key] = await client.create(CLASSES.template, {
      title: template.title,
      description: template.description,
      cadence: {
        kind: "rrule",
        rrule: template.rrule,
        dtstart: berlinIso(new Date(), 1, 7),
        timezone: DEMO_TIMEZONE,
      },
      steps: template.steps.map((step, order) => ({
        id: `demo-${key}-${order}`,
        order,
        title: step.title,
        description: step.description,
        required: !!step.required,
      })),
      notifications: [],
      serviceProviders: [],
      user: owner,
      ...tenant,
    });
    world.created.push(`Vorlage:${template.title}`);
  }

  // ── Recurring plans, through the automation endpoint ─────────────────────
  for (const plan of DEMO_PLANS) {
    const result = await client.run<{ scheduleId: string; created: boolean }>(
      FUNCTIONS.createSchedule,
      {
        templateId: world.templates[plan.template],
        equipmentId: world.equipment[plan.equipment],
        title: plan.title,
        cadence: {
          kind: "rrule",
          rrule: plan.rrule,
          dtstart: berlinIso(new Date(), plan.firstInDays, 7),
          timezone: DEMO_TIMEZONE,
        },
        leadDays: plan.leadDays,
        graceDays: plan.graceDays,
        color: plan.color,
        assignedUserIds: options.technicianIds?.length
          ? options.technicianIds
          : undefined,
        actingUserId: options.ownerId,
        origin: demoOrigin("schedule", plan.key),
        unique: true,
        // Demo plans belong in no one's Outlook calendar.
        calendarSync: false,
      },
    );
    world.plans[plan.key] = result.scheduleId;
    if (result.created) world.created.push(`Wartungsplan:${plan.title}`);
  }

  cache.set(cacheKey, { world, at: Date.now() });
  return world;
}

/** Forget the cached world of a tenant — after a reset, say. */
export function forgetDemoWorld(tenant?: string): void {
  cache.delete(`${tenant ?? "session"}`);
}
