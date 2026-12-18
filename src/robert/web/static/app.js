(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const fmtInt = new Intl.NumberFormat();
  const fmtMs = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });

  const state = {
    scenario: null,
    scenarioName: "course_example",
    simulation: null,
    selectedRoute: null,
    algorithm: "astar",
    taskId: null,
    taskEditorMode: "edit",
    taskEditorOriginalId: null,
    solver: "bt_mrv_fc",
    timeoutSeconds: null,
    animating: false,
    animHandle: null,
    tourQueue: [],
    tourRunId: 0,
    activeDemoStep: null,
    statusNote: "",
    controllers: {
      load: null,
      recompute: null,
      compareSearch: null,
      compareCsp: null,
    },
  };

  const els = {
    scenarioSelect: document.getElementById("scenario-select"),
    recomputeBtn: document.getElementById("recompute-btn"),
    algoSelect: document.getElementById("algo-select"),
    taskSelect: document.getElementById("task-select"),
    taskEditor: document.getElementById("task-editor"),
    taskEditorSelect: document.getElementById("task-editor-select"),
    newTaskBtn: document.getElementById("new-task-btn"),
    taskIdInput: document.getElementById("task-id-input"),
    taskPickupSelect: document.getElementById("task-pickup-select"),
    taskExactSlot: document.getElementById("task-exact-slot"),
    taskDeadlineSlot: document.getElementById("task-deadline-slot"),
    taskEligibleRobots: document.getElementById("task-eligible-robots"),
    taskPrecedenceOptions: document.getElementById("task-precedence-options"),
    taskEditorStatus: document.getElementById("task-editor-status"),
    saveTaskBtn: document.getElementById("save-task-btn"),
    deleteTaskBtn: document.getElementById("delete-task-btn"),
    animateBtn: document.getElementById("animate-btn"),
    compareSearchBtn: document.getElementById("compare-search-btn"),
    gridSvg: document.getElementById("grid-svg"),
    routeSummary: document.getElementById("route-summary"),
    searchComparePanel: document.getElementById("search-compare-panel"),
    searchCompareBody: document.getElementById("search-compare-body"),
    closeSearchCompare: document.getElementById("close-search-compare"),
    solverSelect: document.getElementById("solver-select"),
    timeoutInput: document.getElementById("timeout-input"),
    compareCspBtn: document.getElementById("compare-csp-btn"),
    scheduleBanner: document.getElementById("schedule-banner"),
    timetableContainer: document.getElementById("timetable-container"),
    cspComparePanel: document.getElementById("csp-compare-panel"),
    cspCompareBody: document.getElementById("csp-compare-body"),
    closeCspCompare: document.getElementById("close-csp-compare"),
    validationList: document.getElementById("validation-list"),
    scenarioStatus: document.getElementById("scenario-status"),
    demoStep1: document.getElementById("demo-step-1"),
    demoStep2: document.getElementById("demo-step-2"),
    demoStep3: document.getElementById("demo-step-3"),
    demoStep4: document.getElementById("demo-step-4"),
  };

  function syncUrl() {
    const params = new URLSearchParams(window.location.search);
    if (state.scenarioName) params.set("scenario", state.scenarioName);
    params.set("algo", state.algorithm);
    if (state.taskId) params.set("task", state.taskId);
    params.set("solver", state.solver);
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", nextUrl);
  }

  function startController(key) {
    if (state.controllers[key]) {
      state.controllers[key].abort();
    }
    const controller = new AbortController();
    state.controllers[key] = controller;
    return controller;
  }

  function abortAllRequests() {
    for (const key of Object.keys(state.controllers)) {
      if (state.controllers[key]) {
        state.controllers[key].abort();
        state.controllers[key] = null;
      }
    }
  }

  function isAbortError(err) {
    return Boolean(err && err.name === "AbortError");
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function parseTimeoutSeconds() {
    const raw = els.timeoutInput.value.trim();
    if (raw === "") return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      els.timeoutInput.value = "";
      return null;
    }
    if (parsed < 0) {
      els.timeoutInput.value = "0";
      return 0;
    }
    return parsed;
  }

  function hideComparePanels() {
    for (const key of ["compareSearch", "compareCsp"]) {
      if (state.controllers[key]) {
        state.controllers[key].abort();
        state.controllers[key] = null;
      }
    }
    els.searchComparePanel.hidden = true;
    els.cspComparePanel.hidden = true;
  }

  async function apiJson(url, options) {
    const resp = await fetch(url, options);
    let data = null;
    try {
      data = await resp.json();
    } catch {
      data = null;
    }
    if (!resp.ok) {
      throw new Error((data && data.detail) || `Request failed (${resp.status})`);
    }
    if (data === null) {
      throw new Error("Expected JSON response from server.");
    }
    return data;
  }

  function stopFrameAnimation() {
    if (state.animHandle !== null) {
      cancelAnimationFrame(state.animHandle);
      state.animHandle = null;
    }
    state.animating = false;
    els.animateBtn.textContent = "Play trip";
    const marker = document.getElementById("robot-marker");
    if (marker) {
      marker.remove();
    }
  }

  function stopAnimation() {
    stopFrameAnimation();
    state.tourRunId += 1;
    state.tourQueue = [];
  }

  function populateTaskSelect(preferredTask) {
    els.taskSelect.innerHTML = "";
    for (const task of state.scenario.tasks) {
      const opt = document.createElement("option");
      opt.value = task.task_id;
      opt.textContent = `Task ${task.task_id} (${task.pickup_id})`;
      els.taskSelect.appendChild(opt);
    }
    const candidate = preferredTask || state.taskId;
    if (candidate && state.scenario.tasks.some((t) => t.task_id === candidate)) {
      state.taskId = candidate;
    } else {
      state.taskId = state.scenario.tasks[0].task_id;
    }
    els.taskSelect.value = state.taskId;
  }

  function setTaskEditorStatus(message, isError = false) {
    els.taskEditorStatus.textContent = message;
    els.taskEditorStatus.classList.toggle("error", isError);
  }

  function createCheckbox(container, name, value, label, checked) {
    const wrapper = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.name = name;
    checkbox.value = value;
    checkbox.checked = checked;
    const text = document.createElement("span");
    text.textContent = label;
    wrapper.append(checkbox, text);
    container.appendChild(wrapper);
  }

  function populateTaskEditor(taskId) {
    if (!state.scenario) return;

    els.taskEditorSelect.innerHTML = "";
    for (const task of state.scenario.tasks) {
      const opt = document.createElement("option");
      opt.value = task.task_id;
      opt.textContent = `${task.task_id} (${task.pickup_id})`;
      els.taskEditorSelect.appendChild(opt);
    }

    els.taskPickupSelect.innerHTML = "";
    for (const pickupId of Object.keys(state.scenario.grid.pickups).sort()) {
      const opt = document.createElement("option");
      opt.value = pickupId;
      opt.textContent = pickupId;
      els.taskPickupSelect.appendChild(opt);
    }

    for (const select of [els.taskExactSlot, els.taskDeadlineSlot]) {
      const keepFirst = select === els.taskExactSlot ? "Any" : "None";
      select.innerHTML = "";
      const first = document.createElement("option");
      first.value = "";
      first.textContent = keepFirst;
      select.appendChild(first);
      for (const slot of state.scenario.slots) {
        const opt = document.createElement("option");
        opt.value = String(slot.slot_id);
        opt.textContent = `Slot ${slot.slot_id} (${slot.duration} min)`;
        select.appendChild(opt);
      }
    }

    els.taskEligibleRobots.innerHTML = "";
    els.taskPrecedenceOptions.innerHTML = "";

    const task = state.scenario.tasks.find((item) => item.task_id === taskId);
    if (!task) {
      state.taskEditorMode = "add";
      state.taskEditorOriginalId = null;
      els.taskEditorSelect.value = "";
      els.taskIdInput.value = "";
      els.taskPickupSelect.value = Object.keys(state.scenario.grid.pickups).sort()[0] || "";
      els.taskExactSlot.value = "";
      els.taskDeadlineSlot.value = "";
      els.deleteTaskBtn.disabled = true;
      setTaskEditorStatus("New task: complete the fields and save.");
    } else {
      state.taskEditorMode = "edit";
      state.taskEditorOriginalId = task.task_id;
      els.taskEditorSelect.value = task.task_id;
      els.taskIdInput.value = task.task_id;
      els.taskPickupSelect.value = task.pickup_id;
      els.taskExactSlot.value = task.exact_slot == null ? "" : String(task.exact_slot);
      els.taskDeadlineSlot.value =
        task.deadline_slot == null ? "" : String(task.deadline_slot);
      els.deleteTaskBtn.disabled = false;
      setTaskEditorStatus("Editing existing task.");
    }

    for (const robot of state.scenario.robots) {
      const checked =
        task?.eligible_robots == null
          ? false
          : task.eligible_robots.includes(robot.robot_id);
      createCheckbox(
        els.taskEligibleRobots,
        "eligible-robot",
        robot.robot_id,
        robot.robot_id,
        checked
      );
    }
    if (task?.eligible_robots == null) {
      setTaskEditorStatus(
        state.taskEditorMode === "edit"
          ? "Editing existing task. No eligibility restriction."
          : "New task: complete the fields and save."
      );
    }

    for (const other of state.scenario.tasks) {
      if (task && other.task_id === task.task_id) continue;
      createCheckbox(
        els.taskPrecedenceOptions,
        "precedence-task",
        other.task_id,
        `Task ${other.task_id}`,
        task ? task.after_tasks.includes(other.task_id) : false
      );
    }
  }

  function taskEditorHasPrecedenceCycle(tasks) {
    const deps = new Map(tasks.map((task) => [task.task_id, task.after_tasks]));
    const visiting = new Set();
    const visited = new Set();

    function visit(taskId) {
      if (visiting.has(taskId)) return true;
      if (visited.has(taskId)) return false;
      visiting.add(taskId);
      for (const depId of deps.get(taskId) || []) {
        if (visit(depId)) return true;
      }
      visiting.delete(taskId);
      visited.add(taskId);
      return false;
    }

    return tasks.some((task) => visit(task.task_id));
  }

  async function saveTaskEditor() {
    if (!state.scenario) return;
    const taskId = els.taskIdInput.value.trim();
    const pickupId = els.taskPickupSelect.value;
    if (!taskId) {
      setTaskEditorStatus("Task ID is required.", true);
      return;
    }
    if (!/^[-A-Za-z0-9_]+$/.test(taskId)) {
      setTaskEditorStatus(
        "Task ID may contain only letters, numbers, hyphen, or underscore.",
        true
      );
      return;
    }
    if (!pickupId) {
      setTaskEditorStatus("A pickup location is required.", true);
      return;
    }

    const duplicate = state.scenario.tasks.find(
      (task) =>
        task.task_id === taskId &&
        task.task_id !== state.taskEditorOriginalId
    );
    if (duplicate) {
      setTaskEditorStatus(`Task ID '${taskId}' already exists.`, true);
      return;
    }

    const exactSlot = els.taskExactSlot.value
      ? Number(els.taskExactSlot.value)
      : null;
    const deadlineSlot = els.taskDeadlineSlot.value
      ? Number(els.taskDeadlineSlot.value)
      : null;
    if (
      exactSlot != null &&
      deadlineSlot != null &&
      exactSlot > deadlineSlot
    ) {
      setTaskEditorStatus(
        "Exact slot cannot be later than the deadline slot.",
        true
      );
      return;
    }

    const eligibleRobots = [...els.taskEligibleRobots.querySelectorAll("input:checked")]
      .map((input) => input.value);
    const precedence = [
      ...els.taskPrecedenceOptions.querySelectorAll("input:checked"),
    ].map((input) => input.value);

    const previousId = state.taskEditorOriginalId;
    const tasks = state.scenario.tasks
      .filter((task) => task.task_id !== previousId)
      .map((task) => ({
        ...task,
        after_tasks: task.after_tasks.map((depId) =>
          previousId && depId === previousId ? taskId : depId
        ),
      }));

    tasks.push({
      task_id: taskId,
      pickup_id: pickupId,
      exact_slot: exactSlot,
      deadline_slot: deadlineSlot,
      after_tasks: precedence,
      eligible_robots: eligibleRobots.length > 0 ? eligibleRobots : null,
    });

    if (taskEditorHasPrecedenceCycle(tasks)) {
      setTaskEditorStatus("Precedence constraints cannot contain a cycle.", true);
      return;
    }

    state.scenario.tasks = tasks;
    state.taskEditorMode = "edit";
    state.taskEditorOriginalId = taskId;
    state.taskId = taskId;
    setActiveDemoStep(null);
    state.statusNote = "Task configuration updated";
    populateTaskSelect(taskId);
    populateTaskEditor(taskId);
    await recompute();
  }

  async function deleteTaskEditorTask() {
    if (!state.scenario || state.taskEditorMode !== "edit") return;
    const taskId = state.taskEditorOriginalId;
    if (!taskId) return;
    if (state.scenario.tasks.length <= 1) {
      setTaskEditorStatus(
        "At least one task is required; the last task cannot be deleted.",
        true
      );
      return;
    }
    state.scenario.tasks = state.scenario.tasks
      .filter((task) => task.task_id !== taskId)
      .map((task) => ({
        ...task,
        after_tasks: task.after_tasks.filter((depId) => depId !== taskId),
      }));
    if (state.scenario.tasks.length === 0) {
      setTaskEditorStatus(
        "At least one task is required. Add a new task before recomputing.",
        true
      );
      return;
    }
    state.taskId = state.scenario.tasks[0].task_id;
    setActiveDemoStep(null);
    state.statusNote = "Task deleted";
    populateTaskSelect(state.taskId);
    populateTaskEditor(state.taskId);
    await recompute();
  }

  function setActiveDemoStep(stepNum) {
    state.activeDemoStep = stepNum;
    const buttons = [els.demoStep1, els.demoStep2, els.demoStep3, els.demoStep4];
    buttons.forEach((btn, idx) => {
      if (btn) {
        btn.setAttribute("aria-pressed", String(stepNum === idx + 1));
      }
    });
  }

  function renderScenarioStatus() {
    if (!els.scenarioStatus || !state.scenario) return;
    const sched = state.simulation?.schedule;
    let dotClass = "status-dot-feasible";
    let statusLabel = "Ready";
    if (sched?.status === "feasible") {
      dotClass = "status-dot-feasible";
      statusLabel = "Feasible";
    } else if (sched?.status === "infeasible") {
      dotClass = "status-dot-infeasible";
      statusLabel = "Proved infeasible";
    } else if (sched?.status === "timeout") {
      dotClass = "status-dot-timeout";
      statusLabel = "Timeout";
    }
    const slot1 = state.scenario.slots.find((s) => s.slot_id === 1);
    const slotInfo = slot1 ? `Slot 1: ${fmtInt.format(slot1.duration)}\u00a0min` : "";
    const parts = [
      `<span class="status-dot ${dotClass}" aria-hidden="true"></span>`,
      `<strong translate="no">${escapeHtml(state.scenario.name)}</strong>`,
      `<span>${escapeHtml(statusLabel)}</span>`,
    ];
    if (slotInfo) {
      parts.push(`<span>· ${escapeHtml(slotInfo)}</span>`);
    }
    if (state.statusNote) {
      parts.push(`<span>· ${escapeHtml(state.statusNote)}</span>`);
    } else if (state.scenario.description) {
      parts.push(`<span>· ${escapeHtml(state.scenario.description)}</span>`);
    }
    els.scenarioStatus.innerHTML = parts.join(" ");
  }

  async function loadScenarioByName(name, preferredTask, { note = "" } = {}) {
    stopAnimation();
    hideComparePanels();
    const controller = startController("load");
    if (els.scenarioStatus) {
      els.scenarioStatus.textContent = `Loading ${name}…`;
    }
    try {
      state.scenarioName = name;
      const scenario = await apiJson(`/api/scenarios/${encodeURIComponent(name)}`, {
        signal: controller.signal,
      });
      if (state.controllers.load !== controller) return;
      state.scenario = scenario;
      state.statusNote = note;
      populateTaskSelect(preferredTask);
      populateTaskEditor(state.taskId);
      await recompute();
    } catch (err) {
      if (!isAbortError(err)) {
        console.error("Failed to load scenario:", err);
      }
    } finally {
      if (state.controllers.load === controller) {
        state.controllers.load = null;
      }
    }
  }

  async function recompute({ preserveTour = false } = {}) {
    if (!state.scenario) return false;
    if (preserveTour) {
      stopFrameAnimation();
    } else {
      stopAnimation();
      hideComparePanels();
    }
    syncUrl();

    const controller = startController("recompute");
    els.recomputeBtn.textContent = "Computing…";
    els.recomputeBtn.disabled = true;

    try {
      state.timeoutSeconds = parseTimeoutSeconds();

      const [simData, planData] = await Promise.all([
        apiJson("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            scenario: state.scenario,
            path_algorithm: "astar",
            csp_solver: state.solver,
            timeout_seconds: state.timeoutSeconds,
          }),
        }),
        apiJson("/api/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            scenario: state.scenario,
            task_id: state.taskId,
            algorithm: state.algorithm,
          }),
        }),
      ]);

      if (state.controllers.recompute !== controller) return false;
      state.simulation = simData;
      state.selectedRoute = planData;
      renderAll();
      return true;
    } catch (err) {
      if (!isAbortError(err)) {
        console.error("Simulation recompute failed:", err);
      }
      return false;
    } finally {
      if (state.controllers.recompute === controller) {
        state.controllers.recompute = null;
        els.recomputeBtn.textContent = "Recompute";
        els.recomputeBtn.disabled = false;
      }
    }
  }

  function renderAll() {
    renderScenarioStatus();
    renderGrid();
    renderRouteSummary();
    renderScheduleBanner();
    renderTimetable();
    renderValidations();
  }

  function cellStyle(type) {
    switch (type) {
      case "depot":
        return { fill: "#111827", stroke: "#111827", text: "#ffffff" };
      case "pickup":
        return { fill: "#ffffff", stroke: "#0d7a5f", text: "#0d7a5f" };
      case "slow":
        return { fill: "#fef3d6", stroke: "#e5c07b", text: "#92400e" };
      case "obstacle":
        return { fill: "#252f3d", stroke: "#252f3d", text: "#ffffff" };
      default:
        return { fill: "#ffffff", stroke: "#d5dce5", text: "#4b5563" };
    }
  }

  function renderGrid() {
    const grid = state.scenario.grid;
    const cellSize = 68;
    const gap = 4;
    const pad = 12;
    const width = grid.cols * (cellSize + gap) - gap + pad * 2;
    const height = grid.rows * (cellSize + gap) - gap + pad * 2;

    els.gridSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    els.gridSvg.innerHTML = "";

    const pickupByCoord = new Map();
    for (const [pid, coord] of Object.entries(grid.pickups)) {
      pickupByCoord.set(`${coord[0]},${coord[1]}`, pid);
    }

    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const type = grid.cells[r][c];
        const x = pad + c * (cellSize + gap);
        const y = pad + r * (cellSize + gap);
        const isFixed = type === "depot" || type === "pickup";
        const style = cellStyle(type);

        const g = document.createElementNS(SVG_NS, "g");
        g.setAttribute("class", isFixed ? "grid-cell-fixed" : "grid-cell");

        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", String(x));
        rect.setAttribute("y", String(y));
        rect.setAttribute("width", String(cellSize));
        rect.setAttribute("height", String(cellSize));
        rect.setAttribute("rx", "6");
        rect.setAttribute("fill", style.fill);
        rect.setAttribute("stroke", style.stroke);
        rect.setAttribute("stroke-width", type === "pickup" ? "2" : "1");
        g.appendChild(rect);

        if (type !== "obstacle") {
          const text = document.createElementNS(SVG_NS, "text");
          text.setAttribute("x", String(x + cellSize / 2));
          text.setAttribute("y", String(y + cellSize / 2 + 5));
          text.setAttribute("text-anchor", "middle");
          text.setAttribute("font-size", isFixed ? "17" : "13");
          text.setAttribute("font-weight", isFixed ? "700" : "500");
          text.setAttribute("fill", style.text);

          if (type === "depot") {
            text.textContent = "S";
          } else if (type === "pickup") {
            text.textContent = pickupByCoord.get(`${r},${c}`) || "P";
          } else {
            text.textContent = String(type === "slow" ? grid.slow_cost : grid.normal_cost);
          }
          g.appendChild(text);
        }

        if (!isFixed) {
          g.dataset.row = String(r);
          g.dataset.col = String(c);
          g.setAttribute("tabindex", "0");
          g.setAttribute("role", "button");
          g.setAttribute(
            "aria-label",
            `Row ${r + 1}, Column ${c + 1}, ${type} cell. Press Enter or click to change terrain.`
          );
        }

        els.gridSvg.appendChild(g);
      }
    }

    if (state.selectedRoute && state.selectedRoute.reachable) {
      drawPolyline(state.selectedRoute.outward.path, cellSize, gap, pad, -3, "#1d5fd6", false);
      drawPolyline(state.selectedRoute.return_leg.path, cellSize, gap, pad, 3, "#0d7a5f", true);
    }
  }

  function cellCenter(r, c, cellSize, gap, pad) {
    return [
      pad + c * (cellSize + gap) + cellSize / 2,
      pad + r * (cellSize + gap) + cellSize / 2,
    ];
  }

  function drawPolyline(path, cellSize, gap, pad, offset, stroke, dashed) {
    if (!path || path.length < 2) return;
    const points = path
      .map(([r, c]) => {
        const [cx, cy] = cellCenter(r, c, cellSize, gap, pad);
        return `${cx + offset},${cy + offset}`;
      })
      .join(" ");

    const poly = document.createElementNS(SVG_NS, "polyline");
    poly.setAttribute("points", points);
    poly.setAttribute("fill", "none");
    poly.setAttribute("stroke", stroke);
    poly.setAttribute("stroke-width", "3.5");
    poly.setAttribute("stroke-linecap", "round");
    poly.setAttribute("stroke-linejoin", "round");
    if (dashed) {
      poly.setAttribute("stroke-dasharray", "6 5");
    }
    els.gridSvg.appendChild(poly);
  }

  function metricHtml(label, value) {
    return `<div class="metric-item"><dt>${label}</dt><dd>${value}</dd></div>`;
  }

  function renderRouteSummary() {
    const rt = state.selectedRoute;
    if (!rt) return;
    els.animateBtn.disabled = !rt.reachable;
    if (!rt.reachable) {
      els.routeSummary.innerHTML =
        metricHtml("Status", "No path") +
        metricHtml("Expanded", fmtInt.format(rt.outward.expanded_nodes)) +
        metricHtml("Time", `${fmtMs.format(rt.outward.runtime_ms)}\u00a0ms`);
      return;
    }

    els.routeSummary.innerHTML =
      metricHtml("Moves", fmtInt.format(rt.outward.moves)) +
      metricHtml("One-way", `${fmtInt.format(rt.outward.total_cost)}\u00a0min`) +
      metricHtml("Round trip", `${fmtInt.format(rt.round_trip_cost)}\u00a0min`) +
      metricHtml("Expanded", fmtInt.format(rt.outward.expanded_nodes)) +
      metricHtml("Time", `${fmtMs.format(rt.outward.runtime_ms)}\u00a0ms`);
  }

  function renderScheduleBanner() {
    const sched = state.simulation?.schedule;
    if (!sched) return;

    let dotClass = "status-dot-feasible";
    let headline = "";
    if (sched.status === "feasible") {
      dotClass = "status-dot-feasible";
      headline = `Feasible (${sched.assignments.length}/${state.scenario.tasks.length} tasks assigned)`;
    } else if (sched.status === "infeasible") {
      dotClass = "status-dot-infeasible";
      headline = `Proved infeasible — ${sched.reason || "No valid schedule exists."}`;
    } else {
      dotClass = "status-dot-timeout";
      headline = `Timeout — ${sched.reason || "Increase timeout to complete search."}`;
    }

    const meta =
      `${fmtInt.format(sched.recursive_calls)} calls, ` +
      `${fmtInt.format(sched.backtracks)} backtracks, ` +
      `${fmtMs.format(sched.runtime_ms)}\u00a0ms`;

    els.scheduleBanner.innerHTML =
      `<span class="status-primary">` +
      `<span class="status-dot ${dotClass}" aria-hidden="true"></span>` +
      `<span>${escapeHtml(headline)}</span>` +
      `</span>` +
      `<span class="status-meta">${escapeHtml(meta)}</span>`;
  }

  function renderTimetable() {
    const slots = state.scenario.slots;
    const robots = state.scenario.robots;
    const assignments = state.simulation?.schedule?.assignments || [];

    const byCell = new Map();
    for (const a of assignments) {
      byCell.set(`${a.robot_id}::${a.slot_id}`, a);
    }

    const table = document.createElement("table");
    table.className = "timetable";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.textContent = "Robot";
    headRow.appendChild(corner);

    for (const slot of slots) {
      const th = document.createElement("th");
      const title = document.createElement("div");
      title.textContent = `Slot ${slot.slot_id}`;
      th.appendChild(title);

      const durWrap = document.createElement("label");
      durWrap.className = "slot-duration-edit";
      const input = document.createElement("input");
      input.type = "number";
      input.className = "slot-duration-input";
      input.inputMode = "numeric";
      input.name = `slot-${slot.slot_id}-duration`;
      input.autocomplete = "off";
      input.min = "1";
      input.value = String(slot.duration);
      input.dataset.slotId = String(slot.slot_id);
      input.setAttribute("aria-label", `Slot ${slot.slot_id} duration in minutes`);
      durWrap.appendChild(input);
      durWrap.appendChild(document.createTextNode("min"));
      th.appendChild(durWrap);
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const robot of robots) {
      const tr = document.createElement("tr");
      const rHead = document.createElement("th");
      rHead.setAttribute("translate", "no");
      rHead.textContent = robot.robot_id;
      tr.appendChild(rHead);

      for (const slot of slots) {
        const td = document.createElement("td");
        const assigned = byCell.get(`${robot.robot_id}::${slot.slot_id}`);
        const isAvailable = robot.available_slots.includes(slot.slot_id);

        if (assigned) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `task-card${assigned.task_id === state.taskId ? " active" : ""}`;
          btn.dataset.taskId = assigned.task_id;
          btn.innerHTML =
            `<strong translate="no">Task ${escapeHtml(assigned.task_id)}</strong>` +
            `<span>${fmtInt.format(assigned.round_trip_cost)}\u00a0min</span>`;
          td.appendChild(btn);
        } else {
          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = `slot-toggle${isAvailable ? "" : " unavailable"}`;
          toggle.dataset.robotId = robot.robot_id;
          toggle.dataset.slotId = String(slot.slot_id);
          toggle.textContent = isAvailable ? "Idle" : "Unavailable";
          toggle.setAttribute(
            "aria-label",
            `${robot.robot_id} in Slot ${slot.slot_id}: ${isAvailable ? "idle" : "unavailable"}. Click to toggle.`
          );
          td.appendChild(toggle);
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    els.timetableContainer.innerHTML = "";
    els.timetableContainer.appendChild(table);
  }

  function renderValidations() {
    const checks = state.simulation?.validations || [];
    els.validationList.innerHTML = "";
    for (const chk of checks) {
      const li = document.createElement("li");
      li.className = "validation-item";
      li.innerHTML =
        `<span class="validation-status ${chk.passed ? "validation-ok" : "validation-fail"}">` +
        `${chk.passed ? "OK" : "FAIL"}</span>` +
        `<div class="validation-copy">` +
        `<span class="validation-label">${escapeHtml(chk.label)}</span>` +
        `<span class="validation-detail">${escapeHtml(chk.detail)}</span>` +
        `</div>`;
      els.validationList.appendChild(li);
    }
  }

  function animateCurrentRoute(onComplete) {
    if (!state.selectedRoute || !state.selectedRoute.reachable) {
      if (onComplete) onComplete();
      return;
    }
    if (state.animHandle !== null) {
      cancelAnimationFrame(state.animHandle);
      state.animHandle = null;
    }
    const existing = document.getElementById("robot-marker");
    if (existing) existing.remove();

    const fullPath = [
      ...state.selectedRoute.outward.path,
      ...state.selectedRoute.return_leg.path.slice(1),
    ];
    if (fullPath.length === 0) {
      if (onComplete) onComplete();
      return;
    }

    const cellSize = 68;
    const gap = 4;
    const pad = 12;

    const [startX, startY] = cellCenter(fullPath[0][0], fullPath[0][1], cellSize, gap, pad);
    const marker = document.createElementNS(SVG_NS, "circle");
    marker.setAttribute("id", "robot-marker");
    marker.setAttribute("cx", String(startX));
    marker.setAttribute("cy", String(startY));
    marker.setAttribute("r", "10");
    marker.setAttribute("fill", "#111827");
    marker.setAttribute("stroke", "#ffffff");
    marker.setAttribute("stroke-width", "3");
    marker.setAttribute("pointer-events", "none");
    els.gridSvg.appendChild(marker);

    state.animating = true;
    els.animateBtn.textContent = "Pause";

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stepMs = reducedMotion ? 50 : 200;
    let startTime = null;

    function frame(now) {
      if (!state.animating) return;
      if (startTime === null) {
        startTime = now;
      }
      const elapsed = Math.max(0, now - startTime);
      const progress = elapsed / stepMs;
      const idx = Math.max(0, Math.min(Math.floor(progress), fullPath.length - 1));
      const frac = Math.max(0, Math.min(progress - idx, 1));

      const [r1, c1] = fullPath[idx];
      const [r2, c2] = fullPath[Math.min(idx + 1, fullPath.length - 1)];
      const [x1, y1] = cellCenter(r1, c1, cellSize, gap, pad);
      const [x2, y2] = cellCenter(r2, c2, cellSize, gap, pad);

      marker.setAttribute("cx", String(x1 + (x2 - x1) * frac));
      marker.setAttribute("cy", String(y1 + (y2 - y1) * frac));

      if (idx < fullPath.length - 1) {
        state.animHandle = requestAnimationFrame(frame);
      } else {
        state.animating = false;
        state.animHandle = null;
        els.animateBtn.textContent = "Play trip";
        if (onComplete) onComplete();
      }
    }

    state.animHandle = requestAnimationFrame(frame);
  }

  async function runAssignedTour() {
    stopAnimation();
    const assignments = state.simulation?.schedule?.assignments || [];
    if (assignments.length === 0) {
      animateCurrentRoute();
      return;
    }
    const runId = state.tourRunId;
    const ordered = [...assignments].sort(
      (a, b) => a.slot_id - b.slot_id || a.robot_id.localeCompare(b.robot_id)
    );
    state.tourQueue = ordered.map((a) => a.task_id);

    async function nextInTour() {
      if (runId !== state.tourRunId || state.tourQueue.length === 0) return;
      const nextTask = state.tourQueue.shift();
      state.taskId = nextTask;
      els.taskSelect.value = nextTask;
      const ok = await recompute({ preserveTour: true });
      if (!ok || runId !== state.tourRunId) return;
      animateCurrentRoute(() => {
        if (runId === state.tourRunId && state.tourQueue.length > 0) {
          nextInTour();
        }
      });
    }

    await nextInTour();
  }

  async function showSearchComparison() {
    if (!state.scenario || !state.taskId) return;
    const controller = startController("compareSearch");
    try {
      const data = await apiJson("/api/compare-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ scenario: state.scenario, task_id: state.taskId }),
      });
      if (state.controllers.compareSearch !== controller) return;
      const rows = data.results
        .map(
          (r) =>
            `<tr><td translate="no">${escapeHtml(String(r.algorithm).toUpperCase())}</td>` +
            `<td>${r.found ? "Yes" : "No"}</td>` +
            `<td>${fmtInt.format(r.moves)}</td>` +
            `<td>${fmtInt.format(r.total_cost)}</td>` +
            `<td>${fmtInt.format(r.expanded_nodes)}</td>` +
            `<td>${fmtMs.format(r.runtime_ms)}</td></tr>`
        )
        .join("");
      els.searchCompareBody.innerHTML =
        `<table class="compare-table"><thead><tr><th>Algorithm</th><th>Found</th><th>Moves</th>` +
        `<th>Cost</th><th>Expanded</th><th>Time (ms)</th></tr></thead><tbody>${rows}</tbody></table>`;
      els.searchComparePanel.hidden = false;
    } catch (err) {
      if (!isAbortError(err)) {
        console.error("Failed to compare search algorithms:", err);
      }
    } finally {
      if (state.controllers.compareSearch === controller) {
        state.controllers.compareSearch = null;
      }
    }
  }

  async function showCspComparison() {
    if (!state.scenario) return;
    state.timeoutSeconds = parseTimeoutSeconds();
    const controller = startController("compareCsp");
    try {
      const data = await apiJson("/api/compare-csp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          scenario: state.scenario,
          timeout_seconds: state.timeoutSeconds,
        }),
      });
      if (state.controllers.compareCsp !== controller) return;
      const rows = data.results
        .map(
          (r) =>
            `<tr><td translate="no">${escapeHtml(r.solver)}</td>` +
            `<td>${escapeHtml(r.status)}</td>` +
            `<td>${fmtInt.format(r.recursive_calls)}</td>` +
            `<td>${fmtInt.format(r.backtracks)}</td>` +
            `<td>${fmtMs.format(r.runtime_ms)}</td></tr>`
        )
        .join("");
      els.cspCompareBody.innerHTML =
        `<table class="compare-table"><thead><tr><th>Solver</th><th>Status</th><th>Calls</th>` +
        `<th>Backtracks</th><th>Time (ms)</th></tr></thead><tbody>${rows}</tbody></table>`;
      els.cspComparePanel.hidden = false;
    } catch (err) {
      if (!isAbortError(err)) {
        console.error("Failed to compare CSP solvers:", err);
      }
    } finally {
      if (state.controllers.compareCsp === controller) {
        state.controllers.compareCsp = null;
      }
    }
  }

  function cycleGridCell(cellEl) {
    if (!state.scenario || !cellEl) return;
    setActiveDemoStep(null);
    state.statusNote = "";
    const r = Number(cellEl.dataset.row);
    const c = Number(cellEl.dataset.col);
    const type = state.scenario.grid.cells[r]?.[c];
    if (!type || type === "depot" || type === "pickup") return;
    const cycle = { normal: "slow", slow: "obstacle", obstacle: "normal" };
    state.scenario.grid.cells[r][c] = cycle[type] || "normal";
    recompute();
  }

  function wireEvents() {
    els.scenarioSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      loadScenarioByName(els.scenarioSelect.value);
    });
    els.recomputeBtn.addEventListener("click", () => {
      state.statusNote = "";
      recompute();
    });

    els.algoSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      state.algorithm = els.algoSelect.value;
      recompute();
    });
    els.taskSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      state.taskId = els.taskSelect.value;
      recompute();
    });
    els.solverSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      state.solver = els.solverSelect.value;
      recompute();
    });
    els.timeoutInput.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      recompute();
    });
    els.taskEditorSelect.addEventListener("change", () => {
      populateTaskEditor(els.taskEditorSelect.value);
    });
    els.newTaskBtn.addEventListener("click", () => {
      populateTaskEditor("");
    });
    els.saveTaskBtn.addEventListener("click", () => {
      saveTaskEditor();
    });
    els.deleteTaskBtn.addEventListener("click", () => {
      deleteTaskEditorTask();
    });

    els.animateBtn.addEventListener("click", () => {
      if (state.animating || state.tourQueue.length > 0) {
        stopAnimation();
      } else {
        animateCurrentRoute();
      }
    });

    els.compareSearchBtn.addEventListener("click", showSearchComparison);
    els.closeSearchCompare.addEventListener("click", () => {
      els.searchComparePanel.hidden = true;
    });

    els.compareCspBtn.addEventListener("click", showCspComparison);
    els.closeCspCompare.addEventListener("click", () => {
      els.cspComparePanel.hidden = true;
    });

    els.demoStep1.addEventListener("click", async () => {
      setActiveDemoStep(1);
      els.scenarioSelect.value = "course_example";
      state.algorithm = "astar";
      els.algoSelect.value = "astar";
      state.solver = "bt_mrv_fc";
      els.solverSelect.value = "bt_mrv_fc";
      els.timeoutInput.value = "";
      await loadScenarioByName("course_example", "A", { note: "Reset to default example" });
    });

    els.demoStep2.addEventListener("click", () => {
      setActiveDemoStep(2);
      state.statusNote = "Animating assigned slot trips";
      renderScenarioStatus();
      runAssignedTour();
    });

    els.demoStep3.addEventListener("click", async () => {
      if (!state.scenario) return;
      setActiveDemoStep(3);
      state.statusNote = "Slot 1 set to 15 min";
      const slot1 = state.scenario.slots.find((s) => s.slot_id === 1);
      if (slot1) slot1.duration = 15;
      await recompute();
    });

    els.demoStep4.addEventListener("click", async () => {
      if (!state.scenario) return;
      setActiveDemoStep(4);
      state.statusNote = "Slot 1 restored to 16 min & aisle toggled";
      const slot1 = state.scenario.slots.find((s) => s.slot_id === 1);
      if (slot1) slot1.duration = 16;
      const cur = state.scenario.grid.cells[2]?.[2];
      if (cur && cur !== "depot" && cur !== "pickup") {
        state.scenario.grid.cells[2][2] = cur === "obstacle" ? "normal" : "obstacle";
      }
      await recompute();
    });

    els.gridSvg.addEventListener("click", (evt) => {
      const cellEl =
        evt.target instanceof Element ? evt.target.closest("g.grid-cell[data-row][data-col]") : null;
      cycleGridCell(cellEl);
    });

    els.gridSvg.addEventListener("keydown", (evt) => {
      if (evt.key !== "Enter" && evt.key !== " ") return;
      const cellEl =
        evt.target instanceof Element ? evt.target.closest("g.grid-cell[data-row][data-col]") : null;
      if (!cellEl) return;
      evt.preventDefault();
      cycleGridCell(cellEl);
    });

    els.timetableContainer.addEventListener("change", (evt) => {
      if (!state.scenario || !(evt.target instanceof HTMLInputElement)) return;
      if (!evt.target.classList.contains("slot-duration-input")) return;
      const slotId = Number(evt.target.dataset.slotId);
      const slot = state.scenario.slots.find((s) => s.slot_id === slotId);
      if (!slot) return;
      const parsed = Math.floor(Number(evt.target.value));
      const nextDuration = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
      slot.duration = nextDuration;
      evt.target.value = String(nextDuration);
      recompute();
    });

    els.timetableContainer.addEventListener("click", async (evt) => {
      if (!state.scenario || !(evt.target instanceof Element)) return;
      const taskBtn = evt.target.closest("button.task-card[data-task-id]");
      if (taskBtn) {
        const taskId = taskBtn.dataset.taskId;
        if (!taskId) return;
        state.taskId = taskId;
        els.taskSelect.value = taskId;
        const ok = await recompute();
        if (ok) animateCurrentRoute();
        return;
      }
      const toggleBtn = evt.target.closest("button.slot-toggle[data-robot-id][data-slot-id]");
      if (toggleBtn) {
        const robotId = toggleBtn.dataset.robotId;
        const slotId = Number(toggleBtn.dataset.slotId);
        const robot = state.scenario.robots.find((r) => r.robot_id === robotId);
        if (!robot) return;
        if (robot.available_slots.includes(slotId)) {
          robot.available_slots = robot.available_slots.filter((id) => id !== slotId);
        } else {
          robot.available_slots = [...robot.available_slots, slotId].sort((a, b) => a - b);
        }
        recompute();
      }
    });

    window.addEventListener("pagehide", () => {
      stopAnimation();
      abortAllRequests();
    });
  }

  async function init() {
    wireEvents();
    const params = new URLSearchParams(window.location.search);
    const listData = await apiJson("/api/scenarios");

    els.scenarioSelect.innerHTML = "";
    for (const name of listData.scenarios) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      els.scenarioSelect.appendChild(opt);
    }

    const qScenario = params.get("scenario");
    const defaultName =
      qScenario && listData.scenarios.includes(qScenario)
        ? qScenario
        : listData.scenarios.includes("course_example")
          ? "course_example"
          : listData.scenarios[0];

    const qAlgo = params.get("algo");
    if (qAlgo && ["astar", "bfs", "ucs", "greedy", "dfs"].includes(qAlgo)) {
      state.algorithm = qAlgo;
      els.algoSelect.value = qAlgo;
    }

    const qSolver = params.get("solver");
    if (qSolver && ["bt_mrv_fc", "backtracking", "bt_mrv", "mac_ac3"].includes(qSolver)) {
      state.solver = qSolver;
      els.solverSelect.value = qSolver;
    }

    els.scenarioSelect.value = defaultName;
    await loadScenarioByName(defaultName, params.get("task"));
  }

  init().catch((err) => {
    console.error("Failed to initialize Robert UI:", err);
  });
})();
