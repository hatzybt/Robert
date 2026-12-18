import { stopAnimation, stopFrameAnimation } from "./animation.js";
import { apiJson } from "./api.js";
import { hideComparePanels, renderAll } from "./renderers.js";
import {
  clearDebounceTimer,
  clearError,
  cloneValue,
  effectiveSchedulerAlgorithm,
  els,
  isAbortError,
  parseTimeoutSeconds,
  renderSchedulerAlgoBadge,
  showError,
  startController,
  state,
  syncUrl,
} from "./state.js";

export function computeSimulationKey() {
  if (!state.scenario) return "";
  return JSON.stringify({
    scenario: state.scenario,
    schedulerAlgo: effectiveSchedulerAlgorithm(),
    solver: state.solver,
    timeoutSeconds: parseTimeoutSeconds(),
  });
}

export function computeSubmissionKey() {
  if (!state.scenario) return "";
  return JSON.stringify({
    scenario: state.scenario,
    algorithm: state.algorithm,
    schedulerAlgo: effectiveSchedulerAlgorithm(),
    taskId: state.taskId,
    probeMode: state.probeMode,
    probeStart: state.probeStart,
    probeGoal: state.probeGoal,
    solver: state.solver,
    timeoutSeconds: parseTimeoutSeconds(),
  });
}

function buildPlanPayload() {
  return state.probeMode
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
}

export function scheduleDebouncedRecompute(delayMs = 180) {
  clearDebounceTimer();
  state.debounceTimer = setTimeout(() => {
    state.debounceTimer = null;
    recompute();
  }, delayMs);
}

export async function recomputeIfChanged() {
  const hadPendingDebounce = state.debounceTimer !== null;
  clearDebounceTimer();
  const nextKey = computeSubmissionKey();
  if (!hadPendingDebounce && nextKey !== "" && nextKey === state.lastSubmittedKey) {
    return true;
  }
  return recompute();
}

export async function recomputeRouteOnly({ preserveTour = false } = {}) {
  if (!state.scenario) return false;
  const simKey = computeSimulationKey();
  if (!state.simulation || simKey === "" || simKey !== state.lastSimulatedKey) {
    return recompute({ preserveTour });
  }

  clearDebounceTimer();
  if (preserveTour) {
    stopFrameAnimation();
  } else {
    stopAnimation();
    hideComparePanels();
  }
  syncUrl();
  renderSchedulerAlgoBadge();

  const schedAlgo = effectiveSchedulerAlgorithm();
  const cachedTaskRoute =
    !state.probeMode && state.algorithm === schedAlgo
      ? state.simulation.round_trips?.[state.taskId] || null
      : null;

  if (cachedTaskRoute) {
    if (state.controllers.recompute) {
      state.controllers.recompute.abort();
      state.controllers.recompute = null;
      els.recomputeBtn.textContent = "Recompute";
      els.recomputeBtn.disabled = false;
    }
    clearError();
    state.selectedRoute = cachedTaskRoute;
    state.lastSubmittedKey = computeSubmissionKey();
    renderAll();
    return true;
  }

  const controller = startController("recompute");
  els.recomputeBtn.textContent = "Computing…";
  els.recomputeBtn.disabled = true;

  try {
    state.lastSubmittedKey = computeSubmissionKey();
    const planData = await apiJson("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify(buildPlanPayload()),
    });
    if (state.controllers.recompute !== controller) return null;
    clearError();
    state.selectedRoute = planData;
    renderAll();
    return true;
  } catch (err) {
    if (isAbortError(err) || state.controllers.recompute !== controller) {
      return null;
    }
    state.lastSubmittedKey = "";
    showError(err.message || "Route planning failed.");
    return false;
  } finally {
    if (state.controllers.recompute === controller) {
      state.controllers.recompute = null;
      els.recomputeBtn.textContent = "Recompute";
      els.recomputeBtn.disabled = false;
    }
  }
}

export async function recompute({ preserveTour = false } = {}) {
  if (!state.scenario) return false;
  clearDebounceTimer();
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
    const schedAlgo = effectiveSchedulerAlgorithm();
    const simKey = computeSimulationKey();
    state.lastSubmittedKey = computeSubmissionKey();
    const needsSeparatePlan = state.probeMode || state.algorithm !== schedAlgo;

    const simPromise = apiJson("/api/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        scenario: state.scenario,
        path_algorithm: schedAlgo,
        csp_solver: state.solver,
        timeout_seconds: state.timeoutSeconds,
      }),
    });

    const [simData, separatePlan] = needsSeparatePlan
      ? await Promise.all([
          simPromise,
          apiJson("/api/plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify(buildPlanPayload()),
          }),
        ])
      : [await simPromise, null];

    if (state.controllers.recompute !== controller) return null;
    clearError();
    state.simulation = simData;
    state.lastSimulatedKey = simKey;
    state.selectedRoute = needsSeparatePlan
      ? separatePlan
      : simData.round_trips?.[state.taskId] || null;
    renderAll();
    return true;
  } catch (err) {
    if (isAbortError(err) || state.controllers.recompute !== controller) {
      return null;
    }
    state.lastSubmittedKey = "";
    state.lastSimulatedKey = "";
    showError(err.message || "Simulation recompute failed.");
    return false;
  } finally {
    if (state.controllers.recompute === controller) {
      state.controllers.recompute = null;
      els.recomputeBtn.textContent = "Recompute";
      els.recomputeBtn.disabled = false;
    }
  }
}

export async function mutateScenarioWithRollback(mutator, { afterChange, onRollback } = {}) {
  if (!state.scenario) return false;
  const snapshot = cloneValue(state.scenario);
  const prevNote = state.statusNote;
  const prevTaskId = state.taskId;
  const didMutate = mutator();
  if (didMutate === false) return false;
  if (afterChange) afterChange();
  const ok = await recompute();
  if (ok === false) {
    state.scenario = snapshot;
    state.statusNote = prevNote;
    state.taskId = prevTaskId;
    if (onRollback) onRollback();
    renderAll();
    return false;
  }
  return ok === true;
}
