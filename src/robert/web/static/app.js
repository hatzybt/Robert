(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  const state = {
    scenario: null,
    simulation: null,
    selectedRoute: null,
    algorithm: "astar",
    taskId: null,
    solver: "bt_mrv_fc",
    timeoutSeconds: null,
    animating: false,
    animHandle: null,
  };

  const els = {
    scenarioSelect: document.getElementById("scenario-select"),
    recomputeBtn: document.getElementById("recompute-btn"),
    algoSelect: document.getElementById("algo-select"),
    taskSelect: document.getElementById("task-select"),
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
    demoStep1: document.getElementById("demo-step-1"),
    demoStep2: document.getElementById("demo-step-2"),
    demoStep3: document.getElementById("demo-step-3"),
    demoStep4: document.getElementById("demo-step-4"),
  };

  async function apiJson(url, options) {
    const resp = await fetch(url, options);
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.detail || `Request failed (${resp.status})`);
    }
    return data;
  }

  function stopAnimation() {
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

  function populateTaskSelect() {
    els.taskSelect.innerHTML = "";
    for (const task of state.scenario.tasks) {
      const opt = document.createElement("option");
      opt.value = task.task_id;
      opt.textContent = `${task.task_id} (Pickup ${task.pickup_id})`;
      els.taskSelect.appendChild(opt);
    }
    if (!state.taskId || !state.scenario.tasks.some((t) => t.task_id === state.taskId)) {
      state.taskId = state.scenario.tasks[0].task_id;
    }
    els.taskSelect.value = state.taskId;
  }

  async function loadScenarioByName(name) {
    stopAnimation();
    state.scenario = await apiJson(`/api/scenarios/${encodeURIComponent(name)}`);
    state.taskId = state.scenario.tasks[0].task_id;
    populateTaskSelect();
    await recompute();
  }

  async function recompute() {
    if (!state.scenario) return;
    stopAnimation();

    const timeoutRaw = els.timeoutInput.value.trim();
    state.timeoutSeconds = timeoutRaw === "" ? null : Number(timeoutRaw);

    const [simData, planData] = await Promise.all([
      apiJson("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
        body: JSON.stringify({
          scenario: state.scenario,
          task_id: state.taskId,
          algorithm: state.algorithm,
        }),
      }),
    ]);

    state.simulation = simData;
    state.selectedRoute = planData;
    renderAll();
  }

  function renderAll() {
    renderGrid();
    renderRouteSummary();
    renderScheduleBanner();
    renderTimetable();
    renderValidations();
  }

  function cellFill(type) {
    switch (type) {
      case "depot":
        return "#dbeafe";
      case "pickup":
        return "#dcfce7";
      case "slow":
        return "#fef3c7";
      case "obstacle":
        return "#2f4256";
      default:
        return "#ffffff";
    }
  }

  function renderGrid() {
    const grid = state.scenario.grid;
    const cellSize = 68;
    const pad = 16;
    const width = grid.cols * cellSize + pad * 2;
    const height = grid.rows * cellSize + pad * 2;

    els.gridSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    els.gridSvg.innerHTML = "";

    const pickupByCoord = new Map();
    for (const [pid, coord] of Object.entries(grid.pickups)) {
      pickupByCoord.set(`${coord[0]},${coord[1]}`, pid);
    }

    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const type = grid.cells[r][c];
        const x = pad + c * cellSize;
        const y = pad + r * cellSize;
        const isFixed = type === "depot" || type === "pickup";

        const g = document.createElementNS(SVG_NS, "g");
        g.setAttribute("class", isFixed ? "grid-cell-fixed" : "grid-cell");

        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", String(x));
        rect.setAttribute("y", String(y));
        rect.setAttribute("width", String(cellSize));
        rect.setAttribute("height", String(cellSize));
        rect.setAttribute("rx", "6");
        rect.setAttribute("fill", cellFill(type));
        rect.setAttribute("stroke", "#b9c8d8");
        rect.setAttribute("stroke-width", "1.5");
        g.appendChild(rect);

        if (type !== "obstacle") {
          const text = document.createElementNS(SVG_NS, "text");
          text.setAttribute("x", String(x + cellSize / 2));
          text.setAttribute("y", String(y + cellSize / 2 + 5));
          text.setAttribute("text-anchor", "middle");
          text.setAttribute("font-size", isFixed ? "18" : "14");
          text.setAttribute("font-weight", isFixed ? "700" : "500");
          text.setAttribute("fill", type === "slow" ? "#92400e" : "#1e293b");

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
          g.addEventListener("click", () => {
            const cycle = { normal: "slow", slow: "obstacle", obstacle: "normal" };
            grid.cells[r][c] = cycle[type] || "normal";
            recompute();
          });
        }

        els.gridSvg.appendChild(g);
      }
    }

    if (state.selectedRoute && state.selectedRoute.reachable) {
      drawPolyline(state.selectedRoute.outward.path, cellSize, pad, -3, "#1f6fd6", false);
      drawPolyline(state.selectedRoute.return_leg.path, cellSize, pad, 3, "#0f8b6d", true);
    }
  }

  function drawPolyline(path, cellSize, pad, offset, stroke, dashed) {
    if (!path || path.length < 2) return;
    const points = path
      .map(([r, c]) => {
        const cx = pad + c * cellSize + cellSize / 2 + offset;
        const cy = pad + r * cellSize + cellSize / 2 + offset;
        return `${cx},${cy}`;
      })
      .join(" ");

    const poly = document.createElementNS(SVG_NS, "polyline");
    poly.setAttribute("points", points);
    poly.setAttribute("fill", "none");
    poly.setAttribute("stroke", stroke);
    poly.setAttribute("stroke-width", "4");
    poly.setAttribute("stroke-linecap", "round");
    poly.setAttribute("stroke-linejoin", "round");
    if (dashed) {
      poly.setAttribute("stroke-dasharray", "7 5");
    }
    els.gridSvg.appendChild(poly);
  }

  function renderRouteSummary() {
    const rt = state.selectedRoute;
    if (!rt) return;
    if (!rt.reachable) {
      els.routeSummary.innerHTML =
        `<span class="metric-chip"><strong>No path</strong> (${rt.algorithm.toUpperCase()})</span>` +
        `<span class="metric-chip">Expanded: <strong>${rt.outward.expanded_nodes}</strong></span>` +
        `<span class="metric-chip">Time: <strong>${rt.outward.runtime_ms.toFixed(3)} ms</strong></span>`;
      return;
    }

    els.routeSummary.innerHTML =
      `<span class="metric-chip">Algorithm: <strong>${rt.algorithm.toUpperCase()}</strong></span>` +
      `<span class="metric-chip">Moves: <strong>${rt.outward.moves}</strong></span>` +
      `<span class="metric-chip">One-way: <strong>${rt.outward.total_cost} min</strong></span>` +
      `<span class="metric-chip">Round trip: <strong>${rt.round_trip_cost} min</strong></span>` +
      `<span class="metric-chip">Expanded: <strong>${rt.outward.expanded_nodes}</strong></span>` +
      `<span class="metric-chip">Time: <strong>${rt.outward.runtime_ms.toFixed(3)} ms</strong></span>`;
  }

  function renderScheduleBanner() {
    const sched = state.simulation?.schedule;
    if (!sched) return;

    els.scheduleBanner.className = "status-banner";
    let label = "";
    if (sched.status === "feasible") {
      els.scheduleBanner.classList.add("status-feasible");
      label = `Feasible assignment (${sched.assignments.length}/${state.scenario.tasks.length} tasks)`;
    } else if (sched.status === "infeasible") {
      els.scheduleBanner.classList.add("status-infeasible");
      label = `Proved infeasible — ${sched.reason || "no valid schedule exists"}`;
    } else {
      els.scheduleBanner.classList.add("status-timeout");
      label = `Timeout — ${sched.reason || "search exceeded time budget"}`;
    }

    els.scheduleBanner.innerHTML =
      `<strong>${label}</strong>` +
      `<span>Calls: ${sched.recursive_calls} | Backtracks: ${sched.backtracks} | ${sched.runtime_ms.toFixed(3)} ms</span>`;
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
      input.min = "1";
      input.value = String(slot.duration);
      input.setAttribute("aria-label", `Slot ${slot.slot_id} duration in minutes`);
      input.addEventListener("change", () => {
        const next = Math.max(1, Number(input.value) || 1);
        slot.duration = next;
        recompute();
      });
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
          btn.innerHTML = `<strong>Task ${assigned.task_id}</strong><span>${assigned.round_trip_cost} min</span>`;
          btn.addEventListener("click", async () => {
            state.taskId = assigned.task_id;
            els.taskSelect.value = assigned.task_id;
            await recompute();
            animateCurrentRoute();
          });
          td.appendChild(btn);
        } else {
          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = `slot-toggle${isAvailable ? "" : " unavailable"}`;
          toggle.textContent = isAvailable ? "Idle" : "Unavailable";
          toggle.title = "Click to toggle robot availability in this slot";
          toggle.addEventListener("click", () => {
            if (isAvailable) {
              robot.available_slots = robot.available_slots.filter((id) => id !== slot.slot_id);
            } else {
              robot.available_slots = [...robot.available_slots, slot.slot_id].sort((a, b) => a - b);
            }
            recompute();
          });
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
        `<span class="pill ${chk.passed ? "pill-ok" : "pill-fail"}">${chk.passed ? "OK" : "FAIL"}</span>` +
        `<strong>${chk.label}</strong>` +
        `<span class="validation-detail">${chk.detail}</span>`;
      els.validationList.appendChild(li);
    }
  }

  function animateCurrentRoute(onComplete) {
    if (!state.selectedRoute || !state.selectedRoute.reachable) {
      if (onComplete) onComplete();
      return;
    }
    stopAnimation();

    const fullPath = [
      ...state.selectedRoute.outward.path,
      ...state.selectedRoute.return_leg.path.slice(1),
    ];
    if (fullPath.length === 0) return;

    const cellSize = 68;
    const pad = 16;
    const marker = document.createElementNS(SVG_NS, "circle");
    marker.setAttribute("id", "robot-marker");
    marker.setAttribute("r", "11");
    marker.setAttribute("fill", "#0f2744");
    marker.setAttribute("stroke", "#ffffff");
    marker.setAttribute("stroke-width", "3");
    els.gridSvg.appendChild(marker);

    state.animating = true;
    els.animateBtn.textContent = "Pause";

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stepMs = reducedMotion ? 60 : 220;
    const startTime = performance.now();

    function frame(now) {
      if (!state.animating) return;
      const elapsed = now - startTime;
      const progress = elapsed / stepMs;
      const idx = Math.min(Math.floor(progress), fullPath.length - 1);
      const frac = Math.min(progress - idx, 1);

      const [r1, c1] = fullPath[idx];
      const [r2, c2] = fullPath[Math.min(idx + 1, fullPath.length - 1)];
      const r = r1 + (r2 - r1) * frac;
      const c = c1 + (c2 - c1) * frac;

      marker.setAttribute("cx", String(pad + c * cellSize + cellSize / 2));
      marker.setAttribute("cy", String(pad + r * cellSize + cellSize / 2));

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

  async function showSearchComparison() {
    const data = await apiJson("/api/compare-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario: state.scenario, task_id: state.taskId }),
    });
    const rows = data.results
      .map(
        (r) =>
          `<tr><td>${r.algorithm.toUpperCase()}</td><td>${r.found ? "Yes" : "No"}</td>` +
          `<td>${r.moves}</td><td>${r.total_cost}</td><td>${r.expanded_nodes}</td>` +
          `<td>${r.runtime_ms.toFixed(3)}</td></tr>`
      )
      .join("");
    els.searchCompareBody.innerHTML =
      `<table class="compare-table"><thead><tr><th>Algorithm</th><th>Found</th><th>Moves</th>` +
      `<th>Cost</th><th>Expanded</th><th>Time (ms)</th></tr></thead><tbody>${rows}</tbody></table>`;
    els.searchComparePanel.hidden = false;
  }

  async function showCspComparison() {
    const data = await apiJson("/api/compare-csp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scenario: state.scenario,
        timeout_seconds: state.timeoutSeconds,
      }),
    });
    const rows = data.results
      .map(
        (r) =>
          `<tr><td>${r.solver}</td><td>${r.status}</td>` +
          `<td>${r.recursive_calls}</td><td>${r.backtracks}</td>` +
          `<td>${r.runtime_ms.toFixed(3)}</td></tr>`
      )
      .join("");
    els.cspCompareBody.innerHTML =
      `<table class="compare-table"><thead><tr><th>Solver</th><th>Status</th><th>Calls</th>` +
      `<th>Backtracks</th><th>Time (ms)</th></tr></thead><tbody>${rows}</tbody></table>`;
    els.cspComparePanel.hidden = false;
  }

  function wireEvents() {
    els.scenarioSelect.addEventListener("change", () => loadScenarioByName(els.scenarioSelect.value));
    els.recomputeBtn.addEventListener("click", recompute);

    els.algoSelect.addEventListener("change", () => {
      state.algorithm = els.algoSelect.value;
      recompute();
    });
    els.taskSelect.addEventListener("change", () => {
      state.taskId = els.taskSelect.value;
      recompute();
    });
    els.solverSelect.addEventListener("change", () => {
      state.solver = els.solverSelect.value;
      recompute();
    });
    els.timeoutInput.addEventListener("change", recompute);

    els.animateBtn.addEventListener("click", () => {
      if (state.animating) {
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

    // Live Demo Steps 1-4 (PDF page 4)
    els.demoStep1.addEventListener("click", async () => {
      els.scenarioSelect.value = "course_example";
      state.algorithm = "astar";
      els.algoSelect.value = "astar";
      state.solver = "bt_mrv_fc";
      els.solverSelect.value = "bt_mrv_fc";
      await loadScenarioByName("course_example");
    });

    els.demoStep2.addEventListener("click", () => {
      animateCurrentRoute();
    });

    els.demoStep3.addEventListener("click", async () => {
      if (!state.scenario) return;
      const slot1 = state.scenario.slots.find((s) => s.slot_id === 1);
      if (slot1) slot1.duration = 15;
      await recompute();
    });

    els.demoStep4.addEventListener("click", async () => {
      if (!state.scenario) return;
      const slot1 = state.scenario.slots.find((s) => s.slot_id === 1);
      if (slot1) slot1.duration = 16;
      const cur = state.scenario.grid.cells[2][2];
      state.scenario.grid.cells[2][2] = cur === "obstacle" ? "normal" : "obstacle";
      await recompute();
    });
  }

  async function init() {
    wireEvents();
    const listData = await apiJson("/api/scenarios");
    els.scenarioSelect.innerHTML = "";
    for (const name of listData.scenarios) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      els.scenarioSelect.appendChild(opt);
    }
    const defaultName = listData.scenarios.includes("course_example")
      ? "course_example"
      : listData.scenarios[0];
    els.scenarioSelect.value = defaultName;
    await loadScenarioByName(defaultName);
  }

  init().catch((err) => {
    console.error("Failed to initialize Robert UI:", err);
  });
})();
