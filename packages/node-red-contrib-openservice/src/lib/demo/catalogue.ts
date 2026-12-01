/**
 * The open.SERVICE demo world: a mid-sized manufacturer with one plant
 * (machining, assembly, utilities, warehouse), three projects, four maintenance
 * templates, eight recurring plans and a catalogue of things that go wrong.
 *
 * Every text is written the way a maintenance team writes, so the data holds up
 * when a customer reads it. The plant follows the sample data of the ticket
 * plugin (`createSampleData.ts`), so screenshots and demos match.
 *
 * Keys (`baz02`, `filterwechsel`, …) are this package's identity for a record:
 * master data is found again by its label within the tenant, plans and tickets
 * by their origin `automation:demo:<kind>:<key>…`.
 */

export const DEMO_SOURCE = "demo";

export type StatusCategory =
  "inbox" | "active" | "pending" | "done" | "cancelled";

export const DEMO_STATUSES: {
  category: StatusCategory;
  label: string;
  color: string;
  order: number;
}[] = [
  { category: "inbox", label: "Offen", color: "#52c41a", order: 1 },
  { category: "active", label: "In Bearbeitung", color: "#1890ff", order: 2 },
  { category: "pending", label: "Ausstehend", color: "#faad14", order: 3 },
  { category: "done", label: "Erledigt", color: "#722ed1", order: 4 },
  { category: "cancelled", label: "Verworfen", color: "#d9d9d9", order: 5 },
];

export type TagKey =
  | "fault"
  | "service"
  | "inspection"
  | "electrical"
  | "mechanical"
  | "site"
  | "area"
  | "machine";

export const DEMO_TAGS: Record<
  TagKey,
  { label: string; type: "ticket" | "equipment"; color?: string }
> = {
  fault: { label: "Störung", type: "ticket", color: "#f5222d" },
  service: { label: "Wartung", type: "ticket", color: "#52c41a" },
  inspection: { label: "Prüfung", type: "ticket", color: "#13c2c2" },
  electrical: { label: "Elektrik", type: "ticket", color: "#722ed1" },
  mechanical: { label: "Mechanik", type: "ticket", color: "#fa8c16" },
  site: { label: "Standort", type: "equipment" },
  area: { label: "Bereich", type: "equipment" },
  machine: { label: "Anlage", type: "equipment" },
};

export type ProjectKey = "production" | "facility" | "shutdown";

export const DEMO_PROJECTS: Record<
  ProjectKey,
  {
    label: string;
    shortcode: string;
    description: string;
    color: string;
  }
> = {
  production: {
    label: "Instandhaltung Fertigung",
    shortcode: "IHF",
    description:
      "Störungen, Reparaturen und Wartung an den Produktionsanlagen in Zerspanung und Montage.",
    color: "#1677ff",
  },
  facility: {
    label: "Gebäudetechnik",
    shortcode: "GBT",
    description:
      "Heizung, Lüftung, Beleuchtung, Tore und die Druckluftversorgung.",
    color: "#fa8c16",
  },
  shutdown: {
    label: "Revision Betriebsurlaub",
    shortcode: "REV",
    description:
      "Arbeiten, die nur bei stillstehender Produktion möglich sind, gesammelt für den nächsten Betriebsurlaub.",
    color: "#722ed1",
  },
};

export type EquipmentKey =
  | "plant"
  | "machining"
  | "assembly"
  | "utilities"
  | "warehouse"
  | "baz02"
  | "baz03"
  | "ma4"
  | "rf21"
  | "k01"
  | "k02"
  | "gate";

