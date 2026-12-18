import { animateCurrentRoute, badgeLabelForTask, stopAnimation } from "./modules/animation.js";
import { populateMapControls } from "./modules/grid.js";
import {
  addPickupAtNearestFree,
  addRobot,
  addSlot,
  beginDragSession,
  beginTerrainPaint,
  cancelActiveInteractions,
  deleteRobot,
  deleteSlot,
  handleGridKeyDown,
  resizeGrid,
} from "./modules/interactions.js";
import {
  deleteCurrentScenario,
  exportScenarioJson,
  importScenarioFile,
  loadScenarioByName,
  refreshScenarioList,
  saveCurrentScenario,
  saveScenarioAs,
} from "./modules/persistence.js";
import {
  mutateScenarioWithRollback,
  recompute,
  recomputeIfChanged,
  recomputeRouteOnly,
  scheduleDebouncedRecompute,
} from "./modules/recompute.js";
import {
  renderScenarioStatus,
  showCspComparison,
  showSearchComparison,
} from "./modules/renderers.js";
import {
  abortAllRequests,
  clearError,
  els,
  setActiveDemoStep,
  showError,
  state,
} from "./modules/state.js";
import {
  deleteTaskEditorTask,
  populateTaskEditor,
  saveTaskEditor,
} from "./modules/task-editor.js";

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
    const ok = await recomputeRouteOnly({ preserveTour: true });
    if (ok !== true || runId !== state.tourRunId) return;
    animateCurrentRoute(() => {
      if (runId === state.tourRunId && state.tourQueue.length > 0) {
        nextInTour();
      }
    }, item.badge);
  }

  await nextInTour();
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
    if (state.useSelectedAlgoForScheduler) {
      recompute();
    } else {
      recomputeRouteOnly();
    }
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
    recomputeRouteOnly();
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
    recomputeIfChanged();
  });

  els.resizeGridBtn.addEventListener("click", resizeGrid);
  const handleCostEdit = (isLive) => {
    if (!state.scenario) return;
    const normalVal = Math.floor(Number(els.normalCostInput.value));
    const slowVal = Math.floor(Number(els.slowCostInput.value));
    if (
      !Number.isFinite(normalVal) ||
      normalVal < 1 ||
      !Number.isFinite(slowVal) ||
      slowVal < 1
    ) {
      return;
    }
    state.scenario.grid.normal_cost = normalVal;
    state.scenario.grid.slow_cost = slowVal;
    state.statusNote = `Move costs: normal=${normalVal}, slow=${slowVal}`;
    if (isLive) scheduleDebouncedRecompute();
    else recomputeIfChanged();
  };
  els.normalCostInput.addEventListener("input", () => handleCostEdit(true));
  els.normalCostInput.addEventListener("change", () => handleCostEdit(false));
  els.slowCostInput.addEventListener("input", () => handleCostEdit(true));
  els.slowCostInput.addEventListener("change", () => handleCostEdit(false));

  els.gridPalette.addEventListener("pointerdown", (evt) => {
    const chip =
      evt.target instanceof Element
        ? evt.target.closest("button.palette-chip[data-drag-kind]")
        : null;
    if (!chip) return;
    beginDragSession(evt, {
      kind: chip.dataset.dragKind,
      fromPalette: true,
    });
  });

  els.gridPalette.addEventListener("keydown", (evt) => {
    if (evt.key !== "Enter" && evt.key !== " ") return;
    const chip =
      evt.target instanceof Element
        ? evt.target.closest("button.palette-chip[data-drag-kind]")
        : null;
    if (!chip) return;
    evt.preventDefault();
    const kind = chip.dataset.dragKind;
    if (kind === "new-pickup") {
      addPickupAtNearestFree();
    } else if (kind === "probe-start" || kind === "probe-goal") {
      state.probeMode = true;
      populateMapControls();
      recomputeRouteOnly();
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
    recomputeRouteOnly();
  });
  els.probeSameBtn.addEventListener("click", () => {
    if (!state.scenario) return;
    state.probeMode = true;
    state.probeStart = [...state.scenario.grid.depot];
    state.probeGoal = [...state.scenario.grid.depot];
    populateMapControls();
    state.statusNote = "Testing start == goal at depot";
    recomputeRouteOnly();
  });
  els.probeExitBtn.addEventListener("click", () => {
    state.probeMode = false;
    state.statusNote = "";
    populateMapControls();
    recomputeRouteOnly();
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
    await mutateScenarioWithRollback(
      () => {
        state.statusNote = "Slot 1 set to 15 min";
        const slot1 = state.scenario.slots.find((s) => s.slot_id === 1);
        if (slot1) slot1.duration = 15;
        return true;
      },
      {
        afterChange: () => populateTaskEditor(state.taskEditorOriginalId || state.taskId),
        onRollback: () => populateTaskEditor(state.taskEditorOriginalId || state.taskId),
      }
    );
  });

  els.demoStep4.addEventListener("click", async () => {
    if (!state.scenario) return;
    setActiveDemoStep(4);
    await mutateScenarioWithRollback(
      () => {
        state.statusNote = "Slot 1 restored to 16 min & aisle toggled";
        const slot1 = state.scenario.slots.find((s) => s.slot_id === 1);
        if (slot1) slot1.duration = 16;
        const cur = state.scenario.grid.cells[2]?.[2];
        if (cur && cur !== "depot" && cur !== "pickup") {
          state.scenario.grid.cells[2][2] = cur === "obstacle" ? "normal" : "obstacle";
        }
        return true;
      },
      {
        afterChange: () => populateTaskEditor(state.taskEditorOriginalId || state.taskId),
        onRollback: () => populateTaskEditor(state.taskEditorOriginalId || state.taskId),
      }
    );
  });

  els.gridSvg.addEventListener("pointerdown", (evt) => {
    if (!(evt.target instanceof Element)) return;
    const probePin = evt.target.closest("g.probe-pin[data-drag-kind]");
    if (probePin) {
      beginDragSession(evt, {
        kind: probePin.dataset.dragKind,
        sourcePinKind: probePin.dataset.dragKind,
      });
      return;
    }
    const cellEl = evt.target.closest("g.grid-cell[data-row][data-col]");
    if (!cellEl) return;
    const row = Number(cellEl.dataset.row);
    const col = Number(cellEl.dataset.col);
    const cellType = cellEl.dataset.cellType;
    if (cellType === "depot") {
      beginDragSession(evt, {
        kind: "depot",
        sourceCoord: [row, col],
      });
    } else if (cellType === "pickup") {
      beginDragSession(evt, {
        kind: "pickup",
        pickupId: cellEl.dataset.pickupId || null,
        sourceCoord: [row, col],
      });
    } else {
      beginTerrainPaint(evt, row, col);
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
        recomputeIfChanged();
      }
      return;
    }
    slot.duration = parsed;
    populateTaskEditor(state.taskEditorOriginalId || state.taskId);
    if (isLive) scheduleDebouncedRecompute();
    else recomputeIfChanged();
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
      const ok = await recomputeRouteOnly();
      if (ok === true) {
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
      mutateScenarioWithRollback(() => {
        if (robot.available_slots.includes(slotId)) {
          robot.available_slots = robot.available_slots.filter((id) => id !== slotId);
        } else {
          robot.available_slots = [...robot.available_slots, slotId].sort((a, b) => a - b);
        }
        state.statusNote = `${robotId} Slot ${slotId}: ${robot.available_slots.includes(slotId) ? "available" : "unavailable"}`;
        return true;
      });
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
