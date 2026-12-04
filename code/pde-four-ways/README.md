# One PDE, four solvers

A small, reproducible accuracy-versus-cost study. One European call under Black–Scholes
(S0 = 100, K = 100, r = 0.05, q = 0, σ = 0.2, T = 1) is priced four ways, and each
answer is checked against the closed-form price, **10.45058357**:

1. **Finite differences** on the PDE in x = ln S: Crank–Nicolson (θ = ½) and implicit Euler (θ = 1).
2. **Binomial lattice** (Cox–Ross–Rubinstein).
3. **Monte Carlo** with exact GBM sampling and antithetic variates.
4. **Physics-informed neural network** (PINN) in PyTorch.

`solvers.py` has the methods and `run.py` runs the study and writes `results.json`.
Everything is seeded, so the errors reproduce exactly. Wall times will vary from machine to machine.

## Reproduce

```bash
python -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python run.py
```

The run takes one to two minutes on an Apple M4 (10 cores, CPU only). The PINN training is most of that time. Across repeated runs on the same machine its training time ranged from 48 s to 70 s, depending on background load. The errors were identical every time.

## Results

Measured on an Apple M4, Python 3.11.18, NumPy 2.2.6, PyTorch 2.15.0. Errors are absolute,
in currency units. The "max error" column is the largest error over S in [50, 150] at t = 0.

| Method | Setting | Error at S0 | Max error | Time | Observed order |
|---|---|---|---|---|---|
| Crank–Nicolson FD | M = N = 1600 | 5.103e-5 | 5.103e-5 | 0.226 s | 2.00 (in N) |
| Implicit Euler FD | M = N = 1600 | 7.065e-4 | 7.201e-4 | 0.226 s | 1.20 (in N) |
| CRR lattice | N = 3200 | 6.249e-4 | n/a | 0.0055 s | 1.00 (in N) |
| Monte Carlo, antithetic | 10⁶ paths (RMSE, 20 seeds) | 1.060e-2 | n/a | 0.0080 s | 0.49 (in paths) |
| PINN, 3×64 tanh | Adam 4000 + L-BFGS | 2.124e-2 | 3.495e-2 | 61.3 s training | n/a |

The full refinement sequences are in `results.json`. Some reference points:

| | coarse | | | fine | |
|---|---|---|---|---|---|
| CN, M = N | 100: 1.31e-2 | 200: 3.27e-3 | 400: 8.17e-4 | 800: 2.04e-4 | 1600: 5.10e-5 |
| Implicit, M = N | 100: 2.36e-2 | 200: 8.50e-3 | 400: 3.44e-3 | 800: 1.51e-3 | 1600: 7.07e-4 |
| CRR, even N | 200: 9.99e-3 | 400: 5.00e-3 | 800: 2.50e-3 | 1600: 1.25e-3 | 3200: 6.25e-4 |
| MC paths (RMSE) | 10⁴: 8.93e-2 | 10⁵: 2.77e-2 | 3.16×10⁵: 1.70e-2 | 10⁶: 1.06e-2 | |

**Observed order** is the least-squares slope of log(error) against log(cost parameter). The fit uses
M = N ≥ 200 for both FD schemes (4 points), even N from 200 to 3200 for the lattice (5 points), and
all nine path counts from 10² to 10⁶ for Monte Carlo. For FD the parameter is N, with M = N refined
together. The work therefore grows as N², so per unit of work CN's order is 1, not 2.

### What the numbers say

* **Crank–Nicolson is the most accurate per unit of work here.** At M = N = 400 it already reaches
  8.2e-4 in 14 ms. The lattice needs N = 3200 (5.5 ms) to get about the same error. Extrapolating
  Monte Carlo's ½ rate, it would need roughly 10⁸ paths.
* **Implicit Euler's observed order is 1.20 rather than 1.** The error is a sum of an O(k) time term
  and an O(h²) space term, and the space term has not yet died out over this range. The slope between
  the last two points alone is 1.10.
