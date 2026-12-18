import { apiJson } from "./api.js";
import { populateMapControls, renderGrid } from "./grid.js";
import {
  effectiveSchedulerAlgorithm,
  els,
  escapeHtml,
  fmtInt,
  fmtMs,
  isAbortError,
  parseTimeoutSeconds,
  showError,
  startController,
  state,
} from "./state.js";

export function currentScenarioMeta() {
  return (
    state.scenarioItems.find((item) => item.name === state.scenarioName) || {
      name: state.scenarioName,
      source: "builtin",
      readonly: true,
    }
  );
}

export function updatePersistenceButtons() {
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

export function renderScenarioSelect(selectedName) {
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

export function hideComparePanels() {
  for (const key of ["compareSearch", "compareCsp"]) {
    if (state.controllers[key]) {
      state.controllers[key].abort();
      state.controllers[key] = null;
    }
  }
  els.searchComparePanel.hidden = true;
  els.cspComparePanel.hidden = true;
}

export function renderScenarioStatus() {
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

function metricHtml(label, value) {
  return `<div class="metric-item"><dt>${label}</dt><dd>${value}</dd></div>`;
}

export function renderRouteSummary() {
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

export function renderRouteDetails() {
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

export function renderScheduleBanner() {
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

export function renderTimetable() {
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

export function formatTaskConstraints(task) {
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

export function renderTasksSummary() {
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

export function renderValidations() {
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

export function renderAll() {
  if (!state.scenario) return;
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

export async function showSearchComparison() {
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

export async function showCspComparison() {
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
