import {
  announceGrid,
  canDropAt,
  cellFromClientPoint,
  findNearestFreeCell,
  focusGridCell,
  isPointOverElement,
  nextPickupId,
  populateMapControls,
  renderGrid,
  setDragSourceVisual,
  updateDropPreview,
} from "./grid.js";
import { mutateScenarioWithRollback, recompute, recomputeRouteOnly } from "./recompute.js";
import { clearError, cloneValue, els, setActiveDemoStep, showError, state } from "./state.js";
import { populateTaskEditor } from "./task-editor.js";

function refreshEditorControls() {
  populateMapControls();
  populateTaskEditor(state.taskEditorOriginalId || state.taskId);
}

export function resizeGrid() {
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

  mutateScenarioWithRollback(
    () => {
      grid.rows = newRows;
      grid.cols = newCols;
      grid.cells = newCells;
      grid.depot = [dr, dc];
      grid.pickups = newPickups;
      state.statusNote =
        relocated.length > 0
          ? `Resized to ${newRows}×${newCols} (relocated: ${relocated.join(", ")})`
          : `Resized grid to ${newRows}×${newCols}`;
      return true;
    },
    { onRollback: refreshEditorControls }
  );
}

export function moveDepotTo(r, c) {
  if (!state.scenario) return false;
  clearError();
  setActiveDemoStep(null);
  const grid = state.scenario.grid;
  if (grid.depot[0] === r && grid.depot[1] === c) return true;
  if (grid.cells[r][c] === "pickup") {
    showError("Cannot place Depot S on an existing pickup cell.");
    return false;
  }
  mutateScenarioWithRollback(() => {
    const [oldR, oldC] = grid.depot;
    grid.cells[oldR][oldC] = "normal";
    grid.cells[r][c] = "depot";
    grid.depot = [r, c];
    state.statusNote = `Moved Depot S to (${r},${c})`;
    announceGrid(`Moved Depot S to row ${r}, column ${c}.`);
    return true;
  });
  return true;
}

export function movePickupTo(pid, r, c) {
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
  mutateScenarioWithRollback(
    () => {
      if (existing) {
        grid.cells[existing[0]][existing[1]] = "normal";
      }
      grid.cells[r][c] = "pickup";
      grid.pickups[pid] = [r, c];
      state.statusNote = `Moved pickup ${pid} to (${r},${c})`;
      announceGrid(`Moved pickup ${pid} to row ${r}, column ${c}.`);
      return true;
    },
    { afterChange: refreshEditorControls, onRollback: refreshEditorControls }
  );
  return true;
}

export function addPickupAt(r, c) {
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
  mutateScenarioWithRollback(
    () => {
      grid.pickups[pid] = [r, c];
      grid.cells[r][c] = "pickup";
      state.statusNote = `Added pickup ${pid} at (${r},${c})`;
      announceGrid(`Added pickup ${pid} at row ${r}, column ${c}.`);
      return true;
    },
    { afterChange: refreshEditorControls, onRollback: refreshEditorControls }
  );
  return true;
}

