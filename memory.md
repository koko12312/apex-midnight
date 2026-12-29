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

- **GitHub Repo & Updatable Signed APK Releases (Done):**
  - Generated permanent 25-year PKCS12 release keystore (`android/app/apex-midnight-signing.p12`) and wired `signingConfigs.release` + monotonic `VERSION_CODE` / `VERSION_NAME` in `android/app/build.gradle`.
  - Created GitHub repo `https://github.com/koko12312/apex-midnight` and pushed `main`.
  - Verified GitHub Actions run `#52386033296` succeeded across all steps and published `ApexMidnight-v1.0.0.3.apk` (3.21 MB) to `https://github.com/koko12312/apex-midnight/releases/tag/v1.0.0.3`.

## v2.0 Upgrade (Real-Life Cars, Factory Telemetry/Audio, Downtown Miami OSM + Poly Haven PBR/HDRI)
- **Step 1 (Done):**
  - Downloaded & verified all 9 real-life `.glb` cars (`miata.glb`, `e30_m3.glb`, `s15.glb`, `porsche_930.glb`, `skyline_r34.glb`, `porsche_992.glb`, `ferrari_458.glb`, `centenario.glb`, `mclaren_p1.glb`).
  - Downloaded & verified Poly Haven CC0 1K HDRIs (`shanghai_bund_1k.hdr`, `golden_bay_1k.hdr`) and PBR texture sets (`asphalt_02`, `asphalt_track`, `concrete_wall_006`, `brick_pavement_02`).
  - Baked real Downtown Miami / Biscayne Bay OpenStreetMap data (`public/assets/map/miami_osm.json`: 414 real buildings, 264 roads).
  - Updated `src/types/game.ts`, `src/data/cars.ts`, and `src/state/SaveManager.ts` with real factory specs and save migration.

- **Step 2 & Step 3 (Done):**
  - Upgraded `VehiclePhysics.ts` & `AIRacer.ts` (real per-car wheelRadiusM, frontalAreaM2, weight distribution, yawInertiaFactor, turbo lag, McLaren P1 hybrid e-motor fill, ATTESA AWD, US right-hand lane AI).
  - Built `RealTextures.ts`, updated `Track.ts` (Downtown Miami / Biscayne Bay right-hand loop), and built `OSMCityBuilder.ts` (414 real extruded OSM buildings merged into 4 draw calls + Poly Haven PBR asphalt/concrete/brick + Biscayne Bay water + Miami palms).
  - Upgraded `GLBCarLoader.ts` (GLB caching, auto orientation/scaling, 4-wheel separation, clearcoat paint override, Miata pop-up headlights), `GarageScene.ts` (Poly Haven `golden_bay_1k.hdr` IBL), and `AudioEngine.ts` (12 authentic firing-order engine profiles).
  - Upgraded `MenuAndGarageUI.ts` & `styles.css` (real car year/engine/transmission/notes, Miata pop-up toggle, attributions, mobile tachometer fix).
  - Integrated into `GameEngine.ts`, bumped `package.json` to `1.1.0`, passed `tsc --noEmit` and `vite build`.

- **Step 4 (Done — Expert Review 8.4 / 10):**
  - Cycle 1 QA + Expert Review scored **6.8 / 10** and caught 5 root causes (missing `root.position`/`rotation.y` sync in `updateFromState`, early lap wrap trigger, Miata/McLaren P1/E30 M3 orientation & stray glow beams, bloom washout, and cone palm trees).
  - Applied all 5 fixes, rebuilt (`tsc --noEmit`, `vite build`, `cap sync android`), and re-verified live in Chrome (0 JS/WebGL errors, all cars visible & grounded, crisp bloom, arching Miami palm fronds, clean `844×390` mobile HUD).
  - Cycle 2 Game Dev Expert Review scored **8.4 / 10** — Approved for v1.1.0 APK release.

