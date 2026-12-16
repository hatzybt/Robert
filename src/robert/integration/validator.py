"""Schedule validation checks matching Figure 1 — Phase 4."""

from __future__ import annotations

from robert.models import RoundTripResult, Scenario, ScheduleResult, ScheduleStatus, ValidationCheck


def validate_schedule(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
    schedule: ScheduleResult,
) -> tuple[ValidationCheck, ...]:
    """Return the 4 explicit validation checks for a SimulationResult."""
    if schedule.status is not ScheduleStatus.FEASIBLE:
        reason = schedule.reason or f"Schedule status is {schedule.status.value}."
        return (
            ValidationCheck(
                key="all_tasks_assigned_once",
                label="All tasks assigned once",
                passed=False,
                detail=reason,
            ),
            ValidationCheck(
                key="no_robot_slot_conflict",
                label="No robot assigned twice in a slot",
                passed=False,
                detail="No feasible schedule to validate.",
            ),
            ValidationCheck(
                key="deadlines_and_capabilities_satisfied",
                label="Deadlines and capabilities satisfied",
                passed=False,
                detail="No feasible schedule to validate.",
            ),
            ValidationCheck(
                key="round_trips_fit_slots",
                label="Round trips fit within slot durations",
                passed=False,
                detail="No feasible schedule to validate.",
            ),
        )

    expected_tasks = {t.task_id for t in scenario.tasks}
    assigned_list = [a.task_id for a in schedule.assignments]
    assigned_set = set(assigned_list)

    # 1. All tasks assigned once
    all_once_ok = len(assigned_list) == len(expected_tasks) and assigned_set == expected_tasks
    all_once_detail = (
        f"Assigned {len(assigned_set)}/{len(expected_tasks)} tasks."
        if all_once_ok
        else f"Missing={sorted(expected_tasks - assigned_set)}, count={len(assigned_list)}."
    )

    # 2. No robot assigned twice in a slot
    seen_pairs: set[tuple[str, int]] = set()
    conflicts: list[str] = []
    for a in schedule.assignments:
        pair = (a.robot_id, a.slot_id)
        if pair in seen_pairs:
            conflicts.append(f"{a.robot_id}@slot{a.slot_id}")
        seen_pairs.add(pair)
    no_conflict_ok = len(conflicts) == 0
    no_conflict_detail = (
        "All (robot, slot) pairs are unique."
        if no_conflict_ok
        else f"Conflicts: {', '.join(conflicts)}."
    )

    # 3. Deadlines, precedence, and robot capabilities satisfied
    robot_map = scenario.robot_map()
    task_map = scenario.task_map()
    slot_map = scenario.slot_map()
    by_task = {a.task_id: a for a in schedule.assignments}
    cap_errors: list[str] = []

    for a in schedule.assignments:
        task = task_map.get(a.task_id)
        robot = robot_map.get(a.robot_id)
        if task is None or robot is None:
            cap_errors.append(f"Unknown task/robot in {a.task_id}")
            continue
        if a.slot_id not in robot.available_slots:
            cap_errors.append(f"{a.robot_id} unavailable in slot {a.slot_id}")
        if task.eligible_robots is not None and a.robot_id not in task.eligible_robots:
            cap_errors.append(f"{a.robot_id} ineligible for {a.task_id}")
        if task.exact_slot is not None and a.slot_id != task.exact_slot:
            cap_errors.append(f"{a.task_id} requires slot {task.exact_slot}, got {a.slot_id}")
        if task.deadline_slot is not None and a.slot_id > task.deadline_slot:
            cap_errors.append(f"{a.task_id} missed deadline {task.deadline_slot}")
        for dep_id in task.after_tasks:
            dep_assign = by_task.get(dep_id)
            if dep_assign is None or a.slot_id <= dep_assign.slot_id:
                cap_errors.append(f"{a.task_id} must follow {dep_id}")

    cap_ok = len(cap_errors) == 0
    cap_detail = (
        "Availability, eligibility, deadlines, and precedence satisfied."
        if cap_ok
        else "; ".join(cap_errors)
    )

    # 4. Round trips fit within slot durations
    fit_errors: list[str] = []
    for a in schedule.assignments:
        rt = round_trips.get(a.task_id)
        slot = slot_map.get(a.slot_id)
        if rt is None or not rt.reachable:
            fit_errors.append(f"{a.task_id} route unreachable")
        elif slot is None:
            fit_errors.append(f"Unknown slot {a.slot_id}")
        elif rt.round_trip_cost > slot.duration:
            fit_errors.append(
                f"{a.task_id} round trip ({rt.round_trip_cost}m) > "
                f"slot {slot.slot_id} ({slot.duration}m)"
            )
    fit_ok = len(fit_errors) == 0
    fit_detail = (
        "All round trips fit within assigned slot durations." if fit_ok else "; ".join(fit_errors)
    )

    return (
        ValidationCheck(
            key="all_tasks_assigned_once",
            label="All tasks assigned once",
            passed=all_once_ok,
            detail=all_once_detail,
        ),
        ValidationCheck(
            key="no_robot_slot_conflict",
            label="No robot assigned twice in a slot",
            passed=no_conflict_ok,
            detail=no_conflict_detail,
        ),
        ValidationCheck(
            key="deadlines_and_capabilities_satisfied",
            label="Deadlines and capabilities satisfied",
            passed=cap_ok,
            detail=cap_detail,
        ),
        ValidationCheck(
            key="round_trips_fit_slots",
            label="Round trips fit within slot durations",
            passed=fit_ok,
            detail=fit_detail,
        ),
    )
