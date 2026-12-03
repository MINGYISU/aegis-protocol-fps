# AEGIS PROTOCOL — 3D WebGL2 First-Person Shooter

> **Attribution & Credits**
> Created by **Antigravity** powered by **Gemini 4**, with repository maintenance and contributions by **MINGYI SU**.

**AEGIS PROTOCOL** is a zero-dependency, browser-based 3D first-person arena shooter built with pure **WebGL2**, **ES Modules**, and procedural **Web Audio** synthesis.

## Live Demo (GitHub Pages)
Once GitHub Pages is enabled on this repository, play directly in the browser at:
`https://MINGYISU.github.io/aegis-protocol-fps/`

## Features
- **Custom WebGL2 3D Renderer**: Hemisphere ambient + directional lighting, up to 8 dynamic point lights (reactor core, muzzle flashes, explosions, pickups), exponential distance fog, procedural textures, contact shadow discs, additive tracer/particle pass, and depth-cleared first-person weapon viewmodels.
- **Multi-Tiered Cyber-Foundry Arena**: 64m × 64m arena with central elevated reactor platform, 4 ramp approaches, elevated East/West catwalks, cover blocks, and 4 respawning tactical pickups (`Medkit`, `Shield Cell`, `Ammo Cache`, `Overdrive`).
- **3 Distinct Weapons**:
  - `[1]` **VX-9 PULSE** — Full-auto tactical carbine (2.0× headshot multiplier)
  - `[2]` **SG-4 BREACHER** — 8-pellet combat scattergun (1.6× headshot multiplier)
  - `[3]` **XR-77 RAIL LANCE** — Piercing ion railgun (2.2× headshot multiplier, penetrates aligned enemies)
- **4 Enemy Archetypes & Wave Director**: `VEX-1 Skirmisher` drones, `Striker Unit` troopers, `Blitz Stalker` melee rushers, and `Aegis Juggernaut` heavy walkers across 3 difficulty modes (`Operative`, `Veteran`, `Nightmare`).
- **Tactical HUD**: Player-oriented radar minimap, reactive crosshair & hitmarkers, directional damage arcs, floating enemy health bars, combo multiplier, and local high-score persistence.

## Controls
- **WASD**: Move
- **Shift**: Sprint
- **Space**: Jump
- **Q / F**: Tactical Dash (2 charges)
- **C / Ctrl**: Crouch
- **Left Click**: Fire
- **Right Click**: Aim Down Sights (ADS)
- **R**: Reload
- **1 / 2 / 3 / Scroll**: Switch Weapon
- **Esc**: Pause & Settings

## Run Locally & Test
```bash
npm test      # Run unit tests via Node's built-in test runner
npm run dev   # Start local server at http://127.0.0.1:5173
```