/** In creation order: a parent always comes before its children. */
export const DEMO_EQUIPMENT: {
  key: EquipmentKey;
  label: string;
  tag: TagKey;
  parent?: EquipmentKey;
}[] = [
  { key: "plant", label: "Werk Gütersloh", tag: "site" },
  {
    key: "machining",
    label: "Halle 1 – Zerspanung",
    tag: "area",
    parent: "plant",
  },
  { key: "assembly", label: "Halle 2 – Montage", tag: "area", parent: "plant" },
  { key: "utilities", label: "Technikzentrale", tag: "area", parent: "plant" },
  { key: "warehouse", label: "Lagerhalle 4", tag: "area", parent: "plant" },
  {
    key: "baz02",
    label: "Bearbeitungszentrum BAZ-02",
    tag: "machine",
    parent: "machining",
  },
  {
    key: "baz03",
    label: "Bearbeitungszentrum BAZ-03",
    tag: "machine",
    parent: "machining",
  },
  {
    key: "ma4",
    label: "Montageanlage MA-4",
    tag: "machine",
    parent: "assembly",
  },
  {
    key: "rf21",
    label: "Rollenförderer RF-21",
    tag: "machine",
    parent: "assembly",
  },
  {
    key: "k01",
    label: "Schraubenkompressor K-01",
    tag: "machine",
    parent: "utilities",
  },
  {
    key: "k02",
    label: "Schraubenkompressor K-02",
    tag: "machine",
    parent: "utilities",
  },
  {
    key: "gate",
    label: "Sektionaltor T-4.2",
    tag: "machine",
    parent: "warehouse",
  },
];

export interface DemoStep {
  title: string;
  description: string;
  required?: boolean;
}

export type TemplateKey = "cnc" | "compressor" | "conveyor" | "safety";

export const DEMO_TEMPLATES: Record<
  TemplateKey,
  {
    title: string;
    description: string;
    /** Default rhythm of plans made from the template. */
    rrule: string;
    steps: DemoStep[];
  }
> = {
  cnc: {
    title: "Wartung Bearbeitungszentrum",
    description:
      "Regelmäßige Wartung eines CNC-Bearbeitungszentrums nach Herstellervorgabe.",
    rrule: "FREQ=WEEKLY;INTERVAL=2",
    steps: [
      {
        title: "Sichtprüfung",
        description:
          "Arbeitsraum, Abdeckungen und Leitungen auf Schäden prüfen.",
        required: true,
      },
      {
        title: "Zentralschmierung",
        description: "Füllstand prüfen, bei Bedarf nachfüllen.",
      },
      {
        title: "Kühlschmierstoff",
        description: "Konzentration mit dem Refraktometer messen, Soll 6–8 %.",
        required: true,
      },
      {
        title: "Späneförderer",
        description: "Kratzband und Rücklauf von Spänen befreien.",
      },
    ],
  },
  compressor: {
    title: "Kompressor-Inspektion",
    description: "Inspektion eines Schraubenkompressors der Druckluftstation.",
    rrule: "FREQ=WEEKLY;INTERVAL=4",
    steps: [
      {
        title: "Ölstand prüfen",
        description: "Bei laufender Maschine im Schauglas ablesen.",
        required: true,
      },
      {
        title: "Ansaugfilter",
        description: "Differenzdruck ablesen, Filter bei Bedarf tauschen.",
      },
      {
        title: "Kondensatableiter",
        description: "Funktion des Ableiters prüfen (Testtaste).",
        required: true,
      },
    ],
  },
  conveyor: {
    title: "Fördertechnik prüfen",
    description: "Sichtprüfung und Schmierung von Förderstrecken.",
    rrule: "FREQ=WEEKLY;INTERVAL=1",
    steps: [
      {
        title: "Riemen und Ketten",
        description: "Spannung und Verschleiß prüfen.",
        required: true,
      },
      {
        title: "Lager abschmieren",
        description: "Schmiernippel an Umlenk- und Antriebsstation.",
      },
    ],
  },
  safety: {
    title: "Sicherheitstechnik prüfen",
    description: "Funktionsprüfung von Not-Halt, Lichtgitter und Schutztüren.",
    rrule: "FREQ=MONTHLY;INTERVAL=1",
    steps: [
      {
        title: "Not-Halt",
        description: "Jeden Not-Halt-Taster auslösen, Abschaltung prüfen.",
        required: true,
      },
      {
        title: "Lichtgitter",
        description: "Testkörper durch das Schutzfeld führen.",
        required: true,
      },
      {
        title: "Schutztüren",
        description: "Zuhaltung und Türschalter prüfen.",
      },
    ],
  },
};

