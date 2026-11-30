# Arpit Kumar · Computational Science Portfolio

A static site (plain HTML, CSS and JavaScript, no build step), made for the Digital Portfolio section of the Harvard CSE application.

## Structure

```
index.html                         homepage: statement, work, methods matrix, institutions, log, path, contact
work/stark-proximity-gaps/         01  Where STARK proofs break (coding theory, finite fields, Lean)
work/order-book-gru/               02  Reading the order book (GRU, real-time inference)
work/signal-in-noise/              03  Signal at correlation 0.05 (AlphaNova, CrunchDAO)
work/pricing-randomness/           04  Pricing randomness (Black–Scholes, lattice widget, GARCH)
work/motor-saathi/                 05  Motor Saathi (multilingual voice agent)
assets/css/site.css                design system: ink / paper / signal-blue; Oswald, Mona Sans, JetBrains Mono
assets/js/dither.js                every image is a live simulation, Bayer-dithered (OU ensemble, roots of unity, order book, ...)
assets/js/site.js                  theme toggle, scroll reveal, log filters, KaTeX
404.html, .nojekyll                GitHub Pages plumbing
```

Each case study follows the same template: **Problem → Why it got personal → Approach → The mathematics, in plain words → Results → What I learned → References.**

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

## Links for the Harvard "Upload Link" form

Use full URLs, not shorteners (the form asks for this). Replace `BASE` with the address you deploy to:

- `BASE/` (the whole portfolio)
- `BASE/work/stark-proximity-gaps/`
- `BASE/work/order-book-gru/`
- `BASE/work/signal-in-noise/`
- `BASE/work/pricing-randomness/`
- `BASE/work/motor-saathi/`
