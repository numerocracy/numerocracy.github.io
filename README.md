# Arpit Kumar · Computational Science Portfolio

A static site (plain HTML, CSS and JavaScript, no build step), made for the Digital Portfolio section of the Harvard CSE application.

## Structure

```
index.html                         Numerocracy: work, methods, impact, writing, log, about
work/stark-proximity-gaps/         01  Where STARK proofs break (provably.fast / Bunker)
work/order-book-gru/               02  Reading the order book (Wunder Fund Alpha Connectome)
work/signal-in-noise/              03  Signal at correlation 0.05 (AlphaNova, CrunchDAO)
work/pricing-randomness/           04  Pricing randomness (Black–Scholes, lattice widget, GARCH)
work/motor-saathi/                 05  Motor Saathi (Build for Bharat, Round 2)
work/pde-four-ways/                06  One PDE, four solvers (FD, lattice, Monte Carlo, PINN)
code/pde-four-ways/                the study's source: solvers.py, run.py, results.json (see its README)
writing/circle/                    Circle thesis, rendered on-site from thesis.md
writing/read/?d=<slug>             PDF reader for research notes in writing/pdf/
assets/css/site.css                design system: ink / paper / signal-blue; Oswald, Mona Sans, JetBrains Mono
assets/js/dither.js                every image is a live simulation, Bayer-dithered
assets/js/site.js                  theme toggle, scroll reveal, log filters, KaTeX
```

Each case study follows the same template: **Problem → Approach → The mathematics, in plain words → Code & engineering (excerpt, facts, reproduce box) → Results → What it's useful for → Learnings → References.**

To add a research note: drop `writing/pdf/<slug>.pdf`, add an entry to `DOCS` in `writing/read/index.html`, and link `writing/read/?d=<slug>` from the homepage.

## Preview locally

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173.

## Deploy on GitHub Pages

The repository name decides the address:

| Option | Repository | Address |
|---|---|---|
| Your existing account | `Pseud0n1nja/pseud0n1nja.github.io` | https://pseud0n1nja.github.io |
| A new organisation called `numerocracy` (free; create it at github.com/organizations/plan) | `numerocracy/numerocracy.github.io` | https://numerocracy.github.io |
| A project repo on your account | `Pseud0n1nja/portfolio` | https://pseud0n1nja.github.io/portfolio/ |

(`arpitkumar.github.io` isn't possible: the GitHub username `arpitkumar` belongs to someone else.)

All links are relative, so the site works at any of these addresses. Only `404.html` assumes the site is served from the domain root.

## Live

https://numerocracy.github.io (source: github.com/numerocracy/numerocracy.github.io, deployed from `main`)

## Links for the Harvard "Upload Link" form

Use full URLs, not shorteners (the form asks for this):

- https://numerocracy.github.io/ (the whole portfolio)
- https://numerocracy.github.io/work/stark-proximity-gaps/
- https://numerocracy.github.io/work/order-book-gru/
- https://numerocracy.github.io/work/signal-in-noise/
- https://numerocracy.github.io/work/pricing-randomness/
- https://numerocracy.github.io/work/motor-saathi/
- https://numerocracy.github.io/work/pde-four-ways/

## Updating

Edit, then `git commit` and `git push`. GitHub Pages rebuilds in about a minute.