/**
 * How punctually a plan is performed — what makes the forecast card of the
 * plans show different verdicts after a few weeks:
 * - `steady` — within a day of the due date: a dependable rhythm;
 * - `late` — two to five days late, every time;
 * - `erratic` — anywhere from on time to two weeks late.
 */
export type Punctuality = "steady" | "late" | "erratic";

export const DEMO_PLANS: {
  key: string;
  template: TemplateKey;
  equipment: EquipmentKey;
  title: string;
  /** Must match `intervalDays` — the simulation counts in days. */
  rrule: string;
  intervalDays: number;
  /** Days from the setup until the first appointment. */
  firstInDays: number;
  punctuality: Punctuality;
  leadDays?: number;
  graceDays?: number;
  color?: string;
}[] = [
  {
    key: "baz02-wartung",
    template: "cnc",
    equipment: "baz02",
    title: "BAZ-02 — Wartung",
    rrule: "FREQ=WEEKLY;INTERVAL=2",
    intervalDays: 14,
    firstInDays: 1,
    punctuality: "steady",
    color: "#1677ff",
  },
  {
    key: "baz03-wartung",
    template: "cnc",
    equipment: "baz03",
    title: "BAZ-03 — Wartung",
    rrule: "FREQ=WEEKLY;INTERVAL=2",
    intervalDays: 14,
    firstInDays: 3,
    punctuality: "late",
    leadDays: 2,
    graceDays: 3,
  },
  {
    key: "k01-inspektion",
    template: "compressor",
    equipment: "k01",
    title: "K-01 — Inspektion",
    rrule: "FREQ=WEEKLY;INTERVAL=4",
    intervalDays: 28,
    firstInDays: 2,
    punctuality: "steady",
    color: "#fa8c16",
  },
  {
    key: "k02-inspektion",
    template: "compressor",
    equipment: "k02",
    title: "K-02 — Inspektion",
    rrule: "FREQ=WEEKLY;INTERVAL=4",
    intervalDays: 28,
    firstInDays: 9,
    punctuality: "erratic",
  },
  {
    key: "rf21-pruefung",
    template: "conveyor",
    equipment: "rf21",
    title: "RF-21 — Wöchentliche Prüfung",
    rrule: "FREQ=WEEKLY;INTERVAL=1",
    intervalDays: 7,
    firstInDays: 0,
    punctuality: "steady",
  },
  {
    key: "ma4-sicherheit",
    template: "safety",
    equipment: "ma4",
    title: "MA-4 — Sicherheitstechnik",
    rrule: "FREQ=DAILY;INTERVAL=30",
    intervalDays: 30,
    firstInDays: 5,
    punctuality: "late",
    color: "#f5222d",
  },
  {
    key: "ma4-foerdertechnik",
    template: "conveyor",
    equipment: "ma4",
    title: "MA-4 — Fördertechnik",
    rrule: "FREQ=WEEKLY;INTERVAL=1",
    intervalDays: 7,
    firstInDays: 2,
    punctuality: "erratic",
  },
  {
    key: "tor-pruefung",
    template: "safety",
    equipment: "gate",
    title: "Tor T-4.2 — Sicherheitsprüfung",
    rrule: "FREQ=DAILY;INTERVAL=30",
    intervalDays: 30,
    firstInDays: 12,
    punctuality: "steady",
  },
];

/** A one-off appointment as an alarm would create it ("filter is getting full"). */
export const DEMO_ONE_OFFS: {
  template: TemplateKey;
  equipment: EquipmentKey;
  title: string;
  dueInDays: number;
}[] = [
  {
    template: "compressor",
    equipment: "k01",
    title: "K-01 — Ansaugfilter tauschen (Differenzdruck hoch)",
    dueInDays: 2,
  },
  {
    template: "cnc",
    equipment: "baz03",
    title: "BAZ-03 — KSS-Konzentration nachregeln",
    dueInDays: 1,
  },
  {
    template: "conveyor",
    equipment: "rf21",
    title: "RF-21 — Zahnriemen nachspannen",
    dueInDays: 3,
  },
];

