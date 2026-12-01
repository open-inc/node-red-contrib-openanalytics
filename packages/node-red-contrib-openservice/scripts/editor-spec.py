"""Generates the editor HTML of every node from one spec (run once, the
HTML is committed). Keeps the eight editors consistent: same connection,
tenant and user pickers, same help structure."""
import json, os, html

ROOT = os.path.join(os.path.dirname(__file__), "..", "src", "nodes")
RES = "resources/@openinc/node-red-contrib-openservice/openservice-editor.js"

COMMON = [
    ("server", "Verbindung", "fa-server", {"kind": "config"}),
    ("tenant", "Mandant", "fa-building", {"kind": "picker", "list": "tenant", "tenantScoped": False,
        "tip": "Pflicht mit Master-Key. Mit Session-Token gilt immer der Mandant des Benutzers."}),
]
ACTOR = ("actingUser", "Handelnder Benutzer", "fa-user", {"kind": "picker", "list": "user",
    "tip": "Nur mit Master-Key: wird als Ersteller, Kommentar-Autor bzw. Durchführender eingetragen."})

STATUS_OPTIONS = [("", "— Standard —"), ("inbox", "Eingang (inbox)"), ("backlog", "Backlog"),
    ("active", "In Bearbeitung (active)"), ("pending", "Wartend (pending)"),
    ("done", "Erledigt (done)"), ("cancelled", "Verworfen (cancelled)")]

