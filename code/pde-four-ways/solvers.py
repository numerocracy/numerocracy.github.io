"""Four ways to price a European call under Black-Scholes.

Every solver prices the same contract, described by `Contract`:

* `bs_closed_form`  - the analytic Black-Scholes formula (the ground truth);
* `fd_theta`        - theta-scheme finite differences on the PDE in x = ln S
                      (Crank-Nicolson with Rannacher start-up, or implicit Euler);
* `crr_lattice`     - the Cox-Ross-Rubinstein binomial tree;
* `mc_antithetic`   - Monte Carlo with exact GBM sampling and antithetic variates;
* `train_pinn`      - a physics-informed neural network, evaluated by `pinn_price`.

Throughout, tau = T - t is time to expiry, so the pricing PDE runs forward in tau:

    V_tau = a V_xx + b V_x - r V,   a = sigma^2 / 2,   b = r - q - sigma^2 / 2,

with initial condition V(x, 0) = max(e^x - K, 0).
"""

from __future__ import annotations

import math
import time
from dataclasses import dataclass

import numpy as np
import torch
from torch import nn


@dataclass(frozen=True)
class Contract:
    """A European call and the Black-Scholes market it lives in."""

    S0: float = 100.0
    K: float = 100.0
    r: float = 0.05
    q: float = 0.0
    sigma: float = 0.2
    T: float = 1.0

    @property
    def diffusion(self) -> float:
        """Coefficient a of V_xx in the log-price PDE."""
        return 0.5 * self.sigma**2

    @property
    def drift(self) -> float:
        """Coefficient b of V_x in the log-price PDE."""
        return self.r - self.q - 0.5 * self.sigma**2


# --------------------------------------------------------------------------- #
# 1. Closed form                                                              #
# --------------------------------------------------------------------------- #

_erf = np.vectorize(math.erf, otypes=[float])


def norm_cdf(z: np.ndarray | float) -> np.ndarray:
    """Standard normal CDF, Phi(z) = (1 + erf(z / sqrt 2)) / 2."""
    return 0.5 * (1.0 + _erf(np.asarray(z, dtype=float) / math.sqrt(2.0)))


def bs_closed_form(c: Contract, S: np.ndarray | float, tau: float | None = None) -> np.ndarray:
    """Black-Scholes call price at spot(s) S with time to expiry tau (default T)."""
    tau = c.T if tau is None else tau
    S = np.asarray(S, dtype=float)
    vol = c.sigma * math.sqrt(tau)
    d1 = (np.log(S / c.K) + (c.r - c.q + 0.5 * c.sigma**2) * tau) / vol
    d2 = d1 - vol
    return S * math.exp(-c.q * tau) * norm_cdf(d1) - c.K * math.exp(-c.r * tau) * norm_cdf(d2)


# --------------------------------------------------------------------------- #
# 2. Finite differences                                                       #
# --------------------------------------------------------------------------- #


class TridiagonalLU:
    """LU factors of a constant-coefficient tridiagonal matrix (Thomas algorithm).

    The matrix has `sub` below, `diag` on and `sup` above the diagonal. Factoring
    once and reusing the factors makes each time step a single O(n) sweep.
    """

    def __init__(self, n: int, sub: float, diag: float, sup: float) -> None:
        pivots = [diag]
        multipliers = [0.0]
        for _ in range(1, n):
            m = sub / pivots[-1]
            multipliers.append(m)
            pivots.append(diag - m * sup)
        self._mult = multipliers
        self._inv_pivot = [1.0 / p for p in pivots]
        self._sup = sup

    def solve(self, rhs: np.ndarray) -> np.ndarray:
        """Solve A x = rhs by forward elimination and back substitution."""
        y = rhs.tolist()
        mult, inv_pivot, sup = self._mult, self._inv_pivot, self._sup
        n = len(y)
        for i in range(1, n):
            y[i] -= mult[i] * y[i - 1]
        y[-1] *= inv_pivot[-1]
        for i in range(n - 2, -1, -1):
            y[i] = (y[i] - sup * y[i + 1]) * inv_pivot[i]
        return np.array(y)