export type ScenarioKind = "fault" | "service" | "inspection";

/**
 * What can go wrong. A scenario becomes a ticket; its comments are what the
 * technicians write while working it, its resolution what closes it.
 */
export interface Scenario {
  key: string;
  kind: ScenarioKind;
  title: string;
  description: string;
  equipment?: EquipmentKey;
  project: ProjectKey;
  tags: TagKey[];
  priority: number;
  /** Days until it is due. */
  dueInDays: number;
  /** Relative weight when drawing a new ticket. */
  weight: number;
  /** Minutes of active repair, as a range. */
  repairMinutes: [number, number];
  /** Written when somebody starts on it. */
  start: string[];
  /** Written when it has to wait (parts, contractor). Empty: never waits. */
  waiting: string[];
  /** Written when it is closed. */
  resolution: string[];
}

export const DEMO_SCENARIOS: Scenario[] = [
  {
    key: "kuehlmittelpumpe",
    kind: "fault",
    title: "Kühlmittelpumpe BAZ-02 fördert nicht",
    description:
      "Die Maschine meldet „Kühlmitteldruck zu gering“ und bricht die Bearbeitung ab. Die Pumpe läuft hörbar, fördert aber kaum.",
    equipment: "baz02",
    project: "production",
    tags: ["fault", "mechanical"],
    priority: 85,
    dueInDays: 1,
    weight: 3,
    repairMinutes: [45, 180],
    start: [
      "Saugkorb im Kühlmitteltank geprüft — komplett mit Spänen zugesetzt.",
      "Bin an der Maschine, Pumpe ist ausgebaut.",
    ],
    waiting: ["Laufrad beschädigt, Ersatzpumpe beim Hersteller angefragt."],
    resolution: [
      "Saugkorb gereinigt, Druck ist wieder da. Maschine läuft.",
      "Ersatzpumpe eingebaut, Kühlmitteldruck stabil bei 4,8 bar.",
    ],
  },
  {
    key: "spaenefoerderer",
    kind: "fault",
    title: "Späneförderer BAZ-03 blockiert",
    description:
      "Das Kratzband steht, der Motorschutz hat ausgelöst. Vermutlich haben sich lange Fließspäne im Rücklauf verklemmt.",
    equipment: "baz03",
    project: "production",
    tags: ["fault", "mechanical"],
    priority: 70,
    dueInDays: 0,
    weight: 4,
    repairMinutes: [30, 120],
    start: ["Kratzband freigelegt, zwei Scharnierplatten sind verbogen."],
    waiting: ["Ersatz-Scharnierplatten sind bestellt, provisorisch gerichtet."],
    resolution: [
      "Fließspäne entfernt, Motorschutz zurückgesetzt, Band läuft wieder.",
      "Scharnierplatten getauscht, Probelauf ohne Befund.",
    ],
  },
  {
    key: "lichtgitter",
    kind: "fault",
    title: "Lichtgitter an der MA-4 löst sporadisch aus",
    description:
      "Mehrmals pro Schicht ein ungewollter Halt, ohne dass jemand im Schutzfeld steht. Verdacht auf verschmutzte Optik oder einen Wackelkontakt am Stecker.",
    equipment: "ma4",
    project: "production",
    tags: ["fault", "electrical"],
    priority: 60,
    dueInDays: 2,
    weight: 3,
    repairMinutes: [20, 90],
    start: [
      "Die Empfängerseite war stark mit Ölnebel verschmutzt. Gereinigt, wir beobachten.",
    ],
    waiting: [],
    resolution: [
      "Der M12-Stecker am Sender hatte Spiel. Neu gesteckt und gesichert — seitdem kein Fehlhalt.",
      "Optik gereinigt, seit zwei Schichten kein Fehlhalt mehr.",
    ],
  },
  {
    key: "not-halt",
    kind: "fault",
    title: "Not-Halt-Taster an Station 3 ohne Funktion",
    description:
      "Der Not-Halt an Station 3 der MA-4 unterbricht den Sicherheitskreis nicht. Anlage bis zur Klärung gesperrt.",
    equipment: "ma4",
    project: "production",
    tags: ["fault", "electrical"],
    priority: 95,
    dueInDays: 0,
    weight: 1,
    repairMinutes: [30, 60],
    start: ["Anlage gesperrt, Elektriker ist unterwegs."],
    waiting: [],
    resolution: [
      "Kontaktelement am Not-Halt-Taster defekt und getauscht. Sicherheitskreis geprüft, Prüfung im Anlagenbuch dokumentiert, Anlage wieder freigegeben.",
    ],
  },
  {
    key: "zahnriemen",
    kind: "fault",
    title: "Zahnriemen am Rollenförderer RF-21 gerissen",
    description:
      "Der Zahnriemen an der Umlenkstation ist gerissen, die Strecke steht. Teile stauen sich vor der Montage.",
    equipment: "rf21",
    project: "production",
    tags: ["fault", "mechanical"],
    priority: 80,
    dueInDays: 0,
    weight: 2,
    repairMinutes: [60, 150],
    start: ["Strecke abgesperrt, alter Riemen ist raus."],
    waiting: [
      "Ersatzriemen HTD 8M, 30 mm ist nicht am Lager — Eilbestellung läuft.",
    ],
    resolution: [
      "Neuer Zahnriemen montiert und gespannt, Strecke läuft wieder.",
    ],
  },
  {
    key: "kompressor-temperatur",
    kind: "fault",
    title: "K-01 schaltet wegen Übertemperatur ab",
    description:
      "Der Kompressor geht nach etwa 40 Minuten Last auf Störung „Endtemperatur zu hoch“. K-02 übernimmt, hat aber keine Reserve mehr.",
    equipment: "k01",
    project: "facility",
    tags: ["fault", "mechanical"],
    priority: 75,
    dueInDays: 1,
    weight: 2,
    repairMinutes: [60, 240],
    start: ["Kühler ist stark verschmutzt, wird ausgeblasen."],
    waiting: [
      "Thermostatventil defekt, Kaeser-Service ist für übermorgen bestellt.",
    ],
    resolution: [
      "Ölkühler gereinigt und Thermostatventil getauscht, Endtemperatur unter Last 82 °C.",
    ],
  },
  {
    key: "tor",
    kind: "fault",
    title: "Sektionaltor T-4.2 fährt nicht mehr ganz auf",
    description:
      "Das Tor bleibt etwa einen Meter vor der Endlage stehen. Stapler kommen mit hoher Ladung nicht mehr durch.",
    equipment: "gate",
    project: "facility",
    tags: ["fault", "electrical"],
    priority: 50,
    dueInDays: 2,
    weight: 2,
    repairMinutes: [30, 90],
    start: ["Endschalter oben ist verstellt, wird neu justiert."],
    waiting: ["Torservice muss die Federspannung prüfen, Termin angefragt."],
    resolution: ["Endschalter justiert, Tor fährt wieder in die Endlage."],
  },
  {
    key: "hallenlicht",
    kind: "fault",
    title: "Hallenbeleuchtung in Halle 2, Gasse C ausgefallen",
    description:
      "Drei LED-Hallenstrahler über Gasse C sind dunkel. Die Sicherung ist in Ordnung.",
    equipment: "assembly",
    project: "facility",
    tags: ["electrical"],
    priority: 35,
    dueInDays: 3,
    weight: 2,
    repairMinutes: [30, 120],
    start: ["Hubsteiger ist bestellt, Treiber werden geprüft."],
    waiting: ["Zwei LED-Treiber defekt, Ersatz ist bestellt."],
    resolution: ["LED-Treiber getauscht, alle Strahler in Gasse C leuchten."],
  },
  {
    key: "druckluftleckage",
    kind: "service",
    title: "Druckluftleckage an der Wartungseinheit MA-4",
    description:
      "Deutlich hörbares Zischen am Filterregler der Wartungseinheit. Bei Stillstand fällt der Druck langsam ab.",
    equipment: "ma4",
    project: "production",
    tags: ["service"],
    priority: 30,
    dueInDays: 4,
    weight: 3,
    repairMinutes: [15, 45],
    start: ["Leck am Filterregler lokalisiert."],
    waiting: [],
    resolution: ["O-Ring am Filterbehälter getauscht, dicht."],
  },
  {
    key: "lueftungsfilter",
    kind: "service",
    title: "Filtermatten der Lüftungsanlage in Halle 1 wechseln",
    description:
      "Die Differenzdruckanzeige der Lüftungsanlage steht im roten Bereich.",
    equipment: "machining",
    project: "facility",
    tags: ["service"],
    priority: 15,
    dueInDays: 7,
    weight: 2,
    repairMinutes: [45, 90],
    start: ["Filtermatten sind vorrätig, Wechsel heute Nachmittag."],
    waiting: [],
    resolution: [
      "Filtermatten gewechselt, Differenzdruck wieder im grünen Bereich.",
    ],
  },
  {
    key: "dguv",
    kind: "inspection",
    title: "DGUV-V3-Prüfung der ortsveränderlichen Geräte",
    description:
      "Wiederkehrende Prüfung aller ortsveränderlichen elektrischen Betriebsmittel durch den externen Prüfdienst.",
    project: "facility",
    tags: ["inspection", "electrical"],
    priority: 30,
    dueInDays: 21,
    weight: 1,
    repairMinutes: [240, 480],
    start: ["Angebot des Prüfdienstes liegt vor, Freigabe beim Einkauf."],
    waiting: ["Prüfdienst kommt in KW 3, Geräteliste ist übergeben."],
    resolution: [
      "Prüfung abgeschlossen: 212 Geräte geprüft, 4 ausgesondert. Protokoll liegt in der Technikzentrale.",
    ],
  },
  {
    key: "druckbehaelter",
    kind: "inspection",
    title: "Innere Prüfung der Druckluftbehälter",
    description:
      "Wiederkehrende innere Prüfung nach BetrSichV durch die ZÜS. Geht nur drucklos, die Druckluftversorgung muss dafür einen Tag abgeschaltet werden.",
    equipment: "k01",
    project: "shutdown",
    tags: ["inspection"],
    priority: 60,
    dueInDays: 30,
    weight: 1,
    repairMinutes: [300, 480],
    start: ["Termin mit der ZÜS steht, Abschaltung ist angekündigt."],
    waiting: ["Wartet auf den Betriebsurlaub."],
    resolution: ["Prüfung ohne Mängel, Prüfbescheinigung abgelegt."],
  },
];