- **Step 5 (Done):**
  - Pushed v1.1.0 (`193c32c`) to `https://github.com/koko12312/apex-midnight`.
  - GitHub Actions run `#52400693400` succeeded and published signed updatable APK `ApexMidnight-v1.1.0.4.apk` (28.83 MB) to `https://github.com/koko12312/apex-midnight/releases/tag/v1.1.0.4` (updates directly over `v1.0.0.3` with zero package conflicts).

## v1.2.0 Upgrade (Car #1 Miata NA8 Blender Rebuild + Offline Photorealistic Miami Satellite & Architectural Facades)
- **Car #1 — 1994 Mazda MX-5 Miata (NA8) Blender 5.2 Rebuild (Done):**
  - Generated studio multi-view & macro detail reference sheets.
  - Rebuilt `public/assets/cars/miata.glb` (1.16 MB) & saved `assets-src/miata_na8.blend` in Blender 5.2.2 LTS: welded seams + Catmull-Clark smoothed body, red A-pillars + black matte soft-top, chrome door handles, 4 sculpted 8-spoke Watanabe alloy wheels with slotted brake rotors & red calipers (`wheel_FL/FR/RL/RR`), and hinged `popup_L` / `popup_R` headlight pods that physically fold flush into the hood.
- **Offline Photorealistic Downtown Miami Upgrade (Done):**
  - Stitched 25 exact real Downtown Miami / Biscayne Bay satellite tiles (`miami_ground_aerial.jpg`, exact bounds `X=[-1552.6, 1200.7], Z=[-1199.7, 1534.3]`), night-graded and aligned beneath real OSM buildings.
  - Replaced procedural window boxes with 4 photorealistic Miami architectural facade textures (`miami_glass_tower.jpg`, `miami_condo_balcony.jpg`, `miami_artdeco_retail.jpg`, `miami_concrete_office.jpg`), rooftop mechanical penthouses, US overhead traffic signal mast arms, and warm streetlamp road light pools.

- **v1.2.0 Chrome QA & Expert Review (Done — 8.6 / 10 Approved):**
  - Fixed `root.updateMatrixWorld(true)` before `spinGroup.attach(n)` in `GLBCarLoader.ts` (eliminates wheel orbiting on all GLBs) and fitted rear brake-light glow bars snugly inside fenders.
  - Verified live in Chrome: 0 JS/WebGL/404 errors, Watanabe 8-spoke wheels + red calipers + paint isolation + hinged Miata pop-up headlights folding flush into hood, all 6 cars facing forward cleanly, real Downtown Miami satellite aerial ground + photographic skyscraper facades.
  - Game Dev Expert Review scored **8.6 / 10** (Real-Car Fidelity 8.8, Physics 8.6, World & Photorealism 8.7, Sound/UI 8.4, Stability/Perf 8.3).

- **v1.2.0.5 Signed Updatable APK Release (Done):**
  - Published `ApexMidnight-v1.2.0.5.apk` (30.91 MB) to `https://github.com/koko12312/apex-midnight/releases/tag/v1.2.0.5` (signed with the same permanent keystore, updates cleanly over `v1.1.0.4` and `v1.0.0.3`).

## v2.0.0 Overhaul (NFS Heat Coastal Night Atmosphere, Custom Wet-Road GLSL Shader, Car Grounding, Low Hero Cam & Minimalist HUD)
- **World & Wet-Road Shaders (Done):**
  - Replaced Tron neon wall tubes with real 3D concrete curbs, Poly Haven brick sidewalks, viaduct Jersey barriers with amber reflectors, MUTCD yellow/black hairpin chevron signs, holographic cyan/magenta race gates, gooseneck streetlamps with GPU-billboarded halos, blinking FAA tower beacons, and animated Biscayne Bay water blending with the 25-tile real Miami satellite aerial ground.
  - Added custom GLSL NFS Heat Teal-Emerald Coastal Night Sky Dome (drifting FBM night clouds + warm Miami horizon glow + stars) and custom GLSL wet-asphalt Fresnel puddle + animated rain ripple + live crimson taillight & exhaust flame reflection shader.