def fd_theta(
    c: Contract,
    M: int,
    N: int,
    theta: float,
    rannacher_steps: int = 0,
    half_width: float = 6.0,
) -> tuple[np.ndarray, np.ndarray]:
    """Theta-scheme finite differences for the call price at tau = T.

    The grid is x_j = ln S0 + (j - M/2) h, j = 0..M, spanning ln S0 +/- half_width
    * sigma * sqrt(T), so S0 is the middle node (M must be even). Space uses
    second-order central differences; time uses N steps of the theta scheme
    (theta = 1/2 is Crank-Nicolson, theta = 1 is implicit Euler). Boundaries are
    Dirichlet: V = 0 at the low end and V = S e^{-q tau} - K e^{-r tau} at the high end.

    With `rannacher_steps = m`, the first m time steps are each replaced by two
    implicit-Euler half steps. This damps the high-frequency error that the
    payoff kink excites, which Crank-Nicolson alone would not damp.

    Returns the spot grid S_j and the prices V_j at tau = T.
    """
    if M % 2:
        raise ValueError("M must be even so that S0 sits on a grid node")
    if rannacher_steps > N:
        raise ValueError("rannacher_steps cannot exceed N")

    L = half_width * c.sigma * math.sqrt(c.T)
    h = 2.0 * L / M
    x = math.log(c.S0) + h * (np.arange(M + 1) - M // 2)
    S = np.exp(x)

    a, b, r = c.diffusion, c.drift, c.r
    lo = a / h**2 - b / (2 * h)  # weight of V_{j-1} in the operator L
    mid = -2 * a / h**2 - r  # weight of V_j
    hi = a / h**2 + b / (2 * h)  # weight of V_{j+1}

    def upper_boundary(tau: float) -> float:
        return S[-1] * math.exp(-c.q * tau) - c.K * math.exp(-c.r * tau)

    k = c.T / N
    schedule = [(k / 2, 1.0)] * (2 * rannacher_steps) + [(k, theta)] * (N - rannacher_steps)
    factors: dict[tuple[float, float], TridiagonalLU] = {}

    V = np.maximum(S - c.K, 0.0)
    tau = 0.0
    for dt, th in schedule:
        if (dt, th) not in factors:
            factors[(dt, th)] = TridiagonalLU(
                M - 1, -th * dt * lo, 1.0 - th * dt * mid, -th * dt * hi
            )
        explicit = (1.0 - th) * dt
        rhs = V[1:-1] + explicit * (lo * V[:-2] + mid * V[1:-1] + hi * V[2:])
        v_top_new = upper_boundary(tau + dt)
        rhs[-1] += th * dt * hi * v_top_new  # low boundary is V = 0: no term
        V = np.concatenate(([0.0], factors[(dt, th)].solve(rhs), [v_top_new]))
        tau += dt
    return S, V


# --------------------------------------------------------------------------- #
# 3. Binomial lattice                                                         #
# --------------------------------------------------------------------------- #


def crr_lattice(c: Contract, N: int) -> float:
    """Cox-Ross-Rubinstein binomial price with N steps (vectorised backward induction)."""
    dt = c.T / N
    up = math.exp(c.sigma * math.sqrt(dt))
    p_up = (math.exp((c.r - c.q) * dt) - 1.0 / up) / (up - 1.0 / up)
    disc = math.exp(-c.r * dt)

    S_T = c.S0 * up ** (2.0 * np.arange(N + 1) - N)
    V = np.maximum(S_T - c.K, 0.0)
    for _ in range(N):
        V = disc * (p_up * V[1:] + (1.0 - p_up) * V[:-1])
    return float(V[0])


# --------------------------------------------------------------------------- #
# 4. Monte Carlo                                                              #
# --------------------------------------------------------------------------- #


def mc_antithetic(c: Contract, n_paths: int, rng: np.random.Generator) -> float:
    """Monte Carlo price from n_paths terminal prices (n_paths/2 antithetic pairs).

    S_T is sampled exactly, S_T = S0 exp((r - q - sigma^2/2) T + sigma sqrt(T) Z),
    and each draw Z is paired with -Z.
    """
    z = rng.standard_normal(n_paths // 2)
    drift = (c.r - c.q - 0.5 * c.sigma**2) * c.T
    vol = c.sigma * math.sqrt(c.T)
    payoff_plus = np.maximum(c.S0 * np.exp(drift + vol * z) - c.K, 0.0)
    payoff_minus = np.maximum(c.S0 * np.exp(drift - vol * z) - c.K, 0.0)
    return math.exp(-c.r * c.T) * 0.5 * float(np.mean(payoff_plus + payoff_minus))


# --------------------------------------------------------------------------- #
# 5. Physics-informed neural network                                          #
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class PinnConfig:
    """Network size, collocation budget and optimiser schedule for `train_pinn`."""

    hidden: int = 64
    depth: int = 3
    half_width: float = 6.0  # same spatial domain as the finite-difference grid
    n_interior: int = 2048
    n_initial: int = 512
    n_boundary: int = 256
    adam_iters: int = 4000
    adam_lr: float = 2e-3
    lbfgs_iters: int = 1000
    seed: int = 0


class PricingNet(nn.Module):
    """MLP for V(x, tau) / K, with inputs mapped affinely onto [-1, 1]^2."""

    def __init__(self, c: Contract, cfg: PinnConfig) -> None:
        super().__init__()
        self.x_mid = math.log(c.S0)
        self.x_half = cfg.half_width * c.sigma * math.sqrt(c.T)
        self.T = c.T
        layers: list[nn.Module] = []
        width_in = 2
        for _ in range(cfg.depth):
            layers += [nn.Linear(width_in, cfg.hidden), nn.Tanh()]
            width_in = cfg.hidden
        layers.append(nn.Linear(width_in, 1))
        self.mlp = nn.Sequential(*layers)

    def forward(self, x: torch.Tensor, tau: torch.Tensor) -> torch.Tensor:
        x_scaled = (x - self.x_mid) / self.x_half
        tau_scaled = 2.0 * tau / self.T - 1.0
        return self.mlp(torch.stack([x_scaled, tau_scaled], dim=-1)).squeeze(-1)


@dataclass
class PinnResult:
    """A trained network plus its training history."""

    model: PricingNet
    loss_curve: list[tuple[int, float]]
    train_time_s: float


def _pinn_loss(model: PricingNet, c: Contract, pts: dict[str, torch.Tensor]) -> torch.Tensor:
    """Mean-squared PDE residual + initial-condition + boundary-condition misfit (units of K)."""
    x = pts["x"].requires_grad_(True)
    tau = pts["tau"].requires_grad_(True)
    u = model(x, tau)
    u_x, u_tau = torch.autograd.grad(u.sum(), (x, tau), create_graph=True)
    (u_xx,) = torch.autograd.grad(u_x.sum(), x, create_graph=True)
    residual = u_tau - (c.diffusion * u_xx + c.drift * u_x - c.r * u)

    x0 = pts["x0"]
    u0_target = torch.clamp(torch.exp(x0) - c.K, min=0.0) / c.K
    initial = model(x0, torch.zeros_like(x0)) - u0_target

    tau_b = pts["tau_b"]
    x_lo = torch.full_like(tau_b, model.x_mid - model.x_half)
    x_hi = torch.full_like(tau_b, model.x_mid + model.x_half)
    u_hi_target = (torch.exp(x_hi - c.q * tau_b) - c.K * torch.exp(-c.r * tau_b)) / c.K
    lower = model(x_lo, tau_b)
    upper = model(x_hi, tau_b) - u_hi_target

    return (
        residual.pow(2).mean()
        + initial.pow(2).mean()
        + 0.5 * (lower.pow(2).mean() + upper.pow(2).mean())
    )


def _sample_points(
    model: PricingNet, c: Contract, cfg: PinnConfig, gen: torch.Generator, scale: int = 1
) -> dict[str, torch.Tensor]:
    """Uniform random collocation points on the (x, tau) rectangle and its edges."""

    def uniform(n: int, lo: float, hi: float) -> torch.Tensor:
        return lo + (hi - lo) * torch.rand(n, generator=gen, dtype=torch.float64)

    x_lo, x_hi = model.x_mid - model.x_half, model.x_mid + model.x_half
    return {
        "x": uniform(scale * cfg.n_interior, x_lo, x_hi),
        "tau": uniform(scale * cfg.n_interior, 0.0, c.T),
        "x0": uniform(scale * cfg.n_initial, x_lo, x_hi),
        "tau_b": uniform(scale * cfg.n_boundary, 0.0, c.T),
    }


def train_pinn(c: Contract, cfg: PinnConfig = PinnConfig()) -> PinnResult:
    """Train a PINN in float64 on CPU: Adam on fresh points each step, then L-BFGS.

    Adam resamples the collocation points every iteration (cheap regularisation);
    L-BFGS then polishes on one fixed, four-times-larger point set.
    """
    torch.manual_seed(cfg.seed)
    gen = torch.Generator().manual_seed(cfg.seed)
    model = PricingNet(c, cfg).double()
    curve: list[tuple[int, float]] = []
    start = time.perf_counter()

    adam = torch.optim.Adam(model.parameters(), lr=cfg.adam_lr)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(adam, T_max=cfg.adam_iters)
    for it in range(cfg.adam_iters):
        adam.zero_grad()
        loss = _pinn_loss(model, c, _sample_points(model, c, cfg, gen))
        loss.backward()
        adam.step()
        schedule.step()
        curve.append((it, loss.item()))

    fixed = _sample_points(model, c, cfg, gen, scale=4)
    lbfgs = torch.optim.LBFGS(
        model.parameters(),
        max_iter=cfg.lbfgs_iters,
        history_size=50,
        tolerance_grad=1e-12,
        tolerance_change=1e-15,
        line_search_fn="strong_wolfe",
    )

    def closure() -> torch.Tensor:
        lbfgs.zero_grad()
        loss = _pinn_loss(model, c, fixed)
        loss.backward()
        curve.append((len(curve), loss.item()))
        return loss

    lbfgs.step(closure)
    return PinnResult(model, curve, time.perf_counter() - start)


def pinn_price(model: PricingNet, c: Contract, S: np.ndarray | float, tau: float | None = None) -> np.ndarray:
    """Evaluate a trained PINN at spot(s) S and time to expiry tau (default T)."""
    tau = c.T if tau is None else tau
    x = torch.log(torch.as_tensor(np.atleast_1d(S), dtype=torch.float64))
    with torch.no_grad():
        u = model(x, torch.full_like(x, tau))
    return c.K * u.numpy()
