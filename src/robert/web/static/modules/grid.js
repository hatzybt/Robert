import { SVG_NS, els, state } from "./state.js";

export function cellStyle(type) {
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

export function gridGeometry(grid) {
  const cellSize =
    grid.cols > 12 || grid.rows > 12 ? 34 : grid.cols > 8 || grid.rows > 8 ? 48 : 68;
  const gap = 4;
  const pad = 12;
  const width = grid.cols * (cellSize + gap) - gap + pad * 2;
  const height = grid.rows * (cellSize + gap) - gap + pad * 2;
  return { cellSize, gap, pad, width, height };
}

export function cellCenter(r, c, cellSize, gap, pad) {
  return [
    pad + c * (cellSize + gap) + cellSize / 2,
    pad + r * (cellSize + gap) + cellSize / 2,
  ];
}

export function cellFromClientPoint(clientX, clientY) {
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

export function isPointOverElement(clientX, clientY, el) {
  if (!el || el.hidden) return false;
  const rect = el.getBoundingClientRect();
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

export function announceGrid(message) {
  if (!els.gridLiveRegion) return;
  els.gridLiveRegion.textContent = "";
  els.gridLiveRegion.textContent = String(message || "");
}

export function renderProbePin(r, c, kind, label, fill, offsetX, cellSize, gap, pad) {
  const badgeW = cellSize <= 34 ? 16 : 22;
  const badgeH = cellSize <= 34 ? 12 : 15;
  const x = pad + c * (cellSize + gap) + offsetX;
  const y = pad + r * (cellSize + gap) + cellSize - badgeH - 3;

  const g = document.createElementNS(SVG_NS, "g");
  const isDraggingPin =
    state.drag && state.drag.active && state.drag.sourcePinKind === kind;
  g.setAttribute("class", isDraggingPin ? "probe-pin grid-cell-dragging" : "probe-pin");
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

export function drawPolyline(path, cellSize, gap, pad, offset, stroke, dashed, parent = els.gridSvg) {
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

export function updateDropPreview(cell, valid) {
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

export function setDragSourceVisual(drag, active) {
  if (!drag || !els.gridSvg) return;
  if (drag.sourcePinKind) {
    const pinEl = els.gridSvg.querySelector(
      `g.probe-pin[data-drag-kind="${CSS.escape(drag.sourcePinKind)}"]`
    );
    if (pinEl) pinEl.classList.toggle("grid-cell-dragging", active);
    return;
  }
  if (drag.sourceCoord) {
    const [r, c] = drag.sourceCoord;
    const cellEl = els.gridSvg.querySelector(`g.grid-cell[data-row="${r}"][data-col="${c}"]`);
    if (cellEl) cellEl.classList.toggle("grid-cell-dragging", active);
    const badgeEl = els.gridSvg.querySelector(`g[data-anchor-key="${r},${c}"]`);
    if (badgeEl) badgeEl.classList.toggle("grid-cell-dragging", active);
  }
}

export function renderGrid() {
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
      const isDraggedCell =
        state.drag &&
        state.drag.active &&
        state.drag.sourceCoord &&
        state.drag.sourceCoord[0] === r &&
        state.drag.sourceCoord[1] === c;
      const classes = ["grid-cell", isAnchor ? "grid-cell-anchor" : "grid-cell-terrain"];
      if (isGrabbed) classes.push("grid-cell-grabbed");
      if (isDraggedCell) classes.push("grid-cell-dragging");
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
        if (isDraggedCell) {
          anchorGroup.classList.add("grid-cell-dragging");
        }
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

  if (state.drag && state.drag.active && state.drag.previewCell) {
    updateDropPreview(
      state.drag.previewCell,
      canDropAt(
        state.drag.kind,
        state.drag.previewCell[0],
        state.drag.previewCell[1],
        state.drag.pickupId
      )
    );
  }
}

export function populateMapControls() {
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

export function focusGridCell(r, c) {
  const el = els.gridSvg.querySelector(`g.grid-cell[data-row="${r}"][data-col="${c}"]`);
  if (el instanceof SVGElement) {
    el.focus();
  }
}

export function findNearestFreeCell(rows, cols, cells, occupiedSet, preferredR, preferredC) {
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

export function nextPickupId() {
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

export function canDropAt(kind, r, c, sourceId) {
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