/** Comments when a ticket turns out to be a duplicate. */
export const DEMO_DUPLICATE_COMMENT =
  "Doppelt erfasst — wird im bereits offenen Ticket bearbeitet.";

/** Comment of a finding raised during a maintenance. */
export const DEMO_FINDINGS: {
  template: TemplateKey;
  title: string;
  description: string;
}[] = [
  {
    template: "cnc",
    title: "Abstreifer an der Y-Achse verschlissen",
    description:
      "Bei der Wartung aufgefallen: Der Abstreifer der Y-Achsabdeckung ist eingerissen, Späne gelangen unter die Abdeckung.",
  },
  {
    template: "compressor",
    title: "Ölverlust am Kompressor",
    description:
      "Bei der Inspektion aufgefallen: Ölspuren unter dem Abscheidebehälter. Verschraubung prüfen.",
  },
  {
    template: "conveyor",
    title: "Lager an der Antriebsstation läuft rau",
    description:
      "Bei der Prüfung aufgefallen: Das Lager der Antriebswelle macht Geräusche. Austausch einplanen.",
  },
  {
    template: "safety",
    title: "Schutztürschalter löst verzögert aus",
    description:
      "Bei der Prüfung aufgefallen: Der Türschalter an Schutztür 2 meldet erst nach mehrmaligem Öffnen.",
  },
];
