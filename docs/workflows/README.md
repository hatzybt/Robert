# Deferrable Phase Workflows

Each phase below is a self-contained work package that can be executed by **OpenCode**, **Antigravity (AGY)**, or a **teammate**.

## Phase Map

| Phase | Workflow File | Status | Can Run In Parallel With |
| :--- | :--- | :--- | :--- |
| **Phase 1** | [phase-1-foundation.md](./phase-1-foundation.md) | **COMPLETE** | — (Frozen Foundation) |
| **Phase 2** | [phase-2-path-planning.md](./phase-2-path-planning.md) | **COMPLETE** | Phase 3, Phase 5 (UI shell) |
| **Phase 3** | [phase-3-csp-scheduler.md](./phase-3-csp-scheduler.md) | **COMPLETE** | Phase 2, Phase 5 (UI shell) |
| **Phase 4** | [phase-4-integration-api.md](./phase-4-integration-api.md) | **COMPLETE** | Phase 6 |
| **Phase 5** | [phase-5-web-simulator.md](./phase-5-web-simulator.md) | **COMPLETE** | Phase 6 |
| **Phase 6** | [phase-6-experiments-report.md](./phase-6-experiments-report.md) | **COMPLETE** | Phase 4, Phase 5 |
| **Phase 7** | [phase-7-spec-compliance-remediation.md](./phase-7-spec-compliance-remediation.md) | **Ready** | — (Depends on Phases 1–6) |

## How to Defer to OpenCode
In the project root, run OpenCode and invoke:
```text
/execute-phase 2
```
(Replace `2` with `3`, `4`, `5`, or `6`.)

## How to Run in Antigravity
Prompt Antigravity with:
> "Execute `docs/workflows/phase-2-path-planning.md` using the `robert-phase-executor` skill."
