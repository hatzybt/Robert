"""Markdown summary tables and pure-Python SVG chart generator — Phase 6."""

from __future__ import annotations

import html
from collections import defaultdict
from pathlib import Path
from typing import Any


def _render_svg_bar_chart(
    title: str,
    y_label: str,
    categories: list[str],
    values: list[float],
    output_path: Path,
    bar_color: str = "#2563eb",
) -> None:
    """Render a clean, self-contained SVG bar chart without external dependencies."""
    width = 680
    height = 340
    pad_left = 72
    pad_right = 24
    pad_top = 48
    pad_bottom = 64
    plot_w = width - pad_left - pad_right
    plot_h = height - pad_top - pad_bottom

    max_val = max(values) if values else 1.0
    if max_val <= 0:
        max_val = 1.0

    n = max(len(categories), 1)
    step = plot_w / n
    bar_w = min(56.0, step * 0.58)

    lines: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">',
        f'<rect width="{width}" height="{height}" fill="#ffffff" />',
        f'<text x="{width / 2}" y="26" text-anchor="middle" '
        f'font-family="sans-serif" font-size="15" font-weight="bold" fill="#0f172a">'
        f"{html.escape(title, quote=True)}</text>",
        f'<text x="18" y="{pad_top + plot_h / 2}" text-anchor="middle" '
        f'font-family="sans-serif" font-size="11" fill="#475569" '
        f'transform="rotate(-90 18 {pad_top + plot_h / 2})">'
        f"{html.escape(y_label, quote=True)}</text>",
        f'<line x1="{pad_left}" y1="{pad_top}" x2="{pad_left}" '
        f'y2="{pad_top + plot_h}" stroke="#94a3b8" stroke-width="1.5" />',
        f'<line x1="{pad_left}" y1="{pad_top + plot_h}" x2="{pad_left + plot_w}" '
        f'y2="{pad_top + plot_h}" stroke="#94a3b8" stroke-width="1.5" />',
    ]

    for idx, (cat, val) in enumerate(zip(categories, values, strict=True)):
        bar_h = (val / max_val) * (plot_h - 16)
        x = pad_left + idx * step + (step - bar_w) / 2
        y = pad_top + plot_h - bar_h
        lines.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{bar_w:.1f}" height="{bar_h:.1f}" '
            f'rx="4" fill="{bar_color}" />'
        )
        lines.append(
            f'<text x="{x + bar_w / 2:.1f}" y="{y - 6:.1f}" text-anchor="middle" '
            f'font-family="sans-serif" font-size="11" fill="#0f172a">{val:.2f}</text>'
        )
        lines.append(
            f'<text x="{x + bar_w / 2:.1f}" y="{pad_top + plot_h + 20}" '
            f'text-anchor="middle" font-family="sans-serif" font-size="11" fill="#334155">'
            f"{html.escape(cat, quote=True)}</text>"
        )

    lines.append("</svg>")
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def _render_svg_grouped_bar_chart(
    title: str,
    y_label: str,
    categories: list[str],
    series_a_label: str,
    series_a_values: list[float],
    series_b_label: str,
    series_b_values: list[float],
    output_path: Path,
    color_a: str = "#7c3aed",
    color_b: str = "#f59e0b",
) -> None:
    """Render a paired grouped SVG bar chart with a two-series legend."""
    width = 680
    height = 360
    pad_left = 72
    pad_right = 24
    pad_top = 64
    pad_bottom = 64
    plot_w = width - pad_left - pad_right
    plot_h = height - pad_top - pad_bottom

    all_vals = [*series_a_values, *series_b_values]
    max_val = max(all_vals) if all_vals else 1.0
    if max_val <= 0:
        max_val = 1.0

    n = max(len(categories), 1)
    step = plot_w / n
    bar_w = min(36.0, step * 0.32)
    pair_gap = 6.0

    lines: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">',
        f'<rect width="{width}" height="{height}" fill="#ffffff" />',
        f'<text x="{width / 2}" y="24" text-anchor="middle" '
        f'font-family="sans-serif" font-size="15" font-weight="bold" fill="#0f172a">'
        f"{html.escape(title, quote=True)}</text>",
        f'<rect x="{width / 2 - 130}" y="36" width="12" height="12" rx="2" fill="{color_a}" />',
        f'<text x="{width / 2 - 112}" y="46" font-family="sans-serif" font-size="11" '
        f'fill="#334155">{html.escape(series_a_label, quote=True)}</text>',
        f'<rect x="{width / 2 + 12}" y="36" width="12" height="12" rx="2" fill="{color_b}" />',
        f'<text x="{width / 2 + 30}" y="46" font-family="sans-serif" font-size="11" '
        f'fill="#334155">{html.escape(series_b_label, quote=True)}</text>',
        f'<text x="18" y="{pad_top + plot_h / 2}" text-anchor="middle" '
        f'font-family="sans-serif" font-size="11" fill="#475569" '
        f'transform="rotate(-90 18 {pad_top + plot_h / 2})">'
        f"{html.escape(y_label, quote=True)}</text>",
        f'<line x1="{pad_left}" y1="{pad_top}" x2="{pad_left}" '
        f'y2="{pad_top + plot_h}" stroke="#94a3b8" stroke-width="1.5" />',
        f'<line x1="{pad_left}" y1="{pad_top + plot_h}" x2="{pad_left + plot_w}" '
        f'y2="{pad_top + plot_h}" stroke="#94a3b8" stroke-width="1.5" />',
    ]

    for idx, (cat, val_a, val_b) in enumerate(
        zip(categories, series_a_values, series_b_values, strict=True)
    ):
        center = pad_left + idx * step + step / 2
        x_a = center - pair_gap / 2 - bar_w
        x_b = center + pair_gap / 2
        h_a = (val_a / max_val) * (plot_h - 18)
        h_b = (val_b / max_val) * (plot_h - 18)
        y_a = pad_top + plot_h - h_a
        y_b = pad_top + plot_h - h_b

        lines.append(
            f'<rect x="{x_a:.1f}" y="{y_a:.1f}" width="{bar_w:.1f}" height="{h_a:.1f}" '
            f'rx="3" fill="{color_a}" />'
        )
        lines.append(
            f'<text x="{x_a + bar_w / 2:.1f}" y="{y_a - 5:.1f}" text-anchor="middle" '
            f'font-family="sans-serif" font-size="10" fill="#0f172a">{val_a:.1f}</text>'
        )
        lines.append(
            f'<rect x="{x_b:.1f}" y="{y_b:.1f}" width="{bar_w:.1f}" height="{h_b:.1f}" '
            f'rx="3" fill="{color_b}" />'
        )
        lines.append(
            f'<text x="{x_b + bar_w / 2:.1f}" y="{y_b - 5:.1f}" text-anchor="middle" '
            f'font-family="sans-serif" font-size="10" fill="#0f172a">{val_b:.1f}</text>'
        )
        lines.append(
            f'<text x="{center:.1f}" y="{pad_top + plot_h + 20}" text-anchor="middle" '
            f'font-family="sans-serif" font-size="11" fill="#334155">'
            f"{html.escape(cat, quote=True)}</text>"
        )

    lines.append("</svg>")
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def write_markdown_summary(
    exp1_rows: list[dict[str, Any]],
    exp2_rows: list[dict[str, Any]],
    output_dir: Path,
) -> None:
    """Write Markdown summary tables and SVG charts to output_dir."""
    output_dir.mkdir(parents=True, exist_ok=True)

    # Experiment 1 aggregation by algorithm
    by_algo: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in exp1_rows:
        by_algo[str(row["algorithm"])].append(row)

    exp1_md: list[str] = [
        "# Experiment 1 — General Search Summary",
        "",
        "| Algorithm | Found / Total | Avg Moves (found) | "
        "Avg Cost (found) | Avg Expanded | Avg Time (ms) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: |",
    ]
    algo_labels: list[str] = []
    algo_expanded: list[float] = []
    algo_runtime: list[float] = []

    for algo, rows in by_algo.items():
        found_rows = [r for r in rows if bool(r["path_found"])]
        avg_moves = (
            sum(int(r["moves"]) for r in found_rows) / len(found_rows) if found_rows else 0.0
        )
        avg_cost = sum(int(r["cost"]) for r in found_rows) / len(found_rows) if found_rows else 0.0
        avg_exp = sum(int(r["expanded_nodes"]) for r in rows) / len(rows)
        avg_ms = sum(float(r["runtime_ms"]) for r in rows) / len(rows)
        exp1_md.append(
            f"| {algo} | {len(found_rows)}/{len(rows)} | {avg_moves:.2f} | "
            f"{avg_cost:.2f} | {avg_exp:.1f} | {avg_ms:.3f} |"
        )
        algo_labels.append(algo.upper())
        algo_expanded.append(avg_exp)
        algo_runtime.append(avg_ms)

    exp1_md.extend(
        [
            "",
            "## Per-Instance Results",
            "",
            "| Instance | Grid | Mode | Density | Algorithm | "
            "Found | Moves | Cost | Expanded | Time (ms) |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
    )
    for r in exp1_rows:
        exp1_md.append(
            f"| {r['instance_id']} | {r['grid_size']} | {r['cost_mode']} | "
            f"{r['obstacle_density']} | {r['algorithm']} | {r['path_found']} | "
            f"{r['moves']} | {r['cost']} | {r['expanded_nodes']} | {float(r['runtime_ms']):.3f} |"
        )

    (output_dir / "exp1_summary.md").write_text(
        "\n".join(exp1_md) + "\n", encoding="utf-8", newline="\n"
    )

    # Experiment 2 aggregation by method
    by_method: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in exp2_rows:
        by_method[str(row["method"])].append(row)

    exp2_md: list[str] = [
        "# Experiment 2 — CSP Solving Summary",
        "",
        "| Method | Feasible | Infeasible | Timeout | Avg Calls | Avg Backtracks | Avg Time (ms) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    method_labels: list[str] = []
    method_calls: list[float] = []
    method_backtracks: list[float] = []
    method_runtime: list[float] = []

    for method, rows in by_method.items():
        feas = sum(1 for r in rows if r["status"] == "feasible")
        inf = sum(1 for r in rows if r["status"] == "infeasible")
        tmo = sum(1 for r in rows if r["status"] == "timeout")
        avg_calls = sum(int(r["recursive_calls"]) for r in rows) / len(rows)
        avg_bt = sum(int(r["backtracks"]) for r in rows) / len(rows)
        avg_ms = sum(float(r["runtime_ms"]) for r in rows) / len(rows)
        exp2_md.append(
            f"| {method} | {feas} | {inf} | {tmo} | {avg_calls:.1f} | {avg_bt:.1f} | {avg_ms:.3f} |"
        )
        method_labels.append(method)
        method_calls.append(avg_calls)
        method_backtracks.append(avg_bt)
        method_runtime.append(avg_ms)

    exp2_md.extend(
        [
            "",
            "## Per-Instance Results",
            "",
            "| Instance | Tasks | Robots | Slots | Expected | "
            "Method | Status | Calls | Backtracks | Time (ms) |",
            "| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: |",
        ]
    )
    for r in exp2_rows:
        exp2_md.append(
            f"| {r['instance_id']} | {r['num_tasks']} | {r['num_robots']} | "
            f"{r['num_slots']} | {r['expected_status']} | {r['method']} | "
            f"{r['status']} | {r['recursive_calls']} | {r['backtracks']} | "
            f"{float(r['runtime_ms']):.3f} |"
        )

    (output_dir / "exp2_summary.md").write_text(
        "\n".join(exp2_md) + "\n", encoding="utf-8", newline="\n"
    )

    # Charts
    _render_svg_bar_chart(
        "Experiment 1: Mean Expanded Nodes by Search Algorithm",
        "Expanded Nodes",
        algo_labels,
        algo_expanded,
        output_dir / "exp1_expanded_nodes.svg",
        bar_color="#2563eb",
    )
    _render_svg_bar_chart(
        "Experiment 1: Mean Runtime by Search Algorithm",
        "Time (ms)",
        algo_labels,
        algo_runtime,
        output_dir / "exp1_runtime.svg",
        bar_color="#0ea5e9",
    )
    _render_svg_grouped_bar_chart(
        "Experiment 2: Mean Recursive Calls & Backtracks by CSP Solver",
        "Count",
        method_labels,
        "Recursive Calls",
        method_calls,
        "Backtracks",
        method_backtracks,
        output_dir / "exp2_calls_backtracks.svg",
    )
    _render_svg_bar_chart(
        "Experiment 2: Mean Runtime by CSP Solver",
        "Time (ms)",
        method_labels,
        method_runtime,
        output_dir / "exp2_runtime.svg",
        bar_color="#059669",
    )
