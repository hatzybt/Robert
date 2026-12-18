export const SVG_NS = "http://www.w3.org/2000/svg";
export const fmtInt = new Intl.NumberFormat();
export const fmtMs = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});

export const state = {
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
  lastSubmittedKey: "",
  lastSimulatedKey: "",
  controllers: {
    load: null,
    recompute: null,
    compareSearch: null,
    compareCsp: null,
  },
};

export const els = {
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

export function cloneValue(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

export function showError(message) {
  if (!els.errorBanner || !els.errorBannerMsg) return;
  els.errorBannerMsg.textContent = String(message || "An error occurred.");
  els.errorBanner.hidden = false;
}

export function clearError() {
  if (!els.errorBanner || !els.errorBannerMsg) return;
  els.errorBannerMsg.textContent = "";
  els.errorBanner.hidden = true;
}

export function clearDebounceTimer() {
  if (state.debounceTimer !== null) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
  }
}

export function syncUrl() {
  const params = new URLSearchParams(window.location.search);
  if (state.scenarioName) params.set("scenario", state.scenarioName);
  params.set("algo", state.algorithm);
  if (state.taskId) params.set("task", state.taskId);
  params.set("solver", state.solver);
  const nextUrl = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState(null, "", nextUrl);
}

export function startController(key) {
  if (state.controllers[key]) {
    state.controllers[key].abort();
  }
  const controller = new AbortController();
  state.controllers[key] = controller;
  return controller;
}

export function abortAllRequests() {
  clearDebounceTimer();
  for (const key of Object.keys(state.controllers)) {
    if (state.controllers[key]) {
      state.controllers[key].abort();
      state.controllers[key] = null;
    }
  }
}

export function isAbortError(err) {
  return Boolean(err && err.name === "AbortError");
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function parseTimeoutSeconds() {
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

export function setActiveDemoStep(stepNum) {
  state.activeDemoStep = stepNum;
  const buttons = [els.demoStep1, els.demoStep2, els.demoStep3, els.demoStep4];
  buttons.forEach((btn, idx) => {
    if (btn) {
      btn.setAttribute("aria-pressed", String(stepNum === idx + 1));
    }
  });
}

export function effectiveSchedulerAlgorithm() {
  return state.useSelectedAlgoForScheduler ? state.algorithm : "astar";
}

export function renderSchedulerAlgoBadge() {
  if (!els.schedulerAlgoBadge) return;
  const schedAlgo = effectiveSchedulerAlgorithm().toUpperCase();
  els.schedulerAlgoBadge.textContent = `Scheduler routing: ${schedAlgo === "ASTAR" ? "A*" : schedAlgo}`;
}