export function addPickupAtNearestFree() {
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

export function deletePickupById(pid) {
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
  mutateScenarioWithRollback(
    () => {
      const [r, c] = grid.pickups[pid];
      grid.cells[r][c] = "normal";
      delete grid.pickups[pid];
      setActiveDemoStep(null);
      state.statusNote = `Deleted pickup ${pid}`;
      announceGrid(`Deleted pickup ${pid}.`);
      return true;
    },
    { afterChange: refreshEditorControls, onRollback: refreshEditorControls }
  );
  return true;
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

export function endDragSession() {
  const drag = state.drag;
  if (!drag) return;
  window.removeEventListener("pointermove", drag.onMove);
  window.removeEventListener("pointerup", drag.onUp);
  window.removeEventListener("pointercancel", drag.onCancel);
  window.removeEventListener("keydown", drag.onKeyDown);
  if (drag.ghost) {
    drag.ghost.remove();
    drag.ghost = null;
  }
  setDragSourceVisual(drag, false);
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

export async function endPaintSession(commit) {
  const paint = state.paint;
  if (!paint) return;
  window.removeEventListener("pointermove", paint.onMove);
  window.removeEventListener("pointerup", paint.onUp);
  window.removeEventListener("pointercancel", paint.onCancel);
  const count = paint.painted.size;
  const targetType = paint.targetType;
  const firstCell = paint.firstCell;
  const snapshot = paint.snapshot;
  const prevNote = paint.prevNote;
  state.paint = null;
  if (!commit) {
    if (snapshot && state.scenario) {
      state.scenario = snapshot;
      state.statusNote = prevNote;
      renderGrid();
    }
    return;
  }
  if (count > 0) {
    state.statusNote =
      count === 1
        ? `Cell (${firstCell[0]},${firstCell[1]}) set to ${targetType}`
        : `Painted ${count} cells as ${targetType}`;
    const ok = await recompute();
    if (ok === false && snapshot) {
      state.scenario = snapshot;
      state.statusNote = prevNote;
      renderGrid();
    }
  }
}

export function cancelActiveInteractions() {
  endDragSession();
  endPaintSession(false);
}

export function beginDragSession(
  evt,
  { kind, pickupId = null, sourceCoord = null, sourcePinKind = null, fromPalette = false }
) {
  if (!state.scenario) return;
  if (evt.pointerType === "mouse" && evt.button !== 0) return;
  cancelActiveInteractions();
  state.keyboardGrab = null;
  evt.preventDefault();

  const drag = {
    kind,
    pickupId,
    sourceCoord,
    sourcePinKind,
    fromPalette,
    startX: evt.clientX,
    startY: evt.clientY,
    lastX: evt.clientX,
    lastY: evt.clientY,
    active: false,
    previewCell: null,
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
      setDragSourceVisual(drag, true);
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
      drag.previewCell = null;
      updateDropPreview(null, false);
      return;
    }

    const cell = cellFromClientPoint(moveEvt.clientX, moveEvt.clientY);
    drag.previewCell = cell;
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
          recomputeRouteOnly();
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
      recomputeRouteOnly();
    } else if (kindNow === "probe-goal") {
      state.probeMode = true;
      state.probeGoal = [tr, tc];
      setActiveDemoStep(null);
      state.statusNote = `Probing (${state.probeStart[0]},${state.probeStart[1]}) → (${state.probeGoal[0]},${state.probeGoal[1]})`;
      populateMapControls();
      recomputeRouteOnly();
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

export function beginTerrainPaint(evt, r, c) {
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

  const snapshot = cloneValue(state.scenario);
  const prevNote = state.statusNote;
  grid.cells[r][c] = targetType;
  const painted = new Set([`${r},${c}`]);
  renderGrid();

  const paint = {
    targetType,
    painted,
    firstCell: [r, c],
    snapshot,
    prevNote,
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

export function handleGridKeyDown(evt) {
  if (!state.scenario) return;
  const cellEl =
    evt.target instanceof Element ? evt.target.closest("g.grid-cell[data-row][data-col]") : null;
  if (!cellEl) return;

  const r = Number(cellEl.dataset.row);
  const c = Number(cellEl.dataset.col);
  const grid = state.scenario.grid;

  if (
    evt.key === "ArrowUp" ||
    evt.key === "ArrowDown" ||
    evt.key === "ArrowLeft" ||
    evt.key === "ArrowRight"
  ) {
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
    announceGrid(
      "Picked up Depot S. Use arrow keys to choose a cell, Enter to drop, or Escape to cancel."
    );
    return;
  }
  if (type === "pickup") {
    const pid = cellEl.dataset.pickupId;
    state.keyboardGrab = { kind: "pickup", pickupId: pid, from: [r, c] };
    renderGrid();
    focusGridCell(r, c);
    announceGrid(
      `Picked up Pickup ${pid}. Use arrow keys to choose a cell, Enter to drop, or Escape to cancel.`
    );
    return;
  }
  if (type) {
    clearError();
    setActiveDemoStep(null);
    mutateScenarioWithRollback(() => {
      const cycle = { normal: "slow", slow: "obstacle", obstacle: "normal" };
      grid.cells[r][c] = cycle[type] || "normal";
      state.statusNote = `Cell (${r},${c}) set to ${grid.cells[r][c]}`;
      return true;
    });
  }
}

export function addRobot() {
  if (!state.scenario) return;
  clearError();
  let n = state.scenario.robots.length + 1;
  while (state.scenario.robots.some((r) => r.robot_id === `R${n}`)) {
    n += 1;
  }
  const robotId = `R${n}`;
  mutateScenarioWithRollback(
    () => {
      state.scenario.robots.push({
        robot_id: robotId,
        available_slots: state.scenario.slots.map((s) => s.slot_id),
      });
      state.statusNote = `Added robot ${robotId}`;
      return true;
    },
    { afterChange: refreshEditorControls, onRollback: refreshEditorControls }
  );
}

export function deleteRobot(robotId) {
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
      showError(
        `Cannot delete robot '${robotId}': Task ${task.task_id} exclusively requires it.`
      );
      return;
    }
  }
  mutateScenarioWithRollback(
    () => {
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
      return true;
    },
    { afterChange: refreshEditorControls, onRollback: refreshEditorControls }
  );
}

export function addSlot() {
  if (!state.scenario) return;
  clearError();
  const maxId = state.scenario.slots.reduce((m, s) => Math.max(m, s.slot_id), 0);
  const nextId = maxId + 1;
  mutateScenarioWithRollback(
    () => {
      state.scenario.slots.push({ slot_id: nextId, duration: 16 });
      for (const robot of state.scenario.robots) {
        robot.available_slots = [...robot.available_slots, nextId].sort((a, b) => a - b);
      }
      state.statusNote = `Added Slot ${nextId} (16 min)`;
      return true;
    },
    { afterChange: refreshEditorControls, onRollback: refreshEditorControls }
  );
}

export function deleteSlot(slotId) {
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
  mutateScenarioWithRollback(
    () => {
      state.scenario.slots = state.scenario.slots.filter((s) => s.slot_id !== slotId);
      for (const robot of state.scenario.robots) {
        robot.available_slots = robot.available_slots.filter((sid) => sid !== slotId);
      }
      state.statusNote = `Deleted Slot ${slotId}`;
      return true;
    },
    { afterChange: refreshEditorControls, onRollback: refreshEditorControls }
  );
}
