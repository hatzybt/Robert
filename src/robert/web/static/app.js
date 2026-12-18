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
    scenarioItems: [],
    simulation: null,
    selectedRoute: null,
    algorithm: "astar",
    useSelectedAlgoForScheduler: false,
    taskId: null,
    taskEditorMode: "edit",
    taskEditorOriginalId: null,
    probeMode: false,
    probeStart: [0, 0],
    probeGoal: [0, 0],
    drag: null,
    paint: null,
    keyboardGrab: null,
    solver: "bt_mrv_fc",
    timeoutSeconds: null,
    animating: false,
    animHandle: null,
    tourQueue: [],
    tourRunId: 0,
    activeDemoStep: null,
    statusNote: "",
    debounceTimer: null,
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
    saveScenarioBtn: document.getElementById("save-scenario-btn"),
    saveAsBtn: document.getElementById("save-as-btn"),
    deleteScenarioBtn: document.getElementById("delete-scenario-btn"),
    importJsonBtn: document.getElementById("import-json-btn"),
    importJsonInput: document.getElementById("import-json-input"),
    exportJsonBtn: document.getElementById("export-json-btn"),
    errorBanner: document.getElementById("error-banner"),
    errorBannerMsg: document.getElementById("error-banner-msg"),
    dismissErrorBtn: document.getElementById("dismiss-error-btn"),
    algoSelect: document.getElementById("algo-select"),
    taskSelect: document.getElementById("task-select"),
    gridRowsInput: document.getElementById("grid-rows-input"),
    gridColsInput: document.getElementById("grid-cols-input"),
    resizeGridBtn: document.getElementById("resize-grid-btn"),
    normalCostInput: document.getElementById("normal-cost-input"),
    slowCostInput: document.getElementById("slow-cost-input"),
    gridPalette: document.getElementById("grid-palette"),
    paletteHint: document.getElementById("palette-hint"),
    pickupDeleteZone: document.getElementById("pickup-delete-zone"),
    addPickupBtn: document.getElementById("add-pickup-btn"),
    probeStartChip: document.getElementById("probe-start-chip"),
    probeGoalChip: document.getElementById("probe-goal-chip"),
    probeControls: document.getElementById("probe-controls"),
    probeStartRow: document.getElementById("probe-start-row"),
    probeStartCol: document.getElementById("probe-start-col"),
    probeGoalRow: document.getElementById("probe-goal-row"),
    probeGoalCol: document.getElementById("probe-goal-col"),
    probeRunBtn: document.getElementById("probe-run-btn"),
    probeSameBtn: document.getElementById("probe-same-btn"),
    probeExitBtn: document.getElementById("probe-exit-btn"),
    gridLiveRegion: document.getElementById("grid-live-region"),
    animationBadge: document.getElementById("animation-badge"),
    routeDetails: document.getElementById("route-details"),
    schedulerAlgoBadge: document.getElementById("scheduler-algo-badge"),
    useSelectedAlgoToggle: document.getElementById("use-selected-algo-toggle"),
    addRobotBtn: document.getElementById("add-robot-btn"),
    addSlotBtn: document.getElementById("add-slot-btn"),
    tasksSummaryBody: document.getElementById("tasks-summary-body"),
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
    cspCompareHeading: document.getElementById("csp-compare-heading"),
    cspCompareBody: document.getElementById("csp-compare-body"),
    closeCspCompare: document.getElementById("close-csp-compare"),
    validationList: document.getElementById("validation-list"),
    scenarioStatus: document.getElementById("scenario-status"),
    demoStep1: document.getElementById("demo-step-1"),
    demoStep2: document.getElementById("demo-step-2"),
    demoStep3: document.getElementById("demo-step-3"),
    demoStep4: document.getElementById("demo-step-4"),
  };

  function showError(message) {
    if (!els.errorBanner || !els.errorBannerMsg) return;
    els.errorBannerMsg.textContent = String(message || "An error occurred.");
    els.errorBanner.hidden = false;
  }

  function clearError() {
    if (!els.errorBanner || !els.errorBannerMsg) return;
    els.errorBannerMsg.textContent = "";
    els.errorBanner.hidden = true;
  }

  function scheduleDebouncedRecompute(delayMs = 180) {
    if (state.debounceTimer !== null) {
      clearTimeout(state.debounceTimer);
    }
    state.debounceTimer = setTimeout(() => {
      state.debounceTimer = null;
      recompute();
    }, delayMs);
  }

  function currentScenarioMeta() {
    return (
      state.scenarioItems.find((item) => item.name === state.scenarioName) || {
        name: state.scenarioName,
        source: "builtin",
        readonly: true,
      }
    );
  }

  function updatePersistenceButtons() {
    const meta = currentScenarioMeta();
    const isReadonly = Boolean(meta.readonly);
    if (els.saveScenarioBtn) {
      els.saveScenarioBtn.title = isReadonly
        ? "Built-in scenario is read-only. Click Save As to save a custom copy."
        : `Save changes to custom scenario '${meta.name}'`;
    }
    if (els.deleteScenarioBtn) {
      els.deleteScenarioBtn.disabled = isReadonly;
    }
  }

  function renderScenarioSelect(selectedName) {
    els.scenarioSelect.innerHTML = "";
    for (const item of state.scenarioItems) {
      const opt = document.createElement("option");
      opt.value = item.name;
      opt.textContent = item.readonly ? `${item.name} [Built-in]` : `${item.name} [Custom]`;
      els.scenarioSelect.appendChild(opt);
    }
    if (selectedName && state.scenarioItems.some((i) => i.name === selectedName)) {
      els.scenarioSelect.value = selectedName;
    }
    updatePersistenceButtons();
  }

  async function refreshScenarioList(selectedName) {
    const listData = await apiJson("/api/scenarios");
    state.scenarioItems = Array.isArray(listData.items)
      ? listData.items
      : (listData.scenarios || []).map((name) => ({
          name,
          source: "builtin",
          readonly: true,
        }));
    renderScenarioSelect(selectedName || state.scenarioName);
  }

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
    const parsedMs = Number(raw);
    if (!Number.isFinite(parsedMs)) {
      els.timeoutInput.value = "";
      return null;
    }
    if (parsedMs < 0) {
      els.timeoutInput.value = "0";
      return 0;
    }
    return parsedMs / 1000;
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

  function setAnimationBadge(text) {
    if (!els.animationBadge) return;
    if (!text) {
      els.animationBadge.textContent = "";
      els.animationBadge.hidden = true;
    } else {
      els.animationBadge.textContent = text;
      els.animationBadge.hidden = false;
    }
  }

  function stopFrameAnimation() {
    if (state.animHandle !== null) {
      cancelAnimationFrame(state.animHandle);
      state.animHandle = null;
    }
    state.animating = false;
    els.animateBtn.textContent = "Play trip";
    setAnimationBadge("");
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

  function populateMapControls() {
    if (!state.scenario) return;
    const grid = state.scenario.grid;
    els.gridRowsInput.value = String(grid.rows);
    els.gridColsInput.value = String(grid.cols);
    els.normalCostInput.value = String(grid.normal_cost);
    els.slowCostInput.value = String(grid.slow_cost);

    els.probeStartRow.max = String(grid.rows - 1);
    els.probeStartCol.max = String(grid.cols - 1);
    els.probeGoalRow.max = String(grid.rows - 1);
    els.probeGoalCol.max = String(grid.cols - 1);
    state.probeStart = [
      Math.min(state.probeStart[0], grid.rows - 1),
      Math.min(state.probeStart[1], grid.cols - 1),
    ];
    state.probeGoal = [
      Math.min(state.probeGoal[0], grid.rows - 1),
      Math.min(state.probeGoal[1], grid.cols - 1),
    ];
    els.probeStartRow.value = String(state.probeStart[0]);
    els.probeStartCol.value = String(state.probeStart[1]);
    els.probeGoalRow.value = String(state.probeGoal[0]);
    els.probeGoalCol.value = String(state.probeGoal[1]);

    els.probeControls.hidden = !state.probeMode;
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
          ? "Editing existing task. Leave all unchecked for any robot."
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
    clearError();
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
      (task) => task.task_id === taskId && task.task_id !== state.taskEditorOriginalId
    );
    if (duplicate) {
      setTaskEditorStatus(`Task ID '${taskId}' already exists.`, true);
      return;
    }

    const exactSlot = els.taskExactSlot.value ? Number(els.taskExactSlot.value) : null;
    const deadlineSlot = els.taskDeadlineSlot.value ? Number(els.taskDeadlineSlot.value) : null;
    if (exactSlot != null && deadlineSlot != null && exactSlot > deadlineSlot) {
      setTaskEditorStatus("Exact slot cannot be later than the deadline slot.", true);
      return;
    }

    const eligibleRobots = [...els.taskEligibleRobots.querySelectorAll("input:checked")].map(
      (input) => input.value
    );
    const precedence = [...els.taskPrecedenceOptions.querySelectorAll("input:checked")].map(
      (input) => input.value
    );

    const previousId = state.taskEditorOriginalId;
    const previousTasks = JSON.parse(JSON.stringify(state.scenario.tasks));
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
    const ok = await recompute();
    if (!ok) {
      state.scenario.tasks = previousTasks;
      populateTaskSelect(state.taskId);
      populateTaskEditor(state.taskId);
      return;
    }
    state.taskEditorMode = "edit";
    state.taskEditorOriginalId = taskId;
    state.taskId = taskId;
    setActiveDemoStep(null);
    state.statusNote = `Task ${taskId} saved`;
    populateTaskSelect(taskId);
    populateTaskEditor(taskId);
    renderScenarioStatus();
  }

  async function deleteTaskEditorTask() {
    if (!state.scenario || state.taskEditorMode !== "edit") return;
    clearError();
    const taskId = state.taskEditorOriginalId;
    if (!taskId) return;
    if (state.scenario.tasks.length <= 1) {
      setTaskEditorStatus(
        "At least one task is required; the last task cannot be deleted.",
        true
      );
      return;
    }
    const previousTasks = JSON.parse(JSON.stringify(state.scenario.tasks));
    state.scenario.tasks = state.scenario.tasks
      .filter((task) => task.task_id !== taskId)
      .map((task) => ({
        ...task,
        after_tasks: task.after_tasks.filter((depId) => depId !== taskId),
      }));
    state.taskId = state.scenario.tasks[0].task_id;
    const ok = await recompute();
    if (!ok) {
      state.scenario.tasks = previousTasks;
      populateTaskSelect(taskId);
      populateTaskEditor(taskId);
      return;
    }
    setActiveDemoStep(null);
    state.statusNote = `Task ${taskId} deleted`;
    populateTaskSelect(state.taskId);
    populateTaskEditor(state.taskId);
    renderScenarioStatus();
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
    const meta = currentScenarioMeta();
    const parts = [
      `<span class="status-dot ${dotClass}" aria-hidden="true"></span>`,
      `<strong translate="no">${escapeHtml(state.scenario.name)}</strong>`,
      `<span>(${meta.readonly ? "built-in" : "custom"})</span>`,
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
    cancelActiveInteractions();
    hideComparePanels();
    clearError();
    state.probeMode = false;
    state.keyboardGrab = null;
    const controller = startController("load");
    if (els.scenarioStatus) {
      els.scenarioStatus.textContent = `Loading ${name}…`;
    }
    try {
      state.scenarioName = name;
      updatePersistenceButtons();
      const scenario = await apiJson(`/api/scenarios/${encodeURIComponent(name)}`, {
        signal: controller.signal,
      });
      if (state.controllers.load !== controller) return;
      state.scenario = scenario;
      state.statusNote = note;
      populateMapControls();
      populateTaskSelect(preferredTask);
      populateTaskEditor(state.taskId);
      await recompute();
    } catch (err) {
      if (!isAbortError(err)) {
        showError(`Failed to load scenario '${name}': ${err.message}`);
      }
    } finally {
      if (state.controllers.load === controller) {
        state.controllers.load = null;
      }
    }
  }

  function effectiveSchedulerAlgorithm() {
    return state.useSelectedAlgoForScheduler ? state.algorithm : "astar";
  }

  function renderSchedulerAlgoBadge() {
    if (!els.schedulerAlgoBadge) return;
    const schedAlgo = effectiveSchedulerAlgorithm().toUpperCase();
    els.schedulerAlgoBadge.textContent = `Scheduler routing: ${schedAlgo === "ASTAR" ? "A*" : schedAlgo}`;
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
    renderSchedulerAlgoBadge();

    const controller = startController("recompute");
    els.recomputeBtn.textContent = "Computing…";
    els.recomputeBtn.disabled = true;

    try {
      state.timeoutSeconds = parseTimeoutSeconds();
      const planPayload = state.probeMode
        ? {
            scenario: state.scenario,
            start: state.probeStart,
            goal: state.probeGoal,
            algorithm: state.algorithm,
          }
        : {
            scenario: state.scenario,
            task_id: state.taskId,
            algorithm: state.algorithm,
          };

      const [simData, planData] = await Promise.all([
        apiJson("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            scenario: state.scenario,
            path_algorithm: effectiveSchedulerAlgorithm(),
            csp_solver: state.solver,
            timeout_seconds: state.timeoutSeconds,
          }),
        }),
        apiJson("/api/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify(planPayload),
        }),
      ]);

      if (state.controllers.recompute !== controller) return false;
      clearError();
      state.simulation = simData;
      state.selectedRoute = planData;
      renderAll();
      return true;
    } catch (err) {
      if (!isAbortError(err)) {
        showError(err.message || "Simulation recompute failed.");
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
    populateMapControls();
    renderGrid();
    renderRouteSummary();
    renderRouteDetails();
    renderScheduleBanner();
    renderTimetable();
    renderTasksSummary();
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

  function gridGeometry(grid) {
    const cellSize =
      grid.cols > 12 || grid.rows > 12 ? 34 : grid.cols > 8 || grid.rows > 8 ? 48 : 68;
    const gap = 4;
    const pad = 12;
    const width = grid.cols * (cellSize + gap) - gap + pad * 2;
    const height = grid.rows * (cellSize + gap) - gap + pad * 2;
    return { cellSize, gap, pad, width, height };
  }

  function cellFromClientPoint(clientX, clientY) {
    if (!state.scenario || !els.gridSvg) return null;
    const rect = els.gridSvg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const grid = state.scenario.grid;
    const { cellSize, gap, pad, width, height } = gridGeometry(grid);
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const svgY = ((clientY - rect.top) / rect.height) * height;
    const step = cellSize + gap;
    const col = Math.floor((svgX - pad) / step);
    const row = Math.floor((svgY - pad) / step);
    if (row < 0 || row >= grid.rows || col < 0 || col >= grid.cols) return null;
    const localX = svgX - pad - col * step;
    const localY = svgY - pad - row * step;
    if (localX < 0 || localX > cellSize || localY < 0 || localY > cellSize) return null;
    return [row, col];
  }

  function isPointOverElement(clientX, clientY, el) {
    if (!el || el.hidden) return false;
    const rect = el.getBoundingClientRect();
    return (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  }

  function announceGrid(message) {
    if (!els.gridLiveRegion) return;
    els.gridLiveRegion.textContent = "";
    els.gridLiveRegion.textContent = String(message || "");
  }

  function renderProbePin(r, c, kind, label, fill, offsetX, cellSize, gap, pad) {
    const badgeW = cellSize <= 34 ? 16 : 22;
    const badgeH = cellSize <= 34 ? 12 : 15;
    const x = pad + c * (cellSize + gap) + offsetX;
    const y = pad + r * (cellSize + gap) + cellSize - badgeH - 3;

    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "probe-pin");
    g.dataset.dragKind = kind;
    g.dataset.row = String(r);
    g.dataset.col = String(c);

    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(x));
    rect.setAttribute("y", String(y));
    rect.setAttribute("width", String(badgeW));
    rect.setAttribute("height", String(badgeH));
    rect.setAttribute("rx", "4");
    rect.setAttribute("fill", fill);
    rect.setAttribute("stroke", "#ffffff");
    rect.setAttribute("stroke-width", "1.5");
    g.appendChild(rect);

    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("x", String(x + badgeW / 2));
    text.setAttribute("y", String(y + badgeH - 3));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("font-size", cellSize <= 34 ? "8" : "9");
    text.setAttribute("font-weight", "700");
    text.setAttribute("fill", "#ffffff");
    text.setAttribute("pointer-events", "none");
    text.textContent = label;
    g.appendChild(text);

    els.gridSvg.appendChild(g);
  }

  function renderGrid() {
    const grid = state.scenario.grid;
    const { cellSize, gap, pad, width, height } = gridGeometry(grid);

    els.gridSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    els.gridSvg.innerHTML = "";

    const cellLayer = document.createElementNS(SVG_NS, "g");
    const routeLayer = document.createElementNS(SVG_NS, "g");
    routeLayer.setAttribute("pointer-events", "none");
    const labelLayer = document.createElementNS(SVG_NS, "g");
    labelLayer.setAttribute("pointer-events", "none");
    els.gridSvg.append(cellLayer, routeLayer, labelLayer);

    const pickupByCoord = new Map();
    for (const [pid, coord] of Object.entries(grid.pickups)) {
      pickupByCoord.set(`${coord[0]},${coord[1]}`, pid);
    }

    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const type = grid.cells[r][c];
        const x = pad + c * (cellSize + gap);
        const y = pad + r * (cellSize + gap);
        const isAnchor = type === "depot" || type === "pickup";
        const pickupId = type === "pickup" ? pickupByCoord.get(`${r},${c}`) || "P" : null;
        const style = cellStyle(type);

        const g = document.createElementNS(SVG_NS, "g");
        const isGrabbed =
          state.keyboardGrab &&
          state.keyboardGrab.from[0] === r &&
          state.keyboardGrab.from[1] === c;
        const classes = ["grid-cell", isAnchor ? "grid-cell-anchor" : "grid-cell-terrain"];
        if (isGrabbed) classes.push("grid-cell-grabbed");
        g.setAttribute("class", classes.join(" "));
        g.dataset.row = String(r);
        g.dataset.col = String(c);
        g.dataset.cellType = type;
        if (pickupId) {
          g.dataset.pickupId = pickupId;
        }
        g.setAttribute("tabindex", "0");
        g.setAttribute("role", "button");
        if (type === "depot") {
          g.setAttribute(
            "aria-label",
            `Row ${r}, Column ${c}, Depot S. Drag or press Enter to pick up and move.`
          );
        } else if (type === "pickup") {
          g.setAttribute(
            "aria-label",
            `Row ${r}, Column ${c}, Pickup ${pickupId}. Drag or press Enter to move, or press Delete to remove.`
          );
        } else {
          g.setAttribute(
            "aria-label",
            `Row ${r}, Column ${c}, ${type} cell. Click, drag, or press Enter to cycle terrain.`
          );
        }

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
        cellLayer.appendChild(g);

        if (type === "obstacle") continue;

        if (isAnchor) {
          const anchorGroup = document.createElementNS(SVG_NS, "g");
          anchorGroup.dataset.anchorKey = `${r},${c}`;
          const badgeSize = Math.max(18, Math.round(cellSize * 0.48));
          const bx = x + (cellSize - badgeSize) / 2;
          const by = y + (cellSize - badgeSize) / 2;

          const badge = document.createElementNS(SVG_NS, "rect");
          badge.setAttribute("x", String(bx));
          badge.setAttribute("y", String(by));
          badge.setAttribute("width", String(badgeSize));
          badge.setAttribute("height", String(badgeSize));
          badge.setAttribute("rx", "6");
          badge.setAttribute("fill", type === "depot" ? "#111827" : "#ffffff");
          if (type === "pickup") {
            badge.setAttribute("stroke", "#0d7a5f");
            badge.setAttribute("stroke-width", "1.5");
          }
          anchorGroup.appendChild(badge);

          const text = document.createElementNS(SVG_NS, "text");
          text.setAttribute("x", String(x + cellSize / 2));
          text.setAttribute("y", String(y + cellSize / 2 + (cellSize <= 34 ? 4 : 5)));
          text.setAttribute("text-anchor", "middle");
          text.setAttribute("font-size", cellSize <= 34 ? "11" : "14");
          text.setAttribute("font-weight", "700");
          text.setAttribute("fill", style.text);
          text.textContent = type === "depot" ? "S" : pickupId;
          anchorGroup.appendChild(text);

          labelLayer.appendChild(anchorGroup);
        } else {
          const text = document.createElementNS(SVG_NS, "text");
          text.setAttribute("x", String(x + (cellSize <= 34 ? 4 : 6)));
          text.setAttribute("y", String(y + (cellSize <= 34 ? 11 : 15)));
          text.setAttribute("text-anchor", "start");
          text.setAttribute("font-size", cellSize <= 34 ? "9" : "11");
          text.setAttribute("font-weight", "600");
          text.setAttribute("fill", style.text);
          text.textContent = String(type === "slow" ? grid.slow_cost : grid.normal_cost);
          labelLayer.appendChild(text);
        }
      }
    }

    if (state.selectedRoute && state.selectedRoute.reachable) {
      drawPolyline(
        state.selectedRoute.outward.path,
        cellSize,
        gap,
        pad,
        -3.5,
        "#1d5fd6",
        false,
        routeLayer
      );
      drawPolyline(
        state.selectedRoute.return_leg.path,
        cellSize,
        gap,
        pad,
        3.5,
        "#0d7a5f",
        true,
        routeLayer
      );
    }

    if (state.probeMode) {
      const same =
        state.probeStart[0] === state.probeGoal[0] && state.probeStart[1] === state.probeGoal[1];
      const badgeW = cellSize <= 34 ? 16 : 22;
      renderProbePin(
        state.probeStart[0],
        state.probeStart[1],
        "probe-start",
        "ST",
        "#1d5fd6",
        3,
        cellSize,
        gap,
        pad
      );
      renderProbePin(
        state.probeGoal[0],
        state.probeGoal[1],
        "probe-goal",
        "GL",
        "#0d7a5f",
        same ? Math.max(badgeW + 5, cellSize - badgeW - 3) : cellSize - badgeW - 3,
        cellSize,
        gap,
        pad
      );
    }
  }

  function cellCenter(r, c, cellSize, gap, pad) {
    return [
      pad + c * (cellSize + gap) + cellSize / 2,
      pad + r * (cellSize + gap) + cellSize / 2,
    ];
  }

  function drawPolyline(path, cellSize, gap, pad, offset, stroke, dashed, parent = els.gridSvg) {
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
    poly.setAttribute("stroke-width", "3.2");
    poly.setAttribute("stroke-opacity", "0.9");
    poly.setAttribute("stroke-linecap", "round");
    poly.setAttribute("stroke-linejoin", "round");
    poly.setAttribute("pointer-events", "none");
    if (dashed) {
      poly.setAttribute("stroke-dasharray", "6 5");
    }
    parent.appendChild(poly);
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

  function formatPathCoords(path) {
    if (!path || path.length === 0) return "No path";
    return path.map(([r, c]) => `(${r},${c})`).join(" → ");
  }

  function renderRouteDetails() {
    if (!els.routeDetails || !state.selectedRoute) return;
    const rt = state.selectedRoute;
    const out = rt.outward;
    const ret = rt.return_leg;
    const modeTag = state.probeMode
      ? `Custom probe (${state.probeStart[0]},${state.probeStart[1]}) → (${state.probeGoal[0]},${state.probeGoal[1]})`
      : `Task ${state.taskId || ""}`;
    els.routeDetails.innerHTML =
      `<div class="route-details-row"><strong>${escapeHtml(modeTag)} Outward</strong> ` +
      `(${fmtInt.format(out.moves)} moves, ${fmtInt.format(out.total_cost)} min, ` +
      `${fmtInt.format(out.expanded_nodes)} exp, ${fmtMs.format(out.runtime_ms)} ms): ` +
      `${escapeHtml(formatPathCoords(out.path))}</div>` +
      `<div class="route-details-row"><strong>Return</strong> ` +
      `(${fmtInt.format(ret.moves)} moves, ${fmtInt.format(ret.total_cost)} min, ` +
      `${fmtInt.format(ret.expanded_nodes)} exp, ${fmtMs.format(ret.runtime_ms)} ms): ` +
      `${escapeHtml(formatPathCoords(ret.path))}</div>`;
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
    let focusedSlotId = null;
    let focusedDraftValue = null;
    const activeEl = document.activeElement;
    if (
      activeEl instanceof HTMLInputElement &&
      activeEl.classList.contains("slot-duration-input") &&
      els.timetableContainer.contains(activeEl)
    ) {
      focusedSlotId = activeEl.dataset.slotId || null;
      focusedDraftValue = activeEl.value;
    }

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
      const titleRow = document.createElement("div");
      titleRow.className = "th-head-row";
      const title = document.createElement("span");
      title.textContent = `Slot ${slot.slot_id}`;
      titleRow.appendChild(title);

      const delSlot = document.createElement("button");
      delSlot.type = "button";
      delSlot.className = "icon-delete-btn slot-delete-btn";
      delSlot.dataset.slotId = String(slot.slot_id);
      delSlot.textContent = "×";
      delSlot.title = `Delete Slot ${slot.slot_id}`;
      delSlot.setAttribute("aria-label", `Delete Slot ${slot.slot_id}`);
      titleRow.appendChild(delSlot);
      th.appendChild(titleRow);

      const durWrap = document.createElement("label");
      durWrap.className = "slot-duration-edit";
      const input = document.createElement("input");
      input.type = "number";
      input.className = "slot-duration-input";
      input.inputMode = "numeric";
      input.name = `slot-${slot.slot_id}-duration`;
      input.autocomplete = "off";
      input.min = "1";
      input.value =
        focusedSlotId === String(slot.slot_id) && focusedDraftValue !== null
          ? focusedDraftValue
          : String(slot.duration);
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
      const rRow = document.createElement("div");
      rRow.className = "robot-head-row";
      const rLabel = document.createElement("span");
      rLabel.setAttribute("translate", "no");
      rLabel.textContent = robot.robot_id;
      rRow.appendChild(rLabel);

      const delRobot = document.createElement("button");
      delRobot.type = "button";
      delRobot.className = "icon-delete-btn robot-delete-btn";
      delRobot.dataset.robotId = robot.robot_id;
      delRobot.textContent = "×";
      delRobot.title = `Delete robot ${robot.robot_id}`;
      delRobot.setAttribute("aria-label", `Delete robot ${robot.robot_id}`);
      rRow.appendChild(delRobot);
      rHead.appendChild(rRow);
      tr.appendChild(rHead);

      for (const slot of slots) {
        const td = document.createElement("td");
        const assigned = byCell.get(`${robot.robot_id}::${slot.slot_id}`);
        const isAvailable = robot.available_slots.includes(slot.slot_id);

        const stack = document.createElement("div");
        stack.className = "timetable-cell-stack";

        if (assigned) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `task-card${assigned.task_id === state.taskId ? " active" : ""}`;
          btn.dataset.taskId = assigned.task_id;
          btn.dataset.robotId = robot.robot_id;
          btn.dataset.slotId = String(slot.slot_id);
          btn.innerHTML =
            `<strong translate="no">Task ${escapeHtml(assigned.task_id)}</strong>` +
            `<span>${fmtInt.format(assigned.round_trip_cost)}\u00a0min</span>`;
          stack.appendChild(btn);
        }

        const availBtn = document.createElement("button");
        availBtn.type = "button";
        availBtn.className = `slot-avail-toggle${isAvailable ? "" : " unavailable"}`;
        availBtn.dataset.robotId = robot.robot_id;
        availBtn.dataset.slotId = String(slot.slot_id);
        availBtn.textContent = isAvailable ? (assigned ? "Set off" : "Idle") : "Unavailable";
        availBtn.setAttribute(
          "aria-label",
          `${robot.robot_id} in Slot ${slot.slot_id}: ${isAvailable ? "available" : "unavailable"}. Click to toggle.`
        );
        stack.appendChild(availBtn);

        td.appendChild(stack);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    els.timetableContainer.innerHTML = "";
    els.timetableContainer.appendChild(table);
    if (focusedSlotId !== null) {
      const restored = els.timetableContainer.querySelector(
        `input.slot-duration-input[data-slot-id="${CSS.escape(focusedSlotId)}"]`
      );
      if (restored instanceof HTMLInputElement) {
        restored.focus({ preventScroll: true });
      }
    }
  }

  function formatTaskConstraints(task) {
    const parts = [];
    if (task.exact_slot != null) parts.push(`Slot ${task.exact_slot}`);
    if (task.deadline_slot != null) parts.push(`≤ Slot ${task.deadline_slot}`);
    if (task.after_tasks && task.after_tasks.length > 0) {
      parts.push(`After ${task.after_tasks.join(", ")}`);
    }
    if (task.eligible_robots && task.eligible_robots.length > 0) {
      parts.push(`Only ${task.eligible_robots.join(", ")}`);
    }
    return parts.length > 0 ? parts.join(" · ") : "None";
  }

  function renderTasksSummary() {
    if (!els.tasksSummaryBody || !state.scenario || !state.simulation) return;
    const roundTrips = state.simulation.round_trips || {};
    const feasibleSlots = state.simulation.feasible_slots || {};
    const rows = state.scenario.tasks
      .map((task) => {
        const rt = roundTrips[task.task_id];
        const outTxt = rt?.reachable ? `${fmtInt.format(rt.outward.total_cost)} min` : "No path";
        const retTxt = rt?.reachable ? `${fmtInt.format(rt.return_leg.total_cost)} min` : "No path";
        const rtTxt = rt?.reachable ? `${fmtInt.format(rt.round_trip_cost)} min` : "Unreachable";
        const fSlots = feasibleSlots[task.task_id] || [];
        const fTxt = fSlots.length > 0 ? fSlots.join(", ") : "None";
        return (
          `<tr>` +
          `<td translate="no"><strong>${escapeHtml(task.task_id)}</strong></td>` +
          `<td translate="no">${escapeHtml(task.pickup_id)}</td>` +
          `<td>${escapeHtml(formatTaskConstraints(task))}</td>` +
          `<td>${escapeHtml(outTxt)}</td>` +
          `<td>${escapeHtml(retTxt)}</td>` +
          `<td>${escapeHtml(rtTxt)}</td>` +
          `<td>${escapeHtml(fTxt)}</td>` +
          `</tr>`
        );
      })
      .join("");
    els.tasksSummaryBody.innerHTML =
      `<table class="compare-table"><thead><tr>` +
      `<th>Task</th><th>Pickup</th><th>Constraints</th><th>Outward</th><th>Return</th>` +
      `<th>Round trip</th><th>Feasible slots</th></tr></thead><tbody>${rows}</tbody></table>`;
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

  function badgeLabelForTask(taskId) {
    const assignments = state.simulation?.schedule?.assignments || [];
    const match = assignments.find((a) => a.task_id === taskId);
    if (match) {
      return `Slot ${match.slot_id} · ${match.robot_id} · Task ${match.task_id}`;
    }
    return state.probeMode ? "Custom route probe" : `Task ${taskId || ""}`;
  }

  function animateCurrentRoute(onComplete, badgeText) {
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

    const grid = state.scenario.grid;
    const { cellSize, gap, pad } = gridGeometry(grid);

    const [startX, startY] = cellCenter(fullPath[0][0], fullPath[0][1], cellSize, gap, pad);
    const marker = document.createElementNS(SVG_NS, "circle");
    marker.setAttribute("id", "robot-marker");
    marker.setAttribute("cx", String(startX));
    marker.setAttribute("cy", String(startY));
    marker.setAttribute("r", String(Math.max(6, Math.round(cellSize * 0.15))));
    marker.setAttribute("fill", "#111827");
    marker.setAttribute("stroke", "#ffffff");
    marker.setAttribute("stroke-width", "3");
    marker.setAttribute("pointer-events", "none");
    els.gridSvg.appendChild(marker);

    state.animating = true;
    els.animateBtn.textContent = "Pause";
    setAnimationBadge(badgeText || badgeLabelForTask(state.taskId));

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
        setAnimationBadge("");
        if (onComplete) onComplete();
      }
    }

    state.animHandle = requestAnimationFrame(frame);
  }

  async function runAssignedTour() {
    stopAnimation();
    state.probeMode = false;
    const assignments = state.simulation?.schedule?.assignments || [];
    if (assignments.length === 0) {
      animateCurrentRoute();
      return;
    }
    const runId = state.tourRunId;
    const ordered = [...assignments].sort(
      (a, b) => a.slot_id - b.slot_id || a.robot_id.localeCompare(b.robot_id)
    );
    state.tourQueue = ordered.map((a) => ({
      taskId: a.task_id,
      badge: `Slot ${a.slot_id} · ${a.robot_id} · Task ${a.task_id}`,
    }));

    async function nextInTour() {
      if (runId !== state.tourRunId || state.tourQueue.length === 0) return;
      const item = state.tourQueue.shift();
      state.taskId = item.taskId;
      els.taskSelect.value = item.taskId;
      const ok = await recompute({ preserveTour: true });
      if (!ok || runId !== state.tourRunId) return;
      animateCurrentRoute(() => {
        if (runId === state.tourRunId && state.tourQueue.length > 0) {
          nextInTour();
        }
      }, item.badge);
    }

    await nextInTour();
  }

  function findNearestFreeCell(rows, cols, cells, occupiedSet, preferredR, preferredC) {
    let best = null;
    let bestDist = Infinity;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = `${r},${c}`;
        if (occupiedSet.has(key)) continue;
        if (cells[r][c] === "obstacle") continue;
        const dist = Math.abs(r - preferredR) + Math.abs(c - preferredC);
        if (dist < bestDist) {
          bestDist = dist;
          best = [r, c];
        }
      }
    }
    if (best) return best;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = `${r},${c}`;
        if (!occupiedSet.has(key)) return [r, c];
      }
    }
    return null;
  }

  function resizeGrid() {
    if (!state.scenario) return;
    clearError();
    const newRows = Math.floor(Number(els.gridRowsInput.value));
    const newCols = Math.floor(Number(els.gridColsInput.value));
    if (!Number.isFinite(newRows) || !Number.isFinite(newCols) || newRows < 2 || newCols < 2) {
      showError("Grid size must be at least 2×2.");
      return;
    }
    if (newRows > 30 || newCols > 30) {
      showError("Grid size cannot exceed 30×30 in the simulator UI.");
      return;
    }
    const grid = state.scenario.grid;
    const newCells = Array.from({ length: newRows }, (_, r) =>
      Array.from({ length: newCols }, (_, c) => {
        if (r < grid.rows && c < grid.cols) {
          const val = grid.cells[r][c];
          return val === "depot" || val === "pickup" ? "normal" : val;
        }
        return "normal";
      })
    );

    const occupied = new Set();
    const relocated = [];

    let [dr, dc] = grid.depot;
    if (dr >= newRows || dc >= newCols) {
      const spot = findNearestFreeCell(newRows, newCols, newCells, occupied, dr, dc);
      if (!spot) {
        showError("Not enough cells to fit depot and pickups.");
        return;
      }
      [dr, dc] = spot;
      relocated.push(`Depot S → (${dr},${dc})`);
    }
    occupied.add(`${dr},${dc}`);
    newCells[dr][dc] = "depot";

    const newPickups = {};
    for (const [pid, [pr, pc]] of Object.entries(grid.pickups)) {
      let nr = pr;
      let nc = pc;
      if (nr >= newRows || nc >= newCols || occupied.has(`${nr},${nc}`)) {
        const spot = findNearestFreeCell(newRows, newCols, newCells, occupied, pr, pc);
        if (!spot) {
          showError("Not enough cells to fit all pickups.");
          return;
        }
        [nr, nc] = spot;
        relocated.push(`Pickup ${pid} → (${nr},${nc})`);
      }
      occupied.add(`${nr},${nc}`);
      newCells[nr][nc] = "pickup";
      newPickups[pid] = [nr, nc];
    }

    grid.rows = newRows;
    grid.cols = newCols;
    grid.cells = newCells;
    grid.depot = [dr, dc];
    grid.pickups = newPickups;
    state.statusNote =
      relocated.length > 0
        ? `Resized to ${newRows}×${newCols} (relocated: ${relocated.join(", ")})`
        : `Resized grid to ${newRows}×${newCols}`;
    recompute();
  }

  function nextPickupId() {
    const pickups = state.scenario?.grid?.pickups || {};
    for (let code = 65; code <= 90; code++) {
      const ch = String.fromCharCode(code);
      if (ch === "S") continue;
      if (!Object.prototype.hasOwnProperty.call(pickups, ch)) {
        return ch;
      }
    }
    let idx = 1;
    while (Object.prototype.hasOwnProperty.call(pickups, `P${idx}`)) {
      idx += 1;
    }
    return `P${idx}`;
  }

  function canDropAt(kind, r, c, sourceId) {
    if (!state.scenario) return false;
    const grid = state.scenario.grid;
    if (r < 0 || r >= grid.rows || c < 0 || c >= grid.cols) return false;
    if (kind === "probe-start" || kind === "probe-goal") return true;
    if (kind === "depot") {
      return grid.cells[r][c] !== "pickup";
    }
    if (kind === "pickup" || kind === "new-pickup") {
      if (r === grid.depot[0] && c === grid.depot[1]) return false;
      for (const [otherId, [or, oc]] of Object.entries(grid.pickups)) {
        if (otherId !== sourceId && or === r && oc === c) {
          return false;
        }
      }
      return true;
    }
    return false;
  }

  function moveDepotTo(r, c) {
    if (!state.scenario) return false;
    clearError();
    setActiveDemoStep(null);
    const grid = state.scenario.grid;
    if (grid.depot[0] === r && grid.depot[1] === c) return true;
    if (grid.cells[r][c] === "pickup") {
      showError("Cannot place Depot S on an existing pickup cell.");
      return false;
    }
    const [oldR, oldC] = grid.depot;
    grid.cells[oldR][oldC] = "normal";
    grid.cells[r][c] = "depot";
    grid.depot = [r, c];
    state.statusNote = `Moved Depot S to (${r},${c})`;
    announceGrid(`Moved Depot S to row ${r}, column ${c}.`);
    recompute();
    return true;
  }

  function movePickupTo(pid, r, c) {
    if (!state.scenario || !pid) return false;
    clearError();
    setActiveDemoStep(null);
    const grid = state.scenario.grid;
    const existing = grid.pickups[pid];
    if (existing && existing[0] === r && existing[1] === c) return true;
    if (r === grid.depot[0] && c === grid.depot[1]) {
      showError("Cannot place a pickup on Depot S.");
      return false;
    }
    for (const [otherId, [or, oc]] of Object.entries(grid.pickups)) {
      if (otherId !== pid && or === r && oc === c) {
        showError(`Cell (${r},${c}) is already used by pickup ${otherId}.`);
        return false;
      }
    }
    if (existing) {
      grid.cells[existing[0]][existing[1]] = "normal";
    }
    grid.cells[r][c] = "pickup";
    grid.pickups[pid] = [r, c];
    state.statusNote = `Moved pickup ${pid} to (${r},${c})`;
    announceGrid(`Moved pickup ${pid} to row ${r}, column ${c}.`);
    populateMapControls();
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    recompute();
    return true;
  }

  function addPickupAt(r, c) {
    if (!state.scenario) return false;
    clearError();
    setActiveDemoStep(null);
    const grid = state.scenario.grid;
    if (r === grid.depot[0] && c === grid.depot[1]) {
      showError("Cannot place a pickup on Depot S.");
      return false;
    }
    for (const [otherId, [or, oc]] of Object.entries(grid.pickups)) {
      if (or === r && oc === c) {
        showError(`Cell (${r},${c}) is already used by pickup ${otherId}.`);
        return false;
      }
    }
    const pid = nextPickupId();
    grid.pickups[pid] = [r, c];
    grid.cells[r][c] = "pickup";
    state.statusNote = `Added pickup ${pid} at (${r},${c})`;
    announceGrid(`Added pickup ${pid} at row ${r}, column ${c}.`);
    populateMapControls();
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    recompute();
    return true;
  }

  function addPickupAtNearestFree() {
    if (!state.scenario) return false;
    clearError();
    const grid = state.scenario.grid;
    const occupied = new Set([
      `${grid.depot[0]},${grid.depot[1]}`,
      ...Object.values(grid.pickups).map(([pr, pc]) => `${pr},${pc}`),
    ]);
    const spot = findNearestFreeCell(grid.rows, grid.cols, grid.cells, occupied, 0, 0);
    if (!spot) {
      showError("No free cell available on the grid for a new pickup.");
      return false;
    }
    return addPickupAt(spot[0], spot[1]);
  }

  function deletePickupById(pid) {
    if (!state.scenario || !pid) return false;
    clearError();
    const grid = state.scenario.grid;
    if (!grid.pickups[pid]) return false;
    if (Object.keys(grid.pickups).length <= 1) {
      showError("Cannot delete the last remaining pickup location.");
      return false;
    }
    const usedBy = state.scenario.tasks.filter((t) => t.pickup_id === pid).map((t) => t.task_id);
    if (usedBy.length > 0) {
      showError(`Cannot delete pickup '${pid}': used by task(s) ${usedBy.join(", ")}.`);
      return false;
    }
    const [r, c] = grid.pickups[pid];
    grid.cells[r][c] = "normal";
    delete grid.pickups[pid];
    setActiveDemoStep(null);
    state.statusNote = `Deleted pickup ${pid}`;
    announceGrid(`Deleted pickup ${pid}.`);
    populateMapControls();
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    recompute();
    return true;
  }

  function updateDropPreview(cell, valid) {
    let preview = document.getElementById("grid-drop-preview");
    if (!cell || !state.scenario) {
      if (preview) preview.remove();
      return;
    }
    const grid = state.scenario.grid;
    const { cellSize, gap, pad } = gridGeometry(grid);
    const [r, c] = cell;
    const x = pad + c * (cellSize + gap);
    const y = pad + r * (cellSize + gap);
    if (!preview) {
      preview = document.createElementNS(SVG_NS, "rect");
      preview.setAttribute("id", "grid-drop-preview");
      preview.setAttribute("rx", "6");
      preview.setAttribute("fill", "none");
      preview.setAttribute("pointer-events", "none");
      els.gridSvg.appendChild(preview);
    }
    preview.setAttribute("x", String(x));
    preview.setAttribute("y", String(y));
    preview.setAttribute("width", String(cellSize));
    preview.setAttribute("height", String(cellSize));
    preview.setAttribute("stroke", valid ? "#1d5fd6" : "#c53030");
    preview.setAttribute("stroke-width", "3");
    if (valid) {
      preview.removeAttribute("stroke-dasharray");
    } else {
      preview.setAttribute("stroke-dasharray", "5 4");
    }
  }

  function createDragGhost(kind, pickupId) {
    const ghost = document.createElement("div");
    let variant = "drag-ghost-depot";
    let label = "S";
    if (kind === "depot") {
      variant = "drag-ghost-depot";
      label = "Depot S";
    } else if (kind === "pickup") {
      variant = "drag-ghost-pickup";
      label = `Pickup ${pickupId}`;
    } else if (kind === "new-pickup") {
      variant = "drag-ghost-pickup";
      label = `+ Pickup ${nextPickupId()}`;
    } else if (kind === "probe-start") {
      variant = "drag-ghost-start";
      label = "Probe start";
    } else if (kind === "probe-goal") {
      variant = "drag-ghost-goal";
      label = "Probe goal";
    }
    ghost.className = `drag-ghost ${variant}`;
    ghost.textContent = label;
    document.body.appendChild(ghost);
    return ghost;
  }

  function endDragSession() {
    const drag = state.drag;
    if (!drag) return;
    window.removeEventListener("pointermove", drag.onMove);
    window.removeEventListener("pointerup", drag.onUp);
    window.removeEventListener("pointercancel", drag.onCancel);
    window.removeEventListener("keydown", drag.onKeyDown);
    if (drag.ghost) {
      drag.ghost.remove();
    }
    if (drag.sourceEl) {
      drag.sourceEl.classList.remove("grid-cell-dragging");
      if (drag.sourceEl.dataset.row != null && drag.sourceEl.dataset.col != null) {
        const badgeEl = els.gridSvg.querySelector(
          `g[data-anchor-key="${drag.sourceEl.dataset.row},${drag.sourceEl.dataset.col}"]`
        );
        if (badgeEl) badgeEl.classList.remove("grid-cell-dragging");
      }
    }
    updateDropPreview(null, false);
    if (els.pickupDeleteZone) {
      els.pickupDeleteZone.hidden = true;
      els.pickupDeleteZone.classList.remove("is-over");
      els.pickupDeleteZone.textContent = "Drop here to delete pickup";
    }
    if (els.paletteHint) {
      els.paletteHint.hidden = false;
    }
    state.drag = null;
  }

  function endPaintSession(commit) {
    const paint = state.paint;
    if (!paint) return;
    window.removeEventListener("pointermove", paint.onMove);
    window.removeEventListener("pointerup", paint.onUp);
    window.removeEventListener("pointercancel", paint.onCancel);
    const count = paint.painted.size;
    const targetType = paint.targetType;
    const firstCell = paint.firstCell;
    state.paint = null;
    if (commit && count > 0) {
      state.statusNote =
        count === 1
          ? `Cell (${firstCell[0]},${firstCell[1]}) set to ${targetType}`
          : `Painted ${count} cells as ${targetType}`;
      recompute();
    }
  }

  function cancelActiveInteractions() {
    endDragSession();
    endPaintSession(false);
  }

  function beginDragSession(evt, { kind, pickupId = null, sourceEl = null, fromPalette = false }) {
    if (!state.scenario) return;
    if (evt.pointerType === "mouse" && evt.button !== 0) return;
    cancelActiveInteractions();
    state.keyboardGrab = null;
    evt.preventDefault();

    const drag = {
      kind,
      pickupId,
      sourceEl,
      fromPalette,
      startX: evt.clientX,
      startY: evt.clientY,
      lastX: evt.clientX,
      lastY: evt.clientY,
      active: false,
      ghost: null,
      onMove: null,
      onUp: null,
      onCancel: null,
      onKeyDown: null,
    };

    drag.onMove = (moveEvt) => {
      drag.lastX = moveEvt.clientX;
      drag.lastY = moveEvt.clientY;
      const dx = moveEvt.clientX - drag.startX;
      const dy = moveEvt.clientY - drag.startY;
      if (!drag.active) {
        if (Math.hypot(dx, dy) < 5) return;
        drag.active = true;
        drag.ghost = createDragGhost(drag.kind, drag.pickupId);
        if (drag.sourceEl) {
          drag.sourceEl.classList.add("grid-cell-dragging");
          if (drag.sourceEl.dataset.row != null && drag.sourceEl.dataset.col != null) {
            const badgeEl = els.gridSvg.querySelector(
              `g[data-anchor-key="${drag.sourceEl.dataset.row},${drag.sourceEl.dataset.col}"]`
            );
            if (badgeEl) badgeEl.classList.add("grid-cell-dragging");
          }
        }
        if (drag.kind === "pickup" && els.pickupDeleteZone) {
          els.pickupDeleteZone.textContent = `Drop here to delete Pickup ${drag.pickupId}`;
          els.pickupDeleteZone.hidden = false;
          if (els.paletteHint) els.paletteHint.hidden = true;
        }
      }

      if (drag.ghost) {
        drag.ghost.style.transform = `translate3d(${moveEvt.clientX + 12}px, ${moveEvt.clientY - 14}px, 0)`;
      }

      const overDelete =
        drag.kind === "pickup" &&
        isPointOverElement(moveEvt.clientX, moveEvt.clientY, els.pickupDeleteZone);
      if (els.pickupDeleteZone) {
        els.pickupDeleteZone.classList.toggle("is-over", overDelete);
      }
      if (overDelete) {
        updateDropPreview(null, false);
        return;
      }

      const cell = cellFromClientPoint(moveEvt.clientX, moveEvt.clientY);
      if (cell) {
        updateDropPreview(cell, canDropAt(drag.kind, cell[0], cell[1], drag.pickupId));
      } else {
        updateDropPreview(null, false);
      }
    };

    drag.onUp = (upEvt) => {
      const wasActive = drag.active;
      const kindNow = drag.kind;
      const pidNow = drag.pickupId;
      // Some mobile browsers report (0, 0) for pointerup coordinates on touch;
      // fall back to the final pointermove position so drop targets stay accurate.
      const upMissingCoords =
        upEvt.clientX === 0 && upEvt.clientY === 0 && (drag.lastX !== 0 || drag.lastY !== 0);
      const upX = upMissingCoords ? drag.lastX : upEvt.clientX;
      const upY = upMissingCoords ? drag.lastY : upEvt.clientY;
      const overDelete =
        wasActive &&
        kindNow === "pickup" &&
        isPointOverElement(upX, upY, els.pickupDeleteZone);
      const cell = wasActive ? cellFromClientPoint(upX, upY) : null;
      endDragSession();

      if (!wasActive) {
        if (drag.fromPalette) {
          if (kindNow === "new-pickup") {
            addPickupAtNearestFree();
          } else if (kindNow === "probe-start" || kindNow === "probe-goal") {
            state.probeMode = true;
            populateMapControls();
            recompute();
            const targetInput =
              kindNow === "probe-start" ? els.probeStartRow : els.probeGoalRow;
            if (targetInput) targetInput.focus();
          }
        }
        return;
      }

      if (overDelete) {
        deletePickupById(pidNow);
        return;
      }

      if (!cell) return;
      const [tr, tc] = cell;
      if (kindNow === "depot") {
        moveDepotTo(tr, tc);
      } else if (kindNow === "pickup") {
        movePickupTo(pidNow, tr, tc);
      } else if (kindNow === "new-pickup") {
        addPickupAt(tr, tc);
      } else if (kindNow === "probe-start") {
        state.probeMode = true;
        state.probeStart = [tr, tc];
        setActiveDemoStep(null);
        state.statusNote = `Probing (${state.probeStart[0]},${state.probeStart[1]}) → (${state.probeGoal[0]},${state.probeGoal[1]})`;
        populateMapControls();
        recompute();
      } else if (kindNow === "probe-goal") {
        state.probeMode = true;
        state.probeGoal = [tr, tc];
        setActiveDemoStep(null);
        state.statusNote = `Probing (${state.probeStart[0]},${state.probeStart[1]}) → (${state.probeGoal[0]},${state.probeGoal[1]})`;
        populateMapControls();
        recompute();
      }
    };

    drag.onCancel = () => {
      endDragSession();
    };

    drag.onKeyDown = (keyEvt) => {
      if (keyEvt.key === "Escape") {
        endDragSession();
      }
    };

    state.drag = drag;
    window.addEventListener("pointermove", drag.onMove);
    window.addEventListener("pointerup", drag.onUp);
    window.addEventListener("pointercancel", drag.onCancel);
    window.addEventListener("keydown", drag.onKeyDown);
  }

  function beginTerrainPaint(evt, r, c) {
    if (!state.scenario) return;
    if (evt.pointerType === "mouse" && evt.button !== 0) return;
    cancelActiveInteractions();
    state.keyboardGrab = null;
    clearError();
    setActiveDemoStep(null);
    evt.preventDefault();

    const grid = state.scenario.grid;
    const curType = grid.cells[r]?.[c];
    if (!curType || curType === "depot" || curType === "pickup") return;
    const cycle = { normal: "slow", slow: "obstacle", obstacle: "normal" };
    const targetType = cycle[curType] || "normal";

    grid.cells[r][c] = targetType;
    const painted = new Set([`${r},${c}`]);
    renderGrid();

    const paint = {
      targetType,
      painted,
      firstCell: [r, c],
      onMove: null,
      onUp: null,
      onCancel: null,
    };

    paint.onMove = (moveEvt) => {
      const cell = cellFromClientPoint(moveEvt.clientX, moveEvt.clientY);
      if (!cell) return;
      const [mr, mc] = cell;
      const key = `${mr},${mc}`;
      if (paint.painted.has(key)) return;
      const type = state.scenario.grid.cells[mr]?.[mc];
      if (!type || type === "depot" || type === "pickup") return;
      state.scenario.grid.cells[mr][mc] = paint.targetType;
      paint.painted.add(key);
      renderGrid();
    };

    paint.onUp = () => {
      endPaintSession(true);
    };

    paint.onCancel = () => {
      endPaintSession(true);
    };

    state.paint = paint;
    window.addEventListener("pointermove", paint.onMove);
    window.addEventListener("pointerup", paint.onUp);
    window.addEventListener("pointercancel", paint.onCancel);
  }

  function focusGridCell(r, c) {
    const el = els.gridSvg.querySelector(`g.grid-cell[data-row="${r}"][data-col="${c}"]`);
    if (el instanceof SVGElement) {
      el.focus();
    }
  }

  function handleGridKeyDown(evt) {
    if (!state.scenario) return;
    const cellEl =
      evt.target instanceof Element ? evt.target.closest("g.grid-cell[data-row][data-col]") : null;
    if (!cellEl) return;

    const r = Number(cellEl.dataset.row);
    const c = Number(cellEl.dataset.col);
    const grid = state.scenario.grid;

    if (evt.key === "ArrowUp" || evt.key === "ArrowDown" || evt.key === "ArrowLeft" || evt.key === "ArrowRight") {
      evt.preventDefault();
      const dr = evt.key === "ArrowUp" ? -1 : evt.key === "ArrowDown" ? 1 : 0;
      const dc = evt.key === "ArrowLeft" ? -1 : evt.key === "ArrowRight" ? 1 : 0;
      const nr = Math.max(0, Math.min(grid.rows - 1, r + dr));
      const nc = Math.max(0, Math.min(grid.cols - 1, c + dc));
      focusGridCell(nr, nc);
      return;
    }

    if (evt.key === "Escape") {
      if (state.keyboardGrab) {
        evt.preventDefault();
        state.keyboardGrab = null;
        renderGrid();
        focusGridCell(r, c);
        announceGrid("Move cancelled.");
      }
      return;
    }

    if (evt.key === "Delete" || evt.key === "Backspace") {
      if (cellEl.dataset.cellType === "pickup" && cellEl.dataset.pickupId) {
        evt.preventDefault();
        state.keyboardGrab = null;
        deletePickupById(cellEl.dataset.pickupId);
      }
      return;
    }

    if (evt.key !== "Enter" && evt.key !== " ") return;
    evt.preventDefault();

    if (state.keyboardGrab) {
      const grab = state.keyboardGrab;
      state.keyboardGrab = null;
      if (grab.kind === "depot") {
        moveDepotTo(r, c);
      } else if (grab.kind === "pickup") {
        movePickupTo(grab.pickupId, r, c);
      }
      return;
    }

    const type = grid.cells[r]?.[c];
    if (type === "depot") {
      state.keyboardGrab = { kind: "depot", pickupId: null, from: [r, c] };
      renderGrid();
      focusGridCell(r, c);
      announceGrid("Picked up Depot S. Use arrow keys to choose a cell, Enter to drop, or Escape to cancel.");
      return;
    }
    if (type === "pickup") {
      const pid = cellEl.dataset.pickupId;
      state.keyboardGrab = { kind: "pickup", pickupId: pid, from: [r, c] };
      renderGrid();
      focusGridCell(r, c);
      announceGrid(`Picked up Pickup ${pid}. Use arrow keys to choose a cell, Enter to drop, or Escape to cancel.`);
      return;
    }
    if (type) {
      clearError();
      setActiveDemoStep(null);
      const cycle = { normal: "slow", slow: "obstacle", obstacle: "normal" };
      grid.cells[r][c] = cycle[type] || "normal";
      state.statusNote = `Cell (${r},${c}) set to ${grid.cells[r][c]}`;
      recompute();
    }
  }

  function addRobot() {
    if (!state.scenario) return;
    clearError();
    let n = state.scenario.robots.length + 1;
    while (state.scenario.robots.some((r) => r.robot_id === `R${n}`)) {
      n += 1;
    }
    const robotId = `R${n}`;
    state.scenario.robots.push({
      robot_id: robotId,
      available_slots: state.scenario.slots.map((s) => s.slot_id),
    });
    state.statusNote = `Added robot ${robotId}`;
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    recompute();
  }

  function deleteRobot(robotId) {
    if (!state.scenario) return;
    clearError();
    if (state.scenario.robots.length <= 1) {
      showError("Cannot delete the last remaining robot.");
      return;
    }
    for (const task of state.scenario.tasks) {
      if (
        Array.isArray(task.eligible_robots) &&
        task.eligible_robots.length === 1 &&
        task.eligible_robots[0] === robotId
      ) {
        showError(`Cannot delete robot '${robotId}': Task ${task.task_id} exclusively requires it.`);
        return;
      }
    }
    state.scenario.robots = state.scenario.robots.filter((r) => r.robot_id !== robotId);
    state.scenario.tasks = state.scenario.tasks.map((task) => {
      if (Array.isArray(task.eligible_robots) && task.eligible_robots.includes(robotId)) {
        return {
          ...task,
          eligible_robots: task.eligible_robots.filter((rid) => rid !== robotId),
        };
      }
      return task;
    });
    state.statusNote = `Deleted robot ${robotId}`;
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    recompute();
  }

  function addSlot() {
    if (!state.scenario) return;
    clearError();
    const maxId = state.scenario.slots.reduce((m, s) => Math.max(m, s.slot_id), 0);
    const nextId = maxId + 1;
    state.scenario.slots.push({ slot_id: nextId, duration: 16 });
    for (const robot of state.scenario.robots) {
      robot.available_slots = [...robot.available_slots, nextId].sort((a, b) => a - b);
    }
    state.statusNote = `Added Slot ${nextId} (16 min)`;
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    recompute();
  }

  function deleteSlot(slotId) {
    if (!state.scenario) return;
    clearError();
    if (state.scenario.slots.length <= 1) {
      showError("Cannot delete the last remaining time slot.");
      return;
    }
    for (const task of state.scenario.tasks) {
      if (task.exact_slot === slotId) {
        showError(`Cannot delete Slot ${slotId}: required by Task ${task.task_id} (exact slot).`);
        return;
      }
      if (task.deadline_slot === slotId) {
        showError(`Cannot delete Slot ${slotId}: referenced by Task ${task.task_id} (deadline).`);
        return;
      }
    }
    state.scenario.slots = state.scenario.slots.filter((s) => s.slot_id !== slotId);
    for (const robot of state.scenario.robots) {
      robot.available_slots = robot.available_slots.filter((sid) => sid !== slotId);
    }
    state.statusNote = `Deleted Slot ${slotId}`;
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    recompute();
  }

  async function saveCurrentScenario() {
    if (!state.scenario) return;
    clearError();
    const meta = currentScenarioMeta();
    if (meta.readonly) {
      await saveScenarioAs();
      return;
    }
    try {
      await apiJson(`/api/scenarios/${encodeURIComponent(meta.name)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: state.scenario }),
      });
      state.statusNote = `Saved custom scenario '${meta.name}'`;
      await refreshScenarioList(meta.name);
      renderScenarioStatus();
    } catch (err) {
      showError(err.message || "Failed to save scenario.");
    }
  }

  async function saveScenarioAs() {
    if (!state.scenario) return;
    clearError();
    const suggested = `${state.scenarioName}_custom`;
    const raw = window.prompt("Save custom scenario as (letters, digits, '_' or '-'):", suggested);
    if (!raw) return;
    const name = raw.trim();
    try {
      const saved = await apiJson(`/api/scenarios/${encodeURIComponent(name)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: { ...state.scenario, name } }),
      });
      state.scenarioName = saved.name;
      state.scenario = saved.scenario;
      state.statusNote = `Saved as '${saved.name}'`;
      await refreshScenarioList(saved.name);
      syncUrl();
      renderScenarioStatus();
    } catch (err) {
      showError(err.message || "Failed to save custom scenario.");
    }
  }

  async function deleteCurrentScenario() {
    clearError();
    const meta = currentScenarioMeta();
    if (meta.readonly) {
      showError("Built-in scenarios are read-only and cannot be deleted.");
      return;
    }
    try {
      await apiJson(`/api/scenarios/${encodeURIComponent(meta.name)}`, { method: "DELETE" });
      await refreshScenarioList("course_example");
      const fallback = state.scenarioItems[0]?.name || "course_example";
      await loadScenarioByName(fallback, null, { note: `Deleted '${meta.name}'` });
    } catch (err) {
      showError(err.message || "Failed to delete custom scenario.");
    }
  }

  function exportScenarioJson() {
    if (!state.scenario) return;
    const blob = new Blob([JSON.stringify(state.scenario, null, 2) + "\n"], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.scenario.name || "scenario"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importScenarioFile(file) {
    if (!file) return;
    clearError();
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const prev = state.scenario;
      state.scenario = parsed;
      const ok = await recompute();
      if (!ok) {
        state.scenario = prev;
        return;
      }
      state.statusNote = `Imported '${parsed.name || file.name}' (click Save As to persist)`;
      populateMapControls();
      populateTaskSelect();
      populateTaskEditor(state.taskId);
      renderScenarioStatus();
    } catch (err) {
      showError(`Invalid JSON file: ${err.message}`);
    }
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
        showError(`Failed to compare search algorithms: ${err.message}`);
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
    const pathAlgo = effectiveSchedulerAlgorithm();
    const controller = startController("compareCsp");
    try {
      const data = await apiJson("/api/compare-csp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          scenario: state.scenario,
          path_algorithm: pathAlgo,
          timeout_seconds: state.timeoutSeconds,
        }),
      });
      if (state.controllers.compareCsp !== controller) return;
      if (els.cspCompareHeading) {
        const algoLabel = pathAlgo === "astar" ? "A*" : pathAlgo.toUpperCase();
        els.cspCompareHeading.textContent = `CSP solver comparison (${algoLabel} round trips)`;
      }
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
        showError(`Failed to compare CSP solvers: ${err.message}`);
      }
    } finally {
      if (state.controllers.compareCsp === controller) {
        state.controllers.compareCsp = null;
      }
    }
  }

  function wireEvents() {
    // Mobile Safari ignores touch-action on SVG descendants; explicitly block
    // page scrolling while a touch drag or terrain-paint gesture is active.
    const preventTouchScrollDuringInteraction = (evt) => {
      if (!state.drag && !state.paint) return;
      if (evt.cancelable) evt.preventDefault();
    };
    window.addEventListener("touchmove", preventTouchScrollDuringInteraction, { passive: false });

    els.scenarioSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      loadScenarioByName(els.scenarioSelect.value);
    });
    els.recomputeBtn.addEventListener("click", () => {
      state.statusNote = "";
      recompute();
    });
    els.saveScenarioBtn.addEventListener("click", saveCurrentScenario);
    els.saveAsBtn.addEventListener("click", saveScenarioAs);
    els.deleteScenarioBtn.addEventListener("click", deleteCurrentScenario);
    els.exportJsonBtn.addEventListener("click", exportScenarioJson);
    els.importJsonBtn.addEventListener("click", () => els.importJsonInput.click());
    els.importJsonInput.addEventListener("change", () => {
      const file = els.importJsonInput.files?.[0];
      els.importJsonInput.value = "";
      if (file) importScenarioFile(file);
    });
    els.dismissErrorBtn.addEventListener("click", clearError);

    els.algoSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      state.algorithm = els.algoSelect.value;
      recompute();
    });
    els.useSelectedAlgoToggle.addEventListener("change", () => {
      state.useSelectedAlgoForScheduler = els.useSelectedAlgoToggle.checked;
      recompute();
    });
    els.taskSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.probeMode = false;
      state.statusNote = "";
      state.taskId = els.taskSelect.value;
      populateTaskEditor(state.taskId);
      recompute();
    });
    els.solverSelect.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      state.solver = els.solverSelect.value;
      recompute();
    });
    els.timeoutInput.addEventListener("input", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      scheduleDebouncedRecompute();
    });
    els.timeoutInput.addEventListener("change", () => {
      setActiveDemoStep(null);
      state.statusNote = "";
      recompute();
    });

    els.resizeGridBtn.addEventListener("click", resizeGrid);
    const handleCostEdit = (isLive) => {
      if (!state.scenario) return;
      const normalVal = Math.floor(Number(els.normalCostInput.value));
      const slowVal = Math.floor(Number(els.slowCostInput.value));
      if (!Number.isFinite(normalVal) || normalVal < 1 || !Number.isFinite(slowVal) || slowVal < 1) {
        return;
      }
      state.scenario.grid.normal_cost = normalVal;
      state.scenario.grid.slow_cost = slowVal;
      state.statusNote = `Move costs: normal=${normalVal}, slow=${slowVal}`;
      if (isLive) scheduleDebouncedRecompute();
      else recompute();
    };
    els.normalCostInput.addEventListener("input", () => handleCostEdit(true));
    els.normalCostInput.addEventListener("change", () => handleCostEdit(false));
    els.slowCostInput.addEventListener("input", () => handleCostEdit(true));
    els.slowCostInput.addEventListener("change", () => handleCostEdit(false));

    els.gridPalette.addEventListener("pointerdown", (evt) => {
      const chip =
        evt.target instanceof Element ? evt.target.closest("button.palette-chip[data-drag-kind]") : null;
      if (!chip) return;
      beginDragSession(evt, {
        kind: chip.dataset.dragKind,
        fromPalette: true,
      });
    });

    els.gridPalette.addEventListener("keydown", (evt) => {
      if (evt.key !== "Enter" && evt.key !== " ") return;
      const chip =
        evt.target instanceof Element ? evt.target.closest("button.palette-chip[data-drag-kind]") : null;
      if (!chip) return;
      evt.preventDefault();
      const kind = chip.dataset.dragKind;
      if (kind === "new-pickup") {
        addPickupAtNearestFree();
      } else if (kind === "probe-start" || kind === "probe-goal") {
        state.probeMode = true;
        populateMapControls();
        recompute();
        const targetInput = kind === "probe-start" ? els.probeStartRow : els.probeGoalRow;
        if (targetInput) targetInput.focus();
      }
    });

    els.probeRunBtn.addEventListener("click", () => {
      state.probeMode = true;
      state.probeStart = [
        Math.max(0, Math.floor(Number(els.probeStartRow.value) || 0)),
        Math.max(0, Math.floor(Number(els.probeStartCol.value) || 0)),
      ];
      state.probeGoal = [
        Math.max(0, Math.floor(Number(els.probeGoalRow.value) || 0)),
        Math.max(0, Math.floor(Number(els.probeGoalCol.value) || 0)),
      ];
      recompute();
    });
    els.probeSameBtn.addEventListener("click", () => {
      if (!state.scenario) return;
      state.probeMode = true;
      state.probeStart = [...state.scenario.grid.depot];
      state.probeGoal = [...state.scenario.grid.depot];
      populateMapControls();
      state.statusNote = "Testing start == goal at depot";
      recompute();
    });
    els.probeExitBtn.addEventListener("click", () => {
      state.probeMode = false;
      state.statusNote = "";
      populateMapControls();
      recompute();
    });

    els.addRobotBtn.addEventListener("click", addRobot);
    els.addSlotBtn.addEventListener("click", addSlot);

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
      populateTaskEditor(state.taskEditorOriginalId || state.taskId);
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
      populateTaskEditor(state.taskEditorOriginalId || state.taskId);
      await recompute();
    });

    els.gridSvg.addEventListener("pointerdown", (evt) => {
      if (!(evt.target instanceof Element)) return;
      const probePin = evt.target.closest("g.probe-pin[data-drag-kind]");
      if (probePin) {
        beginDragSession(evt, {
          kind: probePin.dataset.dragKind,
          sourceEl: probePin,
        });
        return;
      }
      const cellEl = evt.target.closest("g.grid-cell[data-row][data-col]");
      if (!cellEl) return;
      const cellType = cellEl.dataset.cellType;
      if (cellType === "depot") {
        beginDragSession(evt, {
          kind: "depot",
          sourceEl: cellEl,
        });
      } else if (cellType === "pickup") {
        beginDragSession(evt, {
          kind: "pickup",
          pickupId: cellEl.dataset.pickupId || null,
          sourceEl: cellEl,
        });
      } else {
        beginTerrainPaint(evt, Number(cellEl.dataset.row), Number(cellEl.dataset.col));
      }
    });

    els.gridSvg.addEventListener("keydown", handleGridKeyDown);

    const handleSlotDurationInput = (evt, isLive) => {
      if (!state.scenario || !(evt.target instanceof HTMLInputElement)) return;
      if (!evt.target.classList.contains("slot-duration-input")) return;
      const slotId = Number(evt.target.dataset.slotId);
      const slot = state.scenario.slots.find((s) => s.slot_id === slotId);
      if (!slot) return;
      const parsed = Math.floor(Number(evt.target.value));
      if (!Number.isFinite(parsed) || parsed < 1) {
        if (!isLive) {
          slot.duration = 1;
          evt.target.value = "1";
          recompute();
        }
        return;
      }
      slot.duration = parsed;
      populateTaskEditor(state.taskEditorOriginalId || state.taskId);
      if (isLive) scheduleDebouncedRecompute();
      else recompute();
    };
    els.timetableContainer.addEventListener("input", (evt) => handleSlotDurationInput(evt, true));
    els.timetableContainer.addEventListener("change", (evt) => handleSlotDurationInput(evt, false));

    els.timetableContainer.addEventListener("click", async (evt) => {
      if (!state.scenario || !(evt.target instanceof Element)) return;

      const delRobotBtn = evt.target.closest("button.robot-delete-btn[data-robot-id]");
      if (delRobotBtn) {
        deleteRobot(delRobotBtn.dataset.robotId);
        return;
      }

      const delSlotBtn = evt.target.closest("button.slot-delete-btn[data-slot-id]");
      if (delSlotBtn) {
        deleteSlot(Number(delSlotBtn.dataset.slotId));
        return;
      }

      const taskBtn = evt.target.closest("button.task-card[data-task-id]");
      if (taskBtn) {
        const taskId = taskBtn.dataset.taskId;
        if (!taskId) return;
        state.probeMode = false;
        state.taskId = taskId;
        els.taskSelect.value = taskId;
        populateTaskEditor(taskId);
        const ok = await recompute();
        if (ok) {
          animateCurrentRoute(null, badgeLabelForTask(taskId));
        }
        return;
      }

      const toggleBtn = evt.target.closest("button.slot-avail-toggle[data-robot-id][data-slot-id]");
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
        state.statusNote = `${robotId} Slot ${slotId}: ${robot.available_slots.includes(slotId) ? "available" : "unavailable"}`;
        recompute();
      }
    });

    window.addEventListener("pagehide", () => {
      cancelActiveInteractions();
      stopAnimation();
      abortAllRequests();
    });
  }

  async function init() {
    wireEvents();
    const params = new URLSearchParams(window.location.search);
    await refreshScenarioList();

    const availableNames = state.scenarioItems.map((i) => i.name);
    const qScenario = params.get("scenario");
    const defaultName =
      qScenario && availableNames.includes(qScenario)
        ? qScenario
        : availableNames.includes("course_example")
          ? "course_example"
          : availableNames[0];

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
    showError(`Failed to initialize Robert UI: ${err.message}`);
  });
})();
