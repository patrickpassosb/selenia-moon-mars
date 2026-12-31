# SELENIA v0.7 — 3D Moon & Mars Base Feasibility Instrument

**Live Demo:** https://selenia-web.vercel.app

A physics-grounded 3D NASA orbital globe and surface base simulator for **11 real candidate Moon & Mars landing sites** (6 Lunar South Pole sites + 5 Mars latitude-gradient sites), anchored in **NASA LRO/LOLA/Diviner**, **NASA Mars Trek/MOLA**, and **NASA's Dec 17, 2026 Human Exploration Architecture** (57 Technology Gaps, Vol 02 Moon Base, Vol 03 Mars).

> **AI-Agent Disclosure:** An AI coding agent helped write the physics engine, unit tests, and Three.js renderers, and independent cold-context adversarial reviews audited the physics and code before publication. This is an open conceptual engineering trade-study tool published to collect aerospace critique — not flight-certified mission software.

## What It Models

- **3D NASA Planetary Globe (`PlanetaryGlobe.js`):** Real NASA SVS CGI Moon Kit albedo & LOLA DEM relief, NASA Moon Trek LOLA color elevation, mathematically reprojected South Pole LRO Diviner Depth-to-Ice-Table, SpaceX Lunarlink 3D polar relay constellation, plus NASA Mars Trek Viking color, MOLA elevation, Rayleigh atmosphere, and `30°N` water-ice boundary ring.
- **3D Surface Base & Authentic Vehicles (`OffworldScene.js` + `StarshipMesh.js`):** Seamless Orbit ↔ Surface dive into a clickable 3D surface base featuring a flapless white thermal / matte-black-skirt **SpaceX Artemis III Starship HLS** on the Moon and a brushed 304L stainless + TPS + 4-flap **SpaceX Starship Block 3** on Mars, with live hardware inspector cards for every subsystem.
- **Conservative Lunar Ice & Diviner Ice Table (`TG-0603/0606`):** Defaults to a conservative **1.0 wt%** average PSR water-ice concentration (~100 kg dirt/kg H₂O) rather than extrapolating Cabeus's extreme **5.6 wt%** LCROSS pocket across the South Pole, and enforces the LRO Diviner **>2.5 m** shallow stability cutoff (e.g., Malapert Summit).
- **Power & Extreme Events (`TG-0301`, `TG-0901/0902`):** Site-specific lunar polar sunlight & winter shadows (from Shackleton's 120 h shadow to Cabeus's permanent darkness), Martian latitude insolation (12-step/sol diurnal quadrature, Appelbaum-Flood clear-sky $\tau = 0.5$) + **60-sol perihelion global dust storm** ($\tau = 5.5$).
- **Cryogenic Boil-Off & Active ZBO (`TG-1106`):** Separate LH₂/LOX (Moon 6:1) and CH₄/LOX (Mars 3.5:1) tanks with tank dry mass, $M^{2/3}$ ZBO cryocooler scaling, and differential passive MLI boil-off.
- **Second-Law Multi-Temperature Radiators (`DN-028 L`) & 3-Tier PMAD Priority:** Separate rejection loops (`285 K` hab, `305 K` ISRU/ZBO, `385 K` FSP inside NASA's `6.0 t` FSP mass), prioritizing Crew Life Support → Active ZBO → ISRU.

## Quick Start & Tests

```bash
npm install
npm test          # 18 pure-JS unit tests (src/engine/physics.js has zero DOM dependencies)
npm run dev       # Local Vite dev server
npm run build     # Production build (code-split Three.js vendor chunk + NASA 2K textures + GLB models)
```

## Explicit Limitations

- Reports **Total Landed Mass** (hardware + cryo tanks + Earth consumables), not BVAD weighted Equivalent System Mass (ESM).
- Potable water (`3.5 kg/CM-day`) excludes hygiene/laundry loops; packaged food (`1.83 kg/CM-day`) is hydrated packaged mass per BVAD.
- Omits component MTBF / spares logistics, local LOLA boulder ray-tracing, and financial ROI estimates.
- The 3D Surface viewport is a compressed visual schematic (real FSP reactors use ~1 km standoff or regolith berms).
