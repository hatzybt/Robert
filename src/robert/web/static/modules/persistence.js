import { stopAnimation } from "./animation.js";
import { apiJson } from "./api.js";
import { populateMapControls } from "./grid.js";
import { cancelActiveInteractions } from "./interactions.js";
import { recompute } from "./recompute.js";
import {
  currentScenarioMeta,
  hideComparePanels,
  renderScenarioSelect,
  renderScenarioStatus,
  updatePersistenceButtons,
} from "./renderers.js";
import {
  clearDebounceTimer,
  clearError,
  els,
  isAbortError,
  showError,
  startController,
  state,
  syncUrl,
} from "./state.js";
import { populateTaskEditor, populateTaskSelect } from "./task-editor.js";

export async function refreshScenarioList(selectedName) {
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

export async function loadScenarioByName(name, preferredTask, { note = "" } = {}) {
  clearDebounceTimer();
  stopAnimation();
  cancelActiveInteractions();
  hideComparePanels();
  clearError();
  state.probeMode = false;
  state.keyboardGrab = null;
  state.lastSubmittedKey = "";
  state.lastSimulatedKey = "";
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

export async function saveCurrentScenario() {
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

export async function saveScenarioAs() {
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

export async function deleteCurrentScenario() {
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

export function exportScenarioJson() {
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

export async function importScenarioFile(file) {
  if (!file) return;
  clearError();
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const prev = state.scenario;
    state.scenario = parsed;
    const ok = await recompute();
    if (ok === false) {
      state.scenario = prev;
      return;
    }
    if (ok !== true) return;
    state.statusNote = `Imported '${parsed.name || file.name}' (click Save As to persist)`;
    populateMapControls();
    populateTaskSelect();
    populateTaskEditor(state.taskId);
    renderScenarioStatus();
  } catch (err) {
    showError(`Invalid JSON file: ${err.message}`);
  }
}
