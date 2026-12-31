# SELENIA — Design System (`DESIGN.md`)

## Direction Contract
- **THESIS:** SELENIA is an orbital and surface flight-telemetry instrument, never a SaaS marketing dashboard. It refuses glowing cyan/emerald gradients, pill-inside-card glass clutter, and decorative sci-fi neon.
- **OWN-WORLD:** SpaceX Crew Dragon flight displays × NASA JPL mission telemetry × Dieter Rams industrial restraint. 95% achromatic carbon monochrome (`#09090b` obsidian, `#111215` matte instrument panel, `#181a1f` hover/active fill, `rgba(255,255,255,0.12)` 1px precision hairlines, `#f4f4f5` crisp bone-white ink, `#a1a1aa` secondary labels).
- **COLOR HYGIENE:** A healthy aerospace instrument is calm and neutral. Color is strictly semantic—never decorative:
  - Nominal / Primary CTA: **Bone White `#f4f4f5`** on obsidian `#09090b` (zero gradients, zero colored drop-shadows).
  - Confirmed Nominal Signal: small restrained **Signal Green `#22c55e`** indicator dot / status text only.
  - Caution / Degraded: **Industrial Amber `#eab308`** signal only.
  - Mission Failure / Fault: **Flight-Warning Red `#ef4444`** signal and hairline rule only.
- **TYPOGRAPHY:** `Barlow` (DIN-proportioned industrial aerospace sans for headings & UI controls) paired with `JetBrains Mono` strictly for tabular numerical telemetry, coordinates, mass, power, and units (`font-variant-numeric: tabular-nums`).
- **GEOMETRY:** Architectural sharp corners (`border-radius: 2px–4px` max), flush hairline-divided telemetry tables instead of nested rounded cards, zero `backdrop-filter` mud over high-contrast data, zero neon glows.
- **FIRST VIEWPORT (`1200×675` & `1440×900`):** Full-bleed 3D NASA Moon/Mars globe or 3D surface base fills 100% of the screen; a flush `44px` top instrument bar, a crisp `292px` left telemetry rail fitting 100% above the fold with zero clipped rows, and a single-row bottom architecture selector bar.

## Tokens
- `--bg-void: #050608`
- `--panel-bg: rgba(12, 13, 16, 0.92)`
- `--panel-solid: #0d0e11`
- `--panel-elevated: #15171c`
- `--line: rgba(255, 255, 255, 0.11)`
- `--line-strong: rgba(255, 255, 255, 0.24)`
- `--ink: #f4f4f5`
- `--ink-2: #a1a1aa`
- `--ink-3: #71717a`
- `--sig-ok: #22c55e`
- `--sig-warn: #eab308`
- `--sig-fail: #ef4444`
- `--radius: 3px`
