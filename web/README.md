# SELENIA Web — Moon & Mars Sustainable Base Architecture Simulator (MVP)

**Live Demo:** https://selenia-web.vercel.app

An interactive browser-based systems trade-study simulator for **Moon (Shackleton Rim, 89.5°S · 365 Earth days)** and **Mars (Arcadia Planitia, 46.7°N · 780 sols)** surface bases, grounded in **NASA's Dec 17, 2026 Human Exploration Architecture** (57 Technology Gaps, Vol 02 Moon Base, Vol 03 Mars).

> **AI-Agent Disclosure:** An AI coding agent helped write the physics engine, unit tests, and Three.js renderer, and a 3-round adversarial AI review audited the physics and code before publication. **No aerospace engineer has reviewed it yet.** This is a conceptual trade-study MVP published to collect engineering critique — not flight-certified mission software.

## What It Models

- **Power & Extreme Events (`TG-0301`, `TG-0901/0902`):** 40 kWe NASA FSP nuclear reactors vs. sun-tracking solar arrays + Li-Ion storage across Shackleton's **120-hour polar winter topographic shadow** and Arcadia Planitia's **46.7°N seasonal insolation** (12-step/sol diurnal quadrature, Appelbaum-Flood clear-sky $\tau = 0.5$) + **60-sol perihelion global dust storm** ($\tau = 5.5$, $L_s \approx 252^\circ\text{–}284^\circ$).
- **Cryogenic Boil-Off & Active ZBO (`TG-1106`):** Separate LH₂/LOX (Moon 6:1) and CH₄/LOX (Mars 3.5:1) tanks with tank dry mass, $M^{2/3}$ surface-area ZBO cryocooler scaling, and differential passive MLI boil-off (showing how 20 K LH₂ boils off ~9× faster than LOX and strands off-ratio oxidizer without active ZBO).
- **Second-Law Multi-Temperature Radiators (`DN-028 L`):** Separate rejection loops for habitat (`285 K`), ISRU/ZBO (`305 K`), and FSP's own radiator (`385 K`, mass already inside NASA's `6.0 t` FSP spec — zero double-counting).
- **Stoichiometric ISRU & Regolith Excavation (`TG-0603/0606`):** Exact usable O/F stoichiometry (banking excess O₂ for crew), LCROSS `5.6 wt%` lunar vs. `40 wt%` Martian ice excavation mass, and strict mass conservation (unmet crew water/O₂ is automatically charged to Earth consumables).
- **Dust Mitigation (`TG-0801/0802`, `TG-0505`):** Sintered landing pad + dust shield mitigating both solar array decay (−85%) and radiator dust fouling (−80%).
- **3-Tier PMAD Priority:** Priority 1 = Crew Life Support → Priority 2 = Active ZBO Cryocooling (sheddable with proportional boil-off before blacking out crew) → Priority 3 = ISRU.

## Quick Start & Tests

```bash
npm install
npm test          # 11 pure-JS unit tests (src/engine/physics.js has zero DOM dependencies)
npm run dev       # Local Vite dev server
npm run build     # Production build (~2.3 MB total incl. 12 Blender .glb hero models & 6 WebP PBR maps)
```

## Explicit MVP Limitations

- Reports **Total Landed Mass** (hardware + cryo tanks + Earth consumables), not BVAD weighted Equivalent System Mass (ESM).
- Potable water (`3.5 kg/CM-day`) excludes hygiene/laundry loops; packaged food (`1.83 kg/CM-day`) is hydrated packaged mass per BVAD.
- Omits component MTBF / spares logistics, local LOLA boulder ray-tracing, and financial ROI estimates.
- The 3D viewport is a compressed visual schematic (real FSP reactors use ~1 km standoff or regolith berms).
