# SELENIA — Moon & Mars Sustainable Base Simulator (`v0.2`)

## Live Web Simulator (MVP)

- **Try it in your browser (zero install, ~2.3 MB):** https://selenia-web.vercel.app
- **Audited pure-JS physics engine:** [`web/src/engine/physics.js`](web/src/engine/physics.js) · [`web/src/engine/nasa_baselines.js`](web/src/engine/nasa_baselines.js) · [`web/tests/physics.test.mjs`](web/tests/physics.test.mjs) (`11/11` tests passing)
- **Web MVP docs & scope:** [`web/README.md`](web/README.md)

---


![SELENIA Moon and Mars base simulator title screen](docs/screenshots/mars-title.png)

**How can we design a sustainable Moon base (Shackleton Rim) and a sustainable Mars base (Arcadia Planitia) that are genuinely worth building for humanity — what breaks first, how much Earth resupply can local resources cut, and which hardware transfers directly from the Moon to Mars?**

SELENIA is an open **Godot 4.8 Forward+ PBR** engineering simulator combining both worlds inside one shared physics core, one shared hardware catalog, and seven headless automated test suites (`576/576` checks).

| Mars — Arcadia Planitia (Clear Sol 16) | Mars — 60-Sol Global Dust Storm (Sol 351) |
| --- | --- |
| ![Arcadia Planitia Mars base at Sol 16](docs/screenshots/mars-base-horizon.png) | ![Arcadia Planitia Mars base during global dust storm at Sol 351](docs/screenshots/mars-dust-storm.png) |

| Moon — Shackleton Rim Engineering | Mars 780-Sol Flight Log (Dust Storm Shaded) |
| --- | --- |
| ![Shackleton Rim Moon engineering mission](docs/screenshots/moon-engineering.png) | ![Mars 780-sol flight log showing orbital eccentricity and dust storm drop](docs/screenshots/mars-history.png) |

---

## Run it locally

Requires **Godot 4.8** (Forward+ / Vulkan):

```sh
git clone https://github.com/patrickpassosb/selenia-moon-mars.git
cd selenia-moon-mars
godot --headless --import
godot --path .
```

## Scenarios included

1. **Mars base · Arcadia Planitia (`780 sols`, `data/mars.json`)**
   - Survive a full 26-month Earth-Mars synodic window with **zero Earth resupply** inside a **75-tonne** landed cargo manifest.
   - Goals: keep 4 crew alive and sheltered in the lava tube, earn 100 science points, and produce **30,000 kg (30 t) of matched Methalox (`CH₄ + LOX`, 3.5:1 O₂:CH₄)** for the Mars Ascent Vehicle return flight.
   - **Global dust storm (`sols 320–380`):** A 60-sol global dust storm (`τ = 0.5 → 6.5`, MRO/Opportunity scale) cuts solar output to **15%** and engulfs the 3D scene in atmospheric dust haze. Solar-only bases fail or black out; NASA's **40 kWe Fission Surface Power** transfers directly from Moon to Mars with `0.0` blackout sols (`48.7 t` Methalox produced in our verified `75 t` reference run).
   - **Sabatier ISRU & buried ice:** Turns Martian atmospheric CO₂ + shallow buried Arcadia Planitia water ice (`~22–44 wt%`, modeled after Piqueux et al., *GRL* 2019, MRO/SHARAD) into CH₄ + LOX (`61.9 kWh/kg CH₄` / `~12.4 kWh/kg` total propellant, NASA Mars DRA 5.0 `NASA/SP-2009-566`).
2. **Lunar industry · Shackleton (`60 days`, `data/industry.json`)**
   - Compare importing 18 tonnes of paving material from Earth against launching a local regolith sintering plant (grounded in NASA Nov 2024 12–15 t cargo landers and ESA PAVER).
3. **Moon engineering · Shackleton (`30 days`, `data/engineering.json`)**
   - Design a fixed-loadout `70 t` polar outpost: balance 40 kWe fission cooling (`Q = ε·σ·A·(T⁴ − T_sink⁴)`), polar sunlight windows, ice mining (`75%` recovery), water electrolysis (`55 + 15 kWh/kg H₂`, US DOE 2022), cave radiation shelter, and 6:1 LOX/LH₂ propellant production.
4. **Assisted walkthrough, Explore working base, Free sandbox** — guided and open-ended lunar modes.

## Sources, limits, and transparency

- **Public sources:** NASA BVAD (`NASA/TP-2015-218570/REV2`, crew O₂/H₂O baselines), NASA/DOE Fission Surface Power (`40 kWe` scale), NASA Mars DRA 5.0 (`NASA/SP-2009-566`, Sabatier ISRU), Piqueux et al. (*GRL* 2019, MRO/SHARAD shallow Arcadia ice), US DOE 2022 PEM electrolysis benchmark, ESA PAVER, and NASA Nov 2024 Artemis cargo lander mass range.
- **Explicit simplifications:** Half-sol step model on Mars and hourly step model on Moon; omits solar-panel dust deposition, cryogenic propellant boil-off, mechanical wear/spares, communication latency, and crew psychology. Deposit grades, local cave geometry, and prices are illustrative scenario inputs, not mission-certified specs.
- **AI disclosure:** An AI coding agent helped build the physics baseline, 3D shaders, and headless tests. No aerospace engineer has reviewed the model yet.

## Automated verification (`576/576` checks)

```sh
godot --headless --script scripts/tests/test_sim.gd          # 156 checks
godot --headless --script scripts/tests/test_session.gd      # 71 checks
godot --headless --script scripts/tests/test_guide.gd        # 82 checks
godot --headless --script scripts/tests/test_engineering.gd  # 103 checks
godot --headless --script scripts/tests/test_operations.gd   # 25 checks
godot --headless --script scripts/tests/test_industry.gd     # 102 checks
godot --headless --script scripts/tests/test_mars.gd         # 37 checks
```

## Assets & License

- Code: Apache-2.0.
- Textures: Poly Haven CC0 (`regolith`, `basalt`, `metal`, `foil`).
- Fonts: Adwaita Sans & Mono (SIL Open Font License, see `assets/fonts/LICENSE`).
