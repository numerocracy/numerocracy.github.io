"""Run the full accuracy-versus-cost study and write results.json.

Usage:  python run.py        (a few minutes on a laptop CPU; fully seeded)
"""

from __future__ import annotations

import datetime
import json
import math
import os
import platform
import subprocess
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, TypeVar

import numpy as np
import torch

from solvers import (
    Contract,
    PinnConfig,
    bs_closed_form,
    crr_lattice,
    fd_theta,
    mc_antithetic,
    pinn_price,
    train_pinn,
)

R = TypeVar("R")

CONTRACT = Contract()
FD_SIZES = [26, 50, 100, 200, 400, 800, 1600]  # M = N; 26 rather than 25 so S0 is a node
LATTICE_SIZES = [n for base in (25 * 2**k for k in range(8)) for n in (base, base + 1)]
MC_PATHS = [int(2 * round(10**e / 2)) for e in np.arange(2.0, 6.01, 0.5)]  # half-decades, even
MC_SEEDS = 20
RANNACHER_STEPS = 2  # first two CN steps become four implicit half steps
S_WINDOW = (50.0, 150.0)  # where the max error is measured
ORDER_FIT = {  # asymptotic range used for each least-squares slope
    "fd_cn": "M = N >= 200",
    "fd_implicit": "M = N >= 200",
    "lattice": "even N >= 200 (200, 400, ..., 3200)",
    "mc": "all path counts, 1e2 to 1e6",
}


def sig(x: float, digits: int = 4) -> float:
    """Round to a fixed number of significant figures for compact JSON."""
    return float(f"{x:.{digits}g}")


def timed(
    fn: Callable[[], R], min_repeats: int = 3, max_repeats: int = 10, budget_s: float = 0.2
) -> tuple[R, float]:
    """Call fn at least min_repeats times (more while under budget_s); return (result, best time)."""
    best, spent, repeats = math.inf, 0.0, 0
    while repeats < min_repeats or (spent < budget_s and repeats < max_repeats):
        start = time.perf_counter()
        result = fn()
        elapsed = time.perf_counter() - start
        best, spent, repeats = min(best, elapsed), spent + elapsed, repeats + 1
    return result, best


def observed_order(costs: list[float], errors: list[float]) -> float:
    """Convergence order p from the least-squares fit log(error) = c - p log(cost)."""
    slope, _ = np.polyfit(np.log(costs), np.log(errors), 1)
    return -float(slope)


def window_max_error(S: np.ndarray, V: np.ndarray) -> float:
    """Largest absolute error over the grid nodes with S inside S_WINDOW."""
    inside = (S >= S_WINDOW[0]) & (S <= S_WINDOW[1])
    return float(np.max(np.abs(V[inside] - bs_closed_form(CONTRACT, S[inside]))))