NODES = {
 "openservice-ticket-create": dict(
   category="open.SERVICE", color="#a6d47f", icon="font-awesome/fa-ticket", palette="Ticket anlegen",
   label="Ticket anlegen", inputs=1, outputs=1,
   fields=COMMON + [ACTOR,
     ("formConfig", "Ticketformular", "fa-list-alt", {"kind": "picker", "list": "formConfig",
        "tip": "Vorbelegungen und Regeln des Formulars gelten. Leer = Formular, das für den Benutzer gilt."}),
     ("title", "Titel", "fa-header", {"kind": "text"}),
     ("description", "Beschreibung", "fa-align-left", {"kind": "textarea"}),
     ("equipment", "Maschine", "fa-cogs", {"kind": "picker", "list": "equipment"}),
     ("project", "Projekt", "fa-folder", {"kind": "picker", "list": "project"}),
     ("statusCategory", "Status", "fa-flag", {"kind": "select", "options": STATUS_OPTIONS}),
     ("priority", "Priorität", "fa-exclamation", {"kind": "number", "placeholder": "0–100"}),
     ("assignedUsers", "Zuständig", "fa-users", {"kind": "picker", "list": "user", "multiple": True}),
     ("origin", "Herkunft (origin)", "fa-tag", {"kind": "text", "placeholder": "automation:node-red:<kennung>"}),
     ("unique", "Nur ein offenes Ticket je Herkunft", "fa-clone", {"kind": "checkbox"}),
   ],
   help="""
<p>Legt ein <b>open.SERVICE-Ticket</b> an — über die Cloud Function
<code>openinc-openservice-create-ticket</code> des Parse-Servers, also genau wie
das Anlegeformular: mit Vorbelegungen und Regeln des Ticketformulars, laufender
Nummer, Berechtigungen und Benachrichtigungen.</p>
<h3>Eingang</h3>
<dl class="message-properties">
 <dt class="optional">payload <span class="property-type">object</span></dt>
 <dd>Überschreibt jede Einstellung und kann alle weiteren Parameter tragen:
 <code>title</code>, <code>description</code>, <code>equipmentId</code>,
 <code>projectId</code>, <code>statusId</code>/<code>statusCategory</code>,
 <code>priority</code>, <code>assignedUserIds</code>, <code>assignedRoleIds</code>,
 <code>tagIds</code>, <code>startDate</code>, <code>dueDate</code>,
 <code>failureStart</code>, <code>failureEnd</code> (Ausfall, speist MTBF/MTTR),
 <code>downtime</code>, <code>estimatedDuration</code>, <code>actualDuration</code>
 (Minuten), <code>ticket</code> (Werte im Format des Ticketformulars),
 <code>sourceTags</code>, <code>origin</code>, <code>unique</code>.</dd>
 <dt class="optional">tenantId / actingUserId <span class="property-type">string</span></dt>
 <dd>Überschreiben Mandant bzw. handelnden Benutzer.</dd>
</dl>
<h3>Ausgang</h3>
<dl class="message-properties">
 <dt>payload <span class="property-type">object</span></dt>
 <dd><code>{ ticketId, created, origin, equipmentId, number }</code> —
 <code>created: false</code>, wenn <i>Nur ein offenes Ticket je Herkunft</i> ein
 offenes Ticket gefunden hat.</dd>
 <dt>ticketId <span class="property-type">string</span></dt><dd></dd>
</dl>
<h3>Herkunft</h3>
<p>Konvention <code>automation:node-red:&lt;kennung&gt;</code>. Das Frontend zeigt
solche Tickets als „Automatisch erzeugt von Node-RED“; mit der Herkunft findet
<i>Ticket aktualisieren</i> das Ticket ohne gespeicherte Id wieder.</p>
<h3>Verbindung</h3>
<p>Nutzt die <code>openinc-parse-config</code> aus
<code>@openinc/node-red-contrib-openinc-parse</code>. Für Produktion empfohlen:
Session-Token eines technischen Benutzers mit passender Rolle — dann prüft der
Server Rechte wie im Frontend. Mit Master-Key schreibt der Server als er selbst;
dann Mandant wählen.</p>
"""),
 "openservice-ticket-update": dict(
   category="open.SERVICE", color="#a6d47f", icon="font-awesome/fa-pencil", palette="Ticket ändern",
   label="Ticket ändern", inputs=1, outputs=1,
   fields=COMMON + [ACTOR,
     ("statusCategory", "Status setzen", "fa-flag", {"kind": "select", "options": STATUS_OPTIONS}),
     ("comment", "Kommentar", "fa-comment", {"kind": "textarea"}),
   ],
   help="""
<p>Ändert ein <b>open.SERVICE-Ticket</b> (<code>openinc-openservice-update-ticket</code>):
Status, Felder, Ausfallfenster, Zuweisungen und/oder ein Kommentar im Ticket-Chat.
Mit Session-Token entscheidet die ACL des Tickets wie auf der Detailseite.</p>
<h3>Eingang</h3>
<dl class="message-properties">
 <dt>payload.ticketId / msg.ticketId <span class="property-type">string</span></dt>
 <dd>Das Ticket. Alternativ <code>payload.origin</code>: das neueste <i>offene</i>
 Ticket dieser Herkunft.</dd>
 <dt class="optional">payload <span class="property-type">object</span></dt>
 <dd>Nur Übergebenes wird geändert, <code>null</code> leert ein Feld:
 <code>statusId</code>/<code>statusCategory</code>, <code>title</code>,
 <code>description</code>, <code>appendDescription</code>, <code>priority</code>,
 <code>projectId</code>, <code>equipmentId</code>, <code>assignedUserIds</code>,
 <code>assignedRoleIds</code>, <code>tagIds</code>, Datumswerte, Dauern,
 <code>comment</code>, <code>authorName</code>.</dd>
</dl>
<h3>Ausgang</h3>
<dl class="message-properties">
 <dt>payload <span class="property-type">object</span></dt>
 <dd><code>{ ticketId, changed, commentId, statusId }</code></dd>
</dl>
"""),
 "openservice-schedule-create": dict(
   category="open.SERVICE", color="#a6d47f", icon="font-awesome/fa-calendar-plus-o", palette="Wartungsplan anlegen",
   label="Wartungsplan anlegen", inputs=1, outputs=1,
   fields=COMMON + [ACTOR,
     ("template", "Vorlage", "fa-clipboard", {"kind": "picker", "list": "template",
        "tip": "Schritte, Rhythmus, Benachrichtigungen und Rollen werden kopiert."}),
     ("equipment", "Maschine", "fa-cogs", {"kind": "picker", "list": "equipment"}),
     ("title", "Titel", "fa-header", {"kind": "text", "placeholder": "leer = Titel der Vorlage"}),
     ("dueInDays", "Einmalig fällig in (Tagen)", "fa-clock-o", {"kind": "number",
        "placeholder": "leer = Rhythmus der Vorlage"}),
     ("origin", "Herkunft (origin)", "fa-tag", {"kind": "text", "placeholder": "automation:node-red:<kennung>"}),
     ("unique", "Nur ein offener Plan je Herkunft", "fa-clone", {"kind": "checkbox"}),
     ("calendarSync", "In Outlook-Kalender synchronisieren", "fa-calendar", {"kind": "checkbox", "default": True}),
   ],
   help="""
<p>Legt einen <b>open.SERVICE-Wartungsplan</b> an
(<code>openinc-openservice-create-schedule</code>) — einmalig oder wiederkehrend,
optional aus einer Vorlage.</p>
<h3>Wann?</h3>
<ol>
 <li><code>payload.cadence</code> — Rhythmus wie im Editor
 (<code>{ kind: "rrule", rrule, dtstart, timezone }</code>)</li>
 <li><code>payload.due</code> oder <i>Einmalig fällig in</i> — ein einzelner Termin</li>
 <li>Rhythmus der Vorlage ab <code>payload.startAt</code> (Standard: jetzt)</li>
</ol>
<h3>Eingang</h3>
<dl class="message-properties">
 <dt class="optional">payload <span class="property-type">object</span></dt>
 <dd>Überschreibt die Einstellungen; außerdem <code>steps</code>,
 <code>description</code>, <code>color</code>, <code>leadDays</code>,
 <code>graceDays</code>, <code>escalationAfterDays</code>,
 <code>assignedUserIds</code>, <code>assignedRoleIds</code>, <code>asset</code>,
 <code>timezone</code> (Standard <code>Europe/Berlin</code>).</dd>
</dl>
<h3>Ausgang</h3>
<dl class="message-properties">
 <dt>payload <span class="property-type">object</span></dt>
 <dd><code>{ scheduleId, created, origin, due, equipmentId, templateId }</code></dd>
</dl>
"""),
 "openservice-execution-record": dict(
   category="open.SERVICE", color="#a6d47f", icon="font-awesome/fa-check-square-o", palette="Wartung erfassen",
   label="Wartung erfassen", inputs=1, outputs=1,
   fields=COMMON + [("actingUser", "Durchgeführt von", "fa-user", {"kind": "picker", "list": "user",
        "tip": "Pflicht mit Master-Key: ein abgeschlossenes Protokoll braucht immer eine Person."}),
     ("schedule", "Wartungsplan", "fa-calendar", {"kind": "picker", "list": "schedule",
        "tip": "Leer = aus msg.scheduleId / payload.scheduleId / payload.scheduleOrigin."}),
     ("description", "Bemerkung", "fa-align-left", {"kind": "textarea"}),
   ],
   help="""
<p>Erfasst eine <b>durchgeführte Wartung</b>
(<code>openinc-openservice-record-execution</code>) — das Protokoll, das der
Durchführungs-Runner beim Abzeichnen schreibt.</p>
<h3>Eingang</h3>
<dl class="message-properties">
 <dt class="optional">payload <span class="property-type">object</span></dt>
 <dd><code>scheduleId</code> oder <code>scheduleOrigin</code> (bzw.
 <code>equipmentId</code> + <code>title</code> für eine direkte Wartung),
 <code>occurrence</code> (der Termin, den die Durchführung erledigt),
 <code>completedAt</code> (Standard: jetzt), <code>stepResults</code> (Standard:
 alle Schritte erledigt), <code>complete: false</code> (nur eröffnen).</dd>
</dl>
<h3>Ausgang</h3>
<dl class="message-properties">
 <dt>payload <span class="property-type">object</span></dt>
 <dd><code>{ executionId, scheduleId, completedAt }</code></dd>
</dl>
"""),
}

