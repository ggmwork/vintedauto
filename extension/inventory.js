/* global chrome */

(() => {
  const get = (name) => document.getElementById(`inventory-${name}`);
  const columns = [
    { key: "name", label: "Produto" },
    { key: "state", label: "Estado" },
    { key: "category", label: "Categoria" },
    { key: "quantity", label: "Qtd Stock" },
    { key: "price", label: "Preço Listado" },
  ];
  let items = [];
  let fields = {};
  let selectedId = null;
  let busy = false;

  function status(message, error = false) {
    get("status").textContent = message;
    get("status").classList.toggle("inventory-error", error);
  }

  const numberFormat = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 2 });
  const priceFormat = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
  function display(item, key) {
    const value = item[key];
    if (key === "name") return value || "Untitled item";
    if (value === null || value === undefined || value === "") return "—";
    if (key === "quantity") return numberFormat.format(value);
    if (key === "price") return priceFormat.format(value);
    return value;
  }

  function visibleColumns() {
    return columns.filter(({ key }) => key === "name" || fields[key]);
  }

  function renderDetail(item) {
    const detail = get("detail");
    detail.replaceChildren();
    if (!item) {
      const text = document.createElement("p");
      text.className = "muted";
      text.textContent = "Select an item to view its details.";
      detail.append(text);
      return;
    }
    const title = document.createElement("h2");
    title.textContent = display(item, "name");
    const list = document.createElement("dl");
    for (const { key, label } of visibleColumns().filter(({ key }) => key !== "name")) {
      const term = document.createElement("dt");
      const value = document.createElement("dd");
      term.textContent = label;
      value.textContent = display(item, key);
      list.append(term, value);
    }
    const link = document.createElement("a");
    link.href = `https://www.notion.so/${item.pageId.replaceAll("-", "")}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open in Notion";
    detail.append(title, list, link);
  }

  function render() {
    const query = get("search").value.trim().toLocaleLowerCase();
    const state = get("state").value;
    const filtered = items.filter((item) =>
      `${item.name} ${item.category ?? ""}`.toLocaleLowerCase().includes(query) &&
      (!state || item.state === state || (state === "__unset" && !item.state))
    );
    const visible = visibleColumns();
    const head = document.createElement("tr");
    for (const column of visible) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = column.label;
      if (["quantity", "price"].includes(column.key)) cell.className = "inventory-number";
      head.append(cell);
    }
    get("head").replaceChildren(head);
    get("count").textContent = `${filtered.length} of ${items.length} items`;
    if (!filtered.some((item) => item.pageId === selectedId)) selectedId = null;
    const rows = filtered.map((item) => {
      const row = document.createElement("tr");
      row.classList.toggle("is-selected", item.pageId === selectedId);
      for (const { key } of visible) {
        const cell = document.createElement("td");
        if (key === "name") {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "inventory-item-button";
          button.textContent = display(item, key);
          button.setAttribute("aria-pressed", String(item.pageId === selectedId));
          button.addEventListener("click", () => {
            selectedId = item.pageId;
            render();
            get("rows").querySelector('[aria-pressed="true"]')?.focus();
          });
          cell.append(button);
        } else {
          cell.textContent = display(item, key);
          if (["quantity", "price"].includes(key)) cell.className = "inventory-number";
        }
        row.append(cell);
      }
      return row;
    });
    get("rows").replaceChildren(...rows);
    get("table").hidden = filtered.length === 0;
    get("empty").hidden = filtered.length > 0;
    get("empty").textContent = items.length
      ? "No items match your search and state filter."
      : "No active pages were found in Notion Stock.";
    renderDetail(filtered.find((item) => item.pageId === selectedId));
  }

  function validate(data) {
    const valid = data && Array.isArray(data.items) && data.fields &&
      ["state", "category", "quantity", "price"].every((field) => typeof data.fields[field] === "boolean") &&
      data.items.every((item) => item && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(item.pageId) &&
        typeof item.name === "string" &&
        ["state", "category"].every((key) => item[key] === null || typeof item[key] === "string") &&
        ["quantity", "price"].every((key) => item[key] === null || (typeof item[key] === "number" && Number.isFinite(item[key]))));
    if (!valid) throw new Error("Notion returned an invalid inventory. Reload to try again.");
  }

  async function load() {
    if (busy) return;
    busy = true;
    get("reload").disabled = true;
    for (const button of get("connection").querySelectorAll("button")) button.disabled = true;
    get("workspace").hidden = true;
    status("Loading all Notion items…");
    try {
      const data = await globalThis.SalesStudioNotion.inventory();
      validate(data);
      items = data.items;
      fields = data.fields;
      const previous = get("state").value;
      const states = [...new Set(items.map((item) => item.state).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      get("state").replaceChildren(
        new Option("All states", ""),
        ...states.map((state) => new Option(state, state)),
        ...(items.some((item) => !item.state) ? [new Option("No state", "__unset")] : [])
      );
      if ([...get("state").options].some((option) => option.value === previous)) get("state").value = previous;
      get("state-label").hidden = !fields.state;
      items.sort((left, right) => display(left, "name").localeCompare(display(right, "name")));
      render();
      get("workspace").hidden = false;
      get("access").open = false;
      status("Loaded from Notion.");
      globalThis.SalesStudioInventory = data;
      window.dispatchEvent(new CustomEvent("studio:inventory", { detail: data }));
    } catch (error) {
      get("access").open = true;
      status(error instanceof Error ? error.message : "Could not load inventory. Reload to try again.", true);
    } finally {
      busy = false;
      get("reload").disabled = false;
      for (const button of get("connection").querySelectorAll("button")) button.disabled = false;
    }
  }

  get("connection").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    try {
      const sourceId = get("source").value.trim().toLowerCase();
      if (!globalThis.SalesStudioNotion.uuid(sourceId)) throw new Error("Enter the Stock data source ID.");
      const token = get("token").value.trim();
      await globalThis.SalesStudioNotion.saveConnection(sourceId, token);
      get("token").value = "";
      await load();
    } catch (error) {
      status(error instanceof Error ? error.message : "Could not connect to Notion.", true);
    }
  });
  get("forget-token").addEventListener("click", async () => {
    if (busy) return;
    try {
      await globalThis.SalesStudioNotion.forgetToken();
      get("token").value = "";
      globalThis.SalesStudioInventory = null;
      window.dispatchEvent(new Event("studio:inventory"));
      await load();
    } catch { status("Could not forget the saved token. Try again.", true); }
  });
  get("search").addEventListener("input", render);
  get("state").addEventListener("change", render);
  get("reload").addEventListener("click", load);
  window.addEventListener("studio:reload-inventory", load);
  chrome.storage.local.get("studioConfig").then(({ studioConfig }) => {
    if (studioConfig?.sourceId) get("source").value = studioConfig.sourceId;
  });
  load();
})();