- **Car Grounding, Camera, Lighting & VFX (Done):**
  - Added dark grounded contact AO shadows & wet-road crimson taillight reflection pools to all `.glb` cars, native GLB taillight emissive binding, duplicate brake disc skip, dual-layer fiery exhaust flames, high-speed taillight light-trail ribbons + backfire ember sparks, low planted NFS Heat chase cam (`height: 1.44, dist: 4.65`), and 2 leapfrogging dynamic streetlamp `PointLight`s in `GameEngine.ts`.
  - Upgraded `VehiclePhysics.ts` with physical rear-wheel lock under handbrake and driven-wheel burnout wheelspin.
  - Fixed all 3 GPU disposal leaks (`pmrem`, `composer`/`bloomPass`, `cityHandle.dispose()`).
- **Minimalist HUD & Starter Trio (Done):**
  - Upgraded to NFS Heat-style HUD (circular bottom-left minimap, open circular tach + 5 segmented glowing cyan NOS bottles, clean top-left position) and unlocked `nissan_s15` (default, 46k verts), `ferrari_458` (337k verts), and `miata_na8` as starter rides (`apex_midnight_save_v2`).

- **v2.0.0 Chrome QA, Expert Review (8.9 / 10) & Final Polish (Done):**
  - Fixed `WHEEL_NAME_REGEX` word boundaries in `GLBCarLoader.ts` (eliminates trim/mirror attachment bug on Ferrari 458 and all 9 GLBs) and centered Ferrari 458 NOS flames on its triple center exhaust.
  - Game Dev Expert Review scored **8.9 / 10** (World & Photorealism **9.4**, Real-Car Fidelity **9.1**, Physics **8.9**, Stability/Perf **8.8**, Sound/UI **7.6** pre-hotfix).
  - Applied all 4 Expert Review hotfixes before release: NOS 5-bottle `/100` progressive drain, Reverse `R` gear display, per-car factory `idleRpm`/`redlineRpm` tachometer scaling, and stable even/odd streetlamp PointLight assignment (no gold↔cyan swap pop).
  - Switched `.github/workflows/build-apk.yml` release step to official `gh release create` for fast reliable APK publishing.

## Standing User Rule
- **Do NOT `git push` or build/publish Android APKs** until the user explicitly asks to push/release. Keep all iteration local until requested.

## v2.1.0 Street-View Miami Overhaul (Local Iteration — In Progress)
- **Step 1 (Done):**
  - Built `src/world/StreetscapeBuilder.ts` (4 hero 24H illuminated gas stations, 5 highway overpass bridges with recessed under-lights, 8 perpendicular cross-streets with zebra crosswalks, dense eye-level retail storefronts/warehouses/multi-level parking decks, leafy subtropical street trees, bus shelters, 35 curbside parked cars, distant Miami Beach illuminated skyline & Bayside Marina piers/yachts).
  - Built `src/world/TrafficManager.ts` (live oncoming city traffic in left lanes with twin headlights, taillights, and wet-road glow pools).
  - Upgraded `src/effects/EffectsManager.ts` (razor-thin slanted `THREE.LineSegments` rain streaks replacing blurry `THREE.Points` blobs).
  - Re-calibrated night sky dome, wet-asphalt Fresnel balance, fog, and streetlamp lighting in `src/world/OSMCityBuilder.ts` and `src/core/GameEngine.ts`.
  - Passed `npx.cmd tsc --noEmit` (0 errors) and local `npm.cmd run build` cleanly.
  - Started local Vite dev server on `http://localhost:5173` for live Chrome QA.