* **The lattice error alternates with parity.** Because K = S0, even N puts the strike on a terminal
  node, and the error is almost exactly −2.0/N (N·error = −1.999 at N = 3200). Odd N puts the strike
  between nodes, and the error flips sign to about +1.75/N. The fit uses one parity only. A fit across
  both parities would be meaningless. Both series are stored in `results.json`.
* **Monte Carlo converges at order 0.49**, matching the expected ½. It is the only method whose error
  is random. Its RMSE comes from 20 independent seeds at each path count.
* **The PINN is accurate to about 0.2% at S0** (0.021 on a price of 10.45), with a max error of 0.035
  over [50, 150]. It took 70 s to train. Once trained, one evaluation takes 33 µs, and it gives the
  whole surface V(S, τ) at once. Training longer was not a cheap fix. In a trial run, tripling the
  L-BFGS budget (about 100 s total) only reduced the error at S0 from 0.021 to 0.015.

## Method notes

**Finite differences.** The grid is x = ln S on ln S0 ± 6σ√T (S from 30 to 332), with S0 on the
middle node. M must be even, so the coarsest grid is M = N = 26 rather than 25. Space uses
second-order central differences. Boundaries are Dirichlet: V = 0 at the low end and
V = S − K e^{−rτ} at the high end. Each θ-step solves a tridiagonal system with the Thomas algorithm.
The matrix is constant, so it is factored once and each step is one forward and one backward sweep.
NumPy has no banded solver and SciPy is deliberately not a dependency, so those sweeps are plain
Python loops. FD wall times therefore include interpreter overhead that the NumPy-vectorised lattice
and Monte Carlo do not pay.

**Rannacher start-up for CN.** The payoff max(S − K, 0) has a kink at K. Crank–Nicolson is
A-stable but not L-stable: it barely damps the high-frequency error the kink creates, which can then
oscillate and spoil second-order convergence. Following Rannacher, and Giles and Carter, the first
two CN steps are each replaced by two implicit-Euler half-steps, which damp those modes strongly.
For the diagonal refinement M = N in the table, this made almost no difference. There, the many
small time steps damp the oscillation anyway (5.10e-5 with the start-up, 5.06e-5 without). It matters
on grids with fine space and coarse time, where the ratio k/h² is large. `results.json` records
this ablation:

| M | N | Plain CN, error at S0 | CN + Rannacher, error at S0 |
|---|---|---|---|
| 1600 | 25 | 7.47e-2 | 1.33e-3 |
| 1600 | 100 | 6.50e-3 | 1.31e-4 |

**Lattice.** Standard CRR, with u = e^{σ√Δt}, d = 1/u, and risk-neutral p. Backward induction uses
one NumPy vector operation per time step.

**Monte Carlo.** S_T is sampled exactly from the lognormal law. Each normal draw Z is paired with
−Z. Each path count is run with 20 seeds (`numpy.random.default_rng([seed, paths])`). The reported
time is the mean over those seeds.

**PINN.** An MLP (2 → 64 → 64 → 64 → 1, tanh) represents V(x, τ)/K. Its inputs are mapped
affinely onto [−1, 1]. The loss is the mean-squared PDE residual (from autograd derivatives) on
random interior points, plus the payoff misfit at τ = 0 and the two Dirichlet boundary misfits.
Everything runs in float64 on CPU with fixed seeds. Training is 4000 Adam steps (learning rate
2e-3, cosine-annealed) on 2048 interior points that are resampled every step. Then L-BFGS (strong
Wolfe line search, 1000 iterations) polishes on one fixed set of 8192 interior points. The loss falls
from 3.6 to 1.3e-4 after Adam and to 6.3e-6 after L-BFGS. The loss curve in `results.json` is
subsampled to 196 points. The architecture and schedule were set once and not tuned for this
contract.

## Files

* `solvers.py`: closed form, θ-scheme FD with a Thomas solver, CRR lattice, antithetic MC, PINN.
* `run.py`: the study. It writes `results.json`.
* `results.json`: every measurement, plus metadata (parameters, hardware, versions, date, fit ranges).
* `requirements.txt`: pinned NumPy and PyTorch.
