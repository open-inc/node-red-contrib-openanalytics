/* global $, RED */
// Editor helpers shared by every node of @openinc/node-red-contrib-openservice.
// Served by Node-RED from the package's `resources/` folder and loaded by each
// node's HTML. Runs in the browser only.
(function () {
  "use strict";

  if (window.OpenServiceEditor) return;

  function lookup(kind, server, tenant) {
    return $.getJSON("openservice/lookup", {
      kind: kind,
      server: server,
      tenant: tenant || "",
    });
  }

  /**
   * Turn the text input `#node-input-<field>` into a picker fed by the Parse
   * server. The input keeps the value (an id, or several, comma-separated), so
   * a value that is not in the list — typed in, or from another tenant — is
   * never lost; it is shown as "(unbekannt)" instead.
   *
   * options:
   * - multiple: allow several values (stored comma-separated)
   * - tenantScoped: list only the selected tenant's rows (default true)
   * - emptyLabel: label of the "nothing selected" entry
   */
  function picker(field, kind, options) {
    options = options || {};
    var tenantScoped = options.tenantScoped !== false;
    var input = $("#node-input-" + field);
    var select = $("<select/>")
      .css({ width: "calc(70% - 40px)" })
      .attr("multiple", options.multiple ? "multiple" : null);
    if (options.multiple) select.css({ height: "8em" });
    var reload = $(
      '<button type="button" class="red-ui-button" title="Liste laden"><i class="fa fa-refresh"></i></button>',
    ).css({ marginLeft: "4px" });
    var hint = $('<div class="form-tips"/>').hide();
    input.hide().after(select, reload, hint);

    function current() {
      var raw = String(input.val() || "");
      return raw
        .split(",")
        .map(function (v) {
          return v.trim();
        })
        .filter(Boolean);
    }

    function render(items) {
      var values = current();
      select.empty();
      if (!options.multiple) {
        select.append(
          $("<option/>")
            .val("")
            .text(options.emptyLabel || "— keine Auswahl —"),
        );
      }
      var known = {};
      (items || []).forEach(function (item) {
        known[item.value] = true;
        select.append($("<option/>").val(item.value).text(item.label));
      });
      values.forEach(function (value) {
        if (!known[value]) {
          select.append(
            $("<option/>")
              .val(value)
              .text(value + " (unbekannt)"),
          );
        }
      });
      select.val(options.multiple ? values : values[0] || "");
    }

    function load() {
      var server = $("#node-input-server").val();
      var tenant = tenantScoped ? $("#node-input-tenant").val() : "";
      hint.hide();
      if (!server || server === "_ADD_") {
        render([]);
        return;
      }
      lookup(kind, server, tenant)
        .done(function (result) {
          if (result && result.ok) render(result.items);
          else {
            render([]);
            hint.text((result && result.error) || "Liste nicht ladbar").show();
          }
        })
        .fail(function () {
          render([]);
          hint.text("Liste nicht ladbar").show();
        });
    }

    select.on("change", function () {
      var value = select.val();
      input.val(Array.isArray(value) ? value.join(",") : value || "");
      input.trigger("change");
    });
    reload.on("click", load);
    $("#node-input-server").on("change", load);
    if (tenantScoped && field !== "tenant") {
      $("#node-input-tenant").on("change", load);
    }
    render([]);
    load();
  }

  window.OpenServiceEditor = { picker: picker };
})();
