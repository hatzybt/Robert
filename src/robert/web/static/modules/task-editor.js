import { recompute } from "./recompute.js";
import { renderScenarioStatus } from "./renderers.js";
import { clearError, cloneValue, els, setActiveDemoStep, state } from "./state.js";

export function populateTaskSelect(preferredTask) {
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

export function setTaskEditorStatus(message, isError = false) {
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

export function populateTaskEditor(taskId) {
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

export function taskEditorHasPrecedenceCycle(tasks) {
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

export async function saveTaskEditor() {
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
  const previousTasks = cloneValue(state.scenario.tasks);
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
  if (ok === false) {
    state.scenario.tasks = previousTasks;
    populateTaskSelect(state.taskId);
    populateTaskEditor(state.taskId);
    return;
  }
  if (ok !== true) return;
  state.taskEditorMode = "edit";
  state.taskEditorOriginalId = taskId;
  state.taskId = taskId;
  setActiveDemoStep(null);
  state.statusNote = `Task ${taskId} saved`;
  populateTaskSelect(taskId);
  populateTaskEditor(taskId);
  renderScenarioStatus();
}

export async function deleteTaskEditorTask() {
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
  const previousTasks = cloneValue(state.scenario.tasks);
  const previousTaskId = state.taskId;
  state.scenario.tasks = state.scenario.tasks
    .filter((task) => task.task_id !== taskId)
    .map((task) => ({
      ...task,
      after_tasks: task.after_tasks.filter((depId) => depId !== taskId),
    }));
  state.taskId = state.scenario.tasks[0].task_id;
  const ok = await recompute();
  if (ok === false) {
    state.scenario.tasks = previousTasks;
    state.taskId = previousTaskId;
    populateTaskSelect(taskId);
    populateTaskEditor(taskId);
    return;
  }
  if (ok !== true) return;
  setActiveDemoStep(null);
  state.statusNote = `Task ${taskId} deleted`;
  populateTaskSelect(state.taskId);
  populateTaskEditor(state.taskId);
  renderScenarioStatus();
}
