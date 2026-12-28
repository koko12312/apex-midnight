# APEX MIDNIGHT — Project Memory

## Project Overview
- **Location:** `c:\Users\dsagh\OneDrive\Desktop\html\Games\apex-midnight`
- **Stack:** Vite + TypeScript + Three.js + Capacitor (Android APK target)
- **Theme:** NFS Night-City wet-asphalt neon visuals + Forza Horizon simcade 4-wheel physics

## Completed Steps
- **Step 1 (In Progress -> Finishing npm install):**
  - Created `package.json`, `tsconfig.json`, `vite.config.ts`, `capacitor.config.ts`, `index.html`, `.github/workflows/build-apk.yml`.
  - Created shared contracts: `src/types/game.ts`, `src/data/cars.ts` (6 cars, upgrade tiers/costs, visual catalogs, Forza PI calculator), `src/state/SaveManager.ts` (localStorage persistence, $15,000 starter credits).
  - Started `npm.cmd install`.

- **Step 2 (Done):**
  - Physics & AI: `src/physics/VehiclePhysics.ts`, `src/ai/AIRacer.ts`
  - World & VFX: `src/world/ProceduralTextures.ts`, `src/world/Track.ts`, `src/world/CityBuilder.ts`, `src/effects/EffectsManager.ts`
  - Cars, Garage & Audio: `src/vehicles/CarMeshBuilder.ts`, `src/vehicles/GLBCarLoader.ts`, `src/vehicles/GarageScene.ts`, `src/audio/AudioEngine.ts`
  - Input & UI: `src/input/InputManager.ts`, `src/ui/styles.css`, `src/ui/HUD.ts`, `src/ui/MenuAndGarageUI.ts`
  - All 4 subagent modules compiled cleanly under strict `tsc --noEmit`.

- **Step 3 (Done):**
  - Integrated `src/core/ChaseCamera.ts`, `src/core/GameEngine.ts`, and `src/main.ts`.
  - `npx.cmd tsc --noEmit` passed with 0 errors.
  - `npm.cmd run build` produced `dist/` bundle cleanly.
  - `npx.cmd cap add android` & `npx.cmd cap sync android` scaffolded `android/` Gradle project.

- **Step 4 (Done):**
  - Verified live in Chrome (`http://localhost:5173`): Main Menu, 3D Garage & Upgrades, Visuals, Pro Tuning, Street Race driving/drifting, and Mobile Landscape (`844x390`) touch HUD.
  - Fixed initial canvas sizing (`#game-canvas` full viewport), mobile tachometer overlap (bottom-center on mobile landscape), tire smoke color/opacity, and inline SVG favicon.
  - Re-verified all 4 fixes in Chrome: zero console errors, zero 404s, clean 3D rendering and responsive HUD.

- **Step 5 (Done):**
  - Stopped temporary QA dev server and finalized project memory.