def run_fd(theta: float, rannacher_steps: int, reference: float) -> list[dict[str, Any]]:
    rows = []
    for n in FD_SIZES:
        (S, V), seconds = timed(lambda: fd_theta(CONTRACT, n, n, theta, rannacher_steps))
        rows.append(
            {
                "M": n,
                "N": n,
                "err_s0": sig(abs(V[n // 2] - reference)),
                "err_max": sig(window_max_error(S, V)),
                "time_s": sig(seconds),
            }
        )
    return rows


def run_rannacher_ablation(reference: float) -> list[dict[str, Any]]:
    """CN with and without Rannacher start-up on fine-space, coarse-time grids."""
    rows = []
    for M, N in [(1600, 25), (1600, 100)]:
        for steps in (0, RANNACHER_STEPS):
            S, V = fd_theta(CONTRACT, M, N, 0.5, steps)
            rows.append(
                {
                    "M": M,
                    "N": N,
                    "rannacher_steps": steps,
                    "err_s0": sig(abs(V[M // 2] - reference)),
                    "err_max": sig(window_max_error(S, V)),
                }
            )
    return rows


def run_lattice(reference: float) -> list[dict[str, Any]]:
    rows = []
    for n in LATTICE_SIZES:
        price, seconds = timed(lambda: crr_lattice(CONTRACT, n))
        rows.append({"N": n, "err": sig(price - reference), "time_s": sig(seconds)})
    return rows


def run_mc(reference: float) -> list[dict[str, Any]]:
    rows = []
    mc_antithetic(CONTRACT, 2, np.random.default_rng(0))  # warm-up, not timed
    for paths in MC_PATHS:
        errors, seconds = [], []
        for seed in range(MC_SEEDS):
            rng = np.random.default_rng([seed, paths])
            start = time.perf_counter()
            price = mc_antithetic(CONTRACT, paths, rng)
            seconds.append(time.perf_counter() - start)
            errors.append(price - reference)
        rmse = math.sqrt(float(np.mean(np.square(errors))))
        rows.append({"paths": paths, "rmse": sig(rmse), "time_s": sig(float(np.mean(seconds)))})
    return rows


def run_pinn(reference: float) -> dict[str, Any]:
    result = train_pinn(CONTRACT, PinnConfig())
    S = np.linspace(*S_WINDOW, 201)
    err_max = float(np.max(np.abs(pinn_price(result.model, CONTRACT, S) - bs_closed_form(CONTRACT, S))))
    err_s0 = abs(float(pinn_price(result.model, CONTRACT, CONTRACT.S0)[0]) - reference)

    calls = 1000
    start = time.perf_counter()
    for _ in range(calls):
        pinn_price(result.model, CONTRACT, CONTRACT.S0)
    infer_s = (time.perf_counter() - start) / calls

    stride = max(1, math.ceil(len(result.loss_curve) / 200))
    curve = result.loss_curve[::stride]
    if curve[-1] != result.loss_curve[-1]:
        curve[-1] = result.loss_curve[-1]
    return {
        "config": PinnConfig().__dict__,
        "loss_curve": [[it, sig(loss)] for it, loss in curve],
        "loss_curve_note": "indices < adam_iters are Adam steps; later ones are L-BFGS loss evaluations",
        "err_s0": sig(err_s0),
        "err_max": sig(err_max),
        "train_time_s": sig(result.train_time_s),
        "infer_time_s": sig(infer_s),
    }


def hardware() -> str:
    try:
        cpu = subprocess.run(
            ["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True, text=True, check=True
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        cpu = platform.processor() or platform.machine()
    return f"{cpu}, {os.cpu_count()} cores, {platform.system()} {platform.machine()}"


def main() -> None:
    reference = float(bs_closed_form(CONTRACT, CONTRACT.S0))
    print(f"closed form: {reference:.10f}")

    fd_cn = run_fd(0.5, RANNACHER_STEPS, reference)
    fd_implicit = run_fd(1.0, 0, reference)
    print("finite differences done")
    lattice = run_lattice(reference)
    print("lattice done")
    mc = run_mc(reference)
    print("monte carlo done")
    pinn = run_pinn(reference)
    print(f"pinn done in {pinn['train_time_s']} s")

    def fit_fd(rows: list[dict[str, Any]]) -> float:
        tail = [r for r in rows if r["N"] >= 200]
        return observed_order([r["N"] for r in tail], [r["err_s0"] for r in tail])

    doubling = [r for r in lattice if r["N"] % 2 == 0 and r["N"] >= 200]
    orders = {
        "fd_cn": sig(fit_fd(fd_cn)),
        "fd_implicit": sig(fit_fd(fd_implicit)),
        "lattice": sig(observed_order([r["N"] for r in doubling], [abs(r["err"]) for r in doubling])),
        "mc": sig(observed_order([r["paths"] for r in mc], [r["rmse"] for r in mc])),
    }

    finest_lattice = next(r for r in lattice if r["N"] == 3200)
    summary = [
        {"method": "Crank-Nicolson FD (M=N=1600)", "err_s0": fd_cn[-1]["err_s0"],
         "err_max": fd_cn[-1]["err_max"], "time_s": fd_cn[-1]["time_s"], "order": orders["fd_cn"]},
        {"method": "Implicit Euler FD (M=N=1600)", "err_s0": fd_implicit[-1]["err_s0"],
         "err_max": fd_implicit[-1]["err_max"], "time_s": fd_implicit[-1]["time_s"],
         "order": orders["fd_implicit"]},
        {"method": "CRR lattice (N=3200)", "err_s0": abs(finest_lattice["err"]), "err_max": None,
         "time_s": finest_lattice["time_s"], "order": orders["lattice"]},
        {"method": "Monte Carlo, antithetic (1e6 paths, RMSE)", "err_s0": mc[-1]["rmse"],
         "err_max": None, "time_s": mc[-1]["time_s"], "order": orders["mc"]},
        {"method": "PINN (3x64 tanh, Adam + L-BFGS)", "err_s0": pinn["err_s0"],
         "err_max": pinn["err_max"], "time_s": pinn["train_time_s"], "order": None},
    ]

    results = {
        "meta": {
            "params": CONTRACT.__dict__,
            "hardware": hardware(),
            "python": platform.python_version(),
            "numpy": np.__version__,
            "torch": torch.__version__,
            "date": datetime.date.today().isoformat(),
            "errors": "absolute, in currency units; lattice err is signed (price - reference)",
            "fd_grid": "x = ln S on ln S0 +/- 6 sigma sqrt(T), S0 on the middle node",
            "fd_cn_rannacher_steps": RANNACHER_STEPS,
            "err_max_window": list(S_WINDOW),
            "mc_seeds": MC_SEEDS,
            "order_fit": ORDER_FIT,
        },
        "reference": sig(reference, 10),
        "fd_cn": fd_cn,
        "fd_implicit": fd_implicit,
        "fd_cn_rannacher_ablation": run_rannacher_ablation(reference),
        "lattice": lattice,
        "mc": mc,
        "pinn": pinn,
        "orders": orders,
        "summary": summary,
    }
    out = Path(__file__).with_name("results.json")
    out.write_text(json.dumps(results, separators=(",", ":")) + "\n")
    print(f"wrote {out} ({out.stat().st_size / 1024:.1f} KB)")
    for row in summary:
        print(row)
    print("orders:", orders)


if __name__ == "__main__":
    main()