DEMO_WARNING = """
<p style="padding:6px;border-left:4px solid #f0a830;background:#fff7e6">
<b>Erzeugt Demodaten.</b> Nur für Demo-Instanzen — nicht in einem produktiven
Mandanten verwenden. Alles, was dieser Node anlegt, trägt die Herkunft
<code>automation:demo:…</code> und wird im Frontend als „Demodaten“ markiert.</p>
"""

NODES.update({
 "openservice-demo-setup": dict(
   category="open.SERVICE Demo", color="#f0a830", icon="font-awesome/fa-flask", palette="DEMO Stammdaten",
   label="DEMO: Stammdaten anlegen", inputs=1, outputs=1,
   fields=COMMON + [
     ("plantSource", "Quelle des Werks", "fa-sitemap", {"kind": "picker", "list": "source",
        "tip": "Source-Tag der Demo-Sensorik. Die Maschinen erben ihn — dann rechnet der KPI-Job MTBF/MTTR."}),
     ("owner", "Verantwortlich", "fa-user", {"kind": "picker", "list": "user",
        "tip": "Projektleiter und Besitzer der Wartungspläne (Master-Key: Pflicht für sichtbare Pläne)."}),
     ("technicians", "Techniker", "fa-users", {"kind": "picker", "list": "user", "multiple": True,
        "tip": "Werden den Wartungsplänen zugewiesen."}),
   ],
   help=DEMO_WARNING + """
<p>Legt im gewählten Mandanten die <b>Stammdaten der Demo</b> an:
Status (nur fehlende Kategorien), Tags, drei Projekte, ein Werk mit Hallen und
sieben Maschinen, vier Wartungsvorlagen und acht wiederkehrende Wartungspläne.</p>
<p><b>Idempotent:</b> Ein zweiter Lauf legt nichts doppelt an — Stammdaten
werden über ihre Bezeichnung im Mandanten gefunden, Pläne über ihre Herkunft.
Einfach beim Start einmal auslösen (Inject „beim Start“).</p>
<p>Die Simulations-Nodes rufen das bei Bedarf selbst auf; dieser Node ist der
explizite Weg, z. B. um nach einer Bereinigung neu aufzusetzen.</p>
<h3>Ausgang</h3>
<dl class="message-properties">
 <dt>payload <span class="property-type">object</span></dt>
 <dd>Ids aller Demo-Stammdaten und was neu angelegt wurde.</dd>
</dl>
"""),
 "openservice-demo-tickets": dict(
   category="open.SERVICE Demo", color="#f0a830", icon="font-awesome/fa-flask", palette="DEMO Tickets",
   label="DEMO: Ticket-Simulation", inputs=1, outputs=1,
   fields=COMMON + [
     ("reporters", "Melder", "fa-user", {"kind": "picker", "list": "user", "multiple": True,
        "tip": "Wer Tickets meldet (Ersteller). Leer = ohne Ersteller."}),
     ("technicians", "Techniker", "fa-users", {"kind": "picker", "list": "user", "multiple": True,
        "tip": "Wer Tickets bearbeitet, kommentiert und schließt."}),
     ("newTicketChance", "Neues Ticket je Takt (%)", "fa-plus", {"kind": "number", "default": "15"}),
     ("progressChance", "Fortschritt je offenem Ticket (%)", "fa-step-forward", {"kind": "number", "default": "20"}),
     ("maxOpen", "Höchstens offene Tickets", "fa-inbox", {"kind": "number", "default": "15"}),
     ("maxChanges", "Höchstens Änderungen je Takt", "fa-tachometer", {"kind": "number", "default": "3"}),
     ("workingHoursOnly", "Nur Mo–Fr, 6–22 Uhr", "fa-clock-o", {"kind": "checkbox", "default": True}),
   ],
   help=DEMO_WARNING + """
<p>Simuliert den <b>Ticket-Alltag einer Instandhaltung</b>. Jede eingehende
Nachricht ist ein <b>Takt</b> — z. B. ein Inject alle 10 Minuten. Pro Takt:</p>
<ul>
 <li>mit der eingestellten Wahrscheinlichkeit ein <b>neues Ticket</b> aus einem
 Katalog realistischer Störungen, Wartungs- und Prüfaufgaben — Störungen mit
 Ausfallbeginn, damit MTBF/MTTR entstehen;</li>
 <li>für offene Demo-Tickets <b>Fortschritt</b>: Eingang → In Bearbeitung
 (zugewiesen, Kommentar) → ggf. Wartend (Ersatzteil) → Erledigt (Lösung als
 Kommentar, Ausfallende, Reparaturdauer); selten verworfen (Duplikat).</li>
</ul>
<p>Die Daten entstehen also mit der Zeit — nach einigen Tagen Laufzeit hat die
Demo eine glaubwürdige Historie. Stammdaten werden beim ersten Takt bei Bedarf
angelegt (wie <i>DEMO: Stammdaten anlegen</i>).</p>
<p><code>msg.force = true</code> ignoriert Arbeitszeit und Wahrscheinlichkeit
für neue Tickets (zum Ausprobieren).</p>
<h3>Ausgang</h3>
<dl class="message-properties">
 <dt>payload <span class="property-type">object</span></dt>
 <dd><code>{ created: [...], changed: [...], open }</code> — was der Takt getan hat.</dd>
</dl>
"""),
 "openservice-demo-maintenance": dict(
   category="open.SERVICE Demo", color="#f0a830", icon="font-awesome/fa-flask", palette="DEMO Wartung",
   label="DEMO: Wartungs-Simulation", inputs=1, outputs=1,
   fields=COMMON + [
     ("technicians", "Techniker", "fa-users", {"kind": "picker", "list": "user", "multiple": True,
        "tip": "Pflicht: wer die Wartungen durchführt (performedBy)."}),
     ("findingChance", "Befund je Durchführung (%)", "fa-search", {"kind": "number", "default": "10"}),
     ("oneOffChance", "Zusätzlicher Einzeltermin je Takt (%)", "fa-calendar-plus-o", {"kind": "number", "default": "2"}),
     ("workingHoursOnly", "Nur Mo–Fr, 6–22 Uhr", "fa-clock-o", {"kind": "checkbox", "default": True}),
   ],
   help=DEMO_WARNING + """
<p>Simuliert die <b>Durchführung der Demo-Wartungspläne</b>. Jede eingehende
Nachricht ist ein <b>Takt</b> (z. B. alle 15 Minuten). Pro Takt:</p>
<ul>
 <li>jeder fällige Demo-Plan wird <b>durchgeführt</b> — je nach Plan pünktlich,
 meist etwas spät oder unregelmäßig, damit die Prognose der Pläne
 unterschiedliche Bilder zeigt. Das Protokoll nennt den erledigten Termin
 (<code>occurrence</code>) und einen Techniker;</li>
 <li>mit der eingestellten Wahrscheinlichkeit ergibt eine Durchführung einen
 <b>Befund</b>: ein Folge-Ticket an der Maschine;</li>
 <li>selten ein zusätzlicher <b>Einzeltermin</b> aus einer Vorlage (wie ihn
 ein Alarm anlegen würde), der ein paar Tage später erledigt wird.</li>
</ul>
<p><code>msg.force = true</code> ignoriert die Arbeitszeit.</p>
<h3>Ausgang</h3>
<dl class="message-properties">
 <dt>payload <span class="property-type">object</span></dt>
 <dd><code>{ performed: [...], findings: [...], created: [...] }</code></dd>
</dl>
"""),
})


