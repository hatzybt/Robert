import { cellCenter, gridGeometry } from "./grid.js";
import { SVG_NS, els, state } from "./state.js";

export function setAnimationBadge(text) {
  if (!els.animationBadge) return;
  if (!text) {
    els.animationBadge.textContent = "";
    els.animationBadge.hidden = true;
  } else {
    els.animationBadge.textContent = text;
    els.animationBadge.hidden = false;
  }
}

export function stopFrameAnimation() {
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

export function stopAnimation() {
  stopFrameAnimation();
  state.tourRunId += 1;
  state.tourQueue = [];
}

export function badgeLabelForTask(taskId) {
  const assignments = state.simulation?.schedule?.assignments || [];
  const match = assignments.find((a) => a.task_id === taskId);
  if (match) {
    return `Slot ${match.slot_id} · ${match.robot_id} · Task ${match.task_id}`;
  }
  return state.probeMode ? "Custom route probe" : `Task ${taskId || ""}`;
}

export function animateCurrentRoute(onComplete, badgeText) {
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