- **Step 2 & Step 3 (Live Chrome QA + Visual Polish Fixes — Done):**
  - First live Chrome QA pass confirmed zero JS/WebGL/404 errors, dark midnight sky, razor-thin diagonal rain streaks, and dense streetscape, while catching 4 critical visual issues in screenshots:
    1. Large OSM glass skyscraper polygon spanning across Biscayne Blvd just past the start gantry (`OSMCityBuilder.ts` only checked centroid/vertices, missing edges/interiors crossing the track). Fixed with 4m polygon-edge sampling + AABB track-sample `pointInPolygon` interior checks.
    2. Blown-out white road specular glare & glowing yellow skyscraper reflection caused by unattenuated HDRI `envMapIntensity: 1.0` + `0.045` puddle roughness + bloom threshold `1.0`. Fixed by setting `envMapIntensity: 0.18–0.28` across road/concrete/buildings/streetscape, puddle roughness `0.14`, balanced bloom (`threshold: 1.12, strength: 0.26`), and toned-down taillight ground pool (`GLBCarLoader.ts`).
    3. Faceted low-poly `IcosahedronGeometry` street trees replaced with alpha-tested 9-card organic subtropical leaf-cluster canopies on branched trunks.
    4. Upgraded retail storefront (1024×512), warehouse, and parking deck textures with metric world-space UVs (zero stretching on walls/roofs) and repositioned hero 24H Gas Stations along Biscayne Blvd.
  - Round 2 live Chrome QA verified all 4 fixes (clear open Biscayne Blvd, organic leafy trees, architectural retail + glowing pink 24H gas station canopy, realistic taillight streaks) and isolated the final residual left-lane/viaduct whiteout to `shanghai_bund_1k.hdr`'s 80+ HDR west-hemisphere floodlight lobe.
  - Replaced race-scene HDRI with a custom physically balanced `buildMiamiNightEnvRT` PMREM environment (deep midnight teal dome + controlled warm sodium, neon cyan & Miami magenta horizon reflection ribbons), restored deep mirror-wet puddles (`roughness: 0.075`, `envMapIntensity: 0.82`) with zero whiteout, and softened `headlightSpot` close-range barrier flare (`GLBCarLoader.ts`).
- **Step 4 (Game Dev Expert Review Loop — Cycle 1: 8.4/10 -> Polish Applied for Cycle 2 >= 9.0):**
  - Expert Reviewer scored Cycle 1 at **8.4 / 10 (PASS)** and identified 3 surgical fixes to reach >= 9.1 EXCELLENT:
    1. Upgraded taillight light-trail ribbons (`EffectsManager.ts`) with 64×64 soft Gaussian cross-section alpha texture + UVs, slimmer width (`0.040`), shorter lifetime (`0.16s`), camera-distance near-fade (`smoothstep(1.8..4.4)`), deep crimson RGB (`1.0, 0.04, 0.06`), peak alpha `0.42`, plus zero-upload guard in `updateSmoke`.
    2. Remapped neon blade signs & bus-shelter ad panels (`StreetscapeBuilder.ts`) to single clean quadrants of the 2×2 neon atlas (zero 2×2 cramping) and added additive radial pink/cyan canopy light spill planes onto all 5 hero 24H gas station forecourts & roadside wet asphalt.
    3. Lifted concrete black-crush across viaduct Jersey barriers, overpasses & warehouse bases (`HemisphereLight` `0.62`, `buildMiamiNightEnvRT` ground bounce, `concreteMat`/`sidewalkMat` `#626b7a` / `envMapIntensity: 0.45`) and added explicit `outputPass.dispose()` in `GameEngine.ts`.
- **Step 5 (Cycle 2 QA + Expert Review 9.2 / 10 EXCELLENT + Local Commit — Done):**
  - Cycle 2 live Chrome QA (`1280×720`) verified 0 JS/WebGL/404 errors and confirmed all 3 fixes live.
  - Independent Game Dev Expert Reviewer Cycle 2 score: **9.2 / 10 — EXCELLENT** (Street-View World & Photorealism **9.1**, Lighting & Wet-Asphalt Shaders **9.2**, Car Visuals & Motion Feel **9.0**, Performance & Memory Disposal **9.6**).
  - Stopped temporary Vite dev server and committed locally on `main` (**NOT pushed, NO APK built** per standing user rule).