def field_html(name, label, icon, spec):
    kind = spec["kind"]
    tip = f'\n  <div class="form-tips">{spec["tip"]}</div>' if spec.get("tip") else ""
    if kind == "checkbox":
        return f'''<div class="form-row">
  <label>&nbsp;</label>
  <input type="checkbox" id="node-input-{name}" style="display:inline-block;width:auto;vertical-align:top">
  <label for="node-input-{name}" style="width:auto"><i class="fa {icon}"></i> {label}</label>{tip}
</div>'''
    if kind == "select":
        opts = "".join(f'<option value="{v}">{html.escape(t)}</option>' for v, t in spec["options"])
        return f'''<div class="form-row">
  <label for="node-input-{name}"><i class="fa {icon}"></i> {label}</label>
  <select id="node-input-{name}" style="width:70%">{opts}</select>{tip}
</div>'''
    if kind == "textarea":
        return f'''<div class="form-row">
  <label for="node-input-{name}"><i class="fa {icon}"></i> {label}</label>
  <textarea id="node-input-{name}" rows="3" style="width:70%"></textarea>{tip}
</div>'''
    ph = f' placeholder="{html.escape(spec["placeholder"])}"' if spec.get("placeholder") else ""
    typ = "number" if kind == "number" else "text"
    return f'''<div class="form-row">
  <label for="node-input-{name}"><i class="fa {icon}"></i> {label}</label>
  <input type="{typ}" id="node-input-{name}" style="width:70%"{ph}>{tip}
</div>'''


for node, d in NODES.items():
    defaults = {"name": {"value": ""}}
    pickers = []
    for name, label, icon, spec in d["fields"]:
        if spec["kind"] == "config":
            defaults[name] = {"value": "", "type": "openinc-parse-config", "required": True}
        elif spec["kind"] == "checkbox":
            defaults[name] = {"value": bool(spec.get("default", False))}
        else:
            defaults[name] = {"value": spec.get("default", "")}
        if spec["kind"] == "picker":
            opts = {}
            if spec.get("multiple"): opts["multiple"] = True
            if spec.get("tenantScoped") is False: opts["tenantScoped"] = False
            pickers.append((name, spec["list"], opts))
    form = ['''<div class="form-row">
  <label for="node-input-name"><i class="fa fa-tag"></i> Name</label>
  <input type="text" id="node-input-name" placeholder="Name" style="width:70%">
</div>''']
    for f in d["fields"]:
        if f[3]["kind"] == "config":
            form.append(f'''<div class="form-row">
  <label for="node-input-{f[0]}"><i class="fa {f[2]}"></i> {f[1]}</label>
  <input type="text" id="node-input-{f[0]}">
  <div class="form-tips">Parse-Verbindung aus <code>@openinc/node-red-contrib-openinc-parse</code>. Für die Auswahllisten muss sie deployt sein.</div>
</div>''')
        else:
            form.append(field_html(*f))
    picker_js = "\n".join(
        f'        OpenServiceEditor.picker({json.dumps(n)}, {json.dumps(k)}, {json.dumps(o)});' for n, k, o in pickers)
    demo = node.startswith("openservice-demo")
    js = f'''<script type="text/javascript" src="{RES}"></script>
<script type="text/javascript">
  RED.nodes.registerType({json.dumps(node)}, {{
    category: {json.dumps(d["category"])},
    color: {json.dumps(d["color"])},
    defaults: {json.dumps(defaults, ensure_ascii=False)},
    inputs: {d["inputs"]},
    outputs: {d["outputs"]},
    icon: {json.dumps(d["icon"])},
    paletteLabel: {json.dumps(d["palette"], ensure_ascii=False)},
    label: function () {{
      return this.name || {json.dumps(d["label"], ensure_ascii=False)};
    }},
    labelStyle: function () {{
      return this.name ? "node_label_italic" : "";
    }},
    oneditprepare: function () {{
{picker_js}
    }},
  }});
</script>
'''
    template = f'''<script type="text/html" data-template-name="{node}">
{chr(10).join(form)}
</script>
'''
    helptext = f'''<script type="text/html" data-help-name="{node}">{d["help"]}</script>
'''
    out = os.path.join(ROOT, node, f"{node}.html")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, "w", encoding="utf-8").write(js + "\n" + template + "\n" + helptext)
    print("wrote", out)
