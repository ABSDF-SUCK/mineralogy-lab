# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** University Earth Science (地球科學系) undergraduate students taking Mineralogy and Crystallography courses.
- **Situations & jobs:** Practicing crystal symmetry identification ("抓積木") and stereographic projection plotting during lab sessions, completing mineralogy homework assignments, and preparing for practical lab exams (跑台考).

## Product Purpose

Provide a free, publicly accessible, single-stop interactive web lab that unifies two core mineralogy training workflows:
1. Inspecting and identifying 3D crystal forms across all 6 crystal systems and 32 point groups (with guided drills, quizzes, and lab block number lookup).
2. Plotting and verifying 2D Wulff-net stereographic projections synchronized with a 3D projection sphere and Miller index `(hkl)` labeling.
3. Allowing any student using the site to report crystallographic, mathematical, or UI issues directly without needing an account.

Success means Earth Science students can open one free public URL, practice both crystal-block symmetry recognition and stereographic projection side by side without losing work when switching tools, and effortlessly submit actionable bug reports with diagnostic context when something looks wrong.

## Positioning

Built specifically around Taiwanese university Earth Science mineralogy lab curricula—combining mathematically exact 3D half-space-intersection polyhedra for all 32 Klein & Dutrow Table 6.3 point groups (highlighting the 19 common bold classes and Krantz wooden block numbers `#1–192`), Goldschmidt $(\varphi, \rho)$ Wulff-net drafting with rotatable tracing paper and synchronized 3D projection rays, and cross-module auto-diagnostic bug reporting in a zero-dependency static site.

## Operating Context

- **Lab & study workflow:** Students start by identifying symmetry elements ($A_2, A_3, A_4, A_6, \bar{A}_n, m, i$) on physical or virtual wooden crystal blocks ("抓積木", tabletop flat-lay $i$ check, goniometer interfacial angles), then plot crystal face poles and `(hkl)` Miller indices onto a Wulff net with rotatable tracing paper, verify interfacial angles and zone axes `[uvw]`, and export PNG figures or JSON project files for lab reports.
- **Reference materials:** Klein & Dutrow *Manual of Mineral Science* Table 6.3 (32 crystal classes, 19 bold classes representing the vast majority of natural minerals), Goldschmidt $(\varphi, \rho)$ crystallographic stereographic projection convention (`+b = (010)` right, `+a = (100)` bottom, `+c = (001)` center), and Taiwanese mineralogy lab wooden block numbering (`#1–192`).
- **Sharing & deployment:** Designed to be shared as a free public link (with hash deep links such as `#crystal`, `#crystal/quiz`, `#crystal/table`, `#stereo`, `#stereo/cubic`) or opened directly offline from `index.html`.

## Capabilities and Constraints

- **Confirmed capabilities:**
  - Unified portal (`index.html`, `assets/portal.js`) hosting two isolated, state-preserving interactive modules (`apps/crystal/` and `apps/stereo/`) with URL hash deep linking.
  - **Crystal Block Lab (`apps/crystal/`):** 6 crystal systems, 32 point groups, 49 verified closed polyhedron presets, wood/mineral/wireframe rendering modes, 3D symmetry element animations, tabletop flat-lay inversion check, interfacial angle goniometer, habit-ratio sliders, guided walkthrough & dual-3D trap comparisons, practical exam quiz simulator, and Table 6.3 + `#1–192` block code lookup.
  - **Stereographic Projection (`apps/stereo/`):** 2D Wulff net with rotatable tracing paper, synchronized 3D projection sphere with north/south rays, 8 plotting tools (point, great circle, small circle, angle, zone axis, face, antipole, select), small-circle intersection detection/snapping, per-point `(hkl)` Miller index display and inline quick-editing, zh-TW/EN toggle, undo/redo, PNG export, and JSON save/load.
  - **Hybrid multi-channel bug reporter (`assets/portal.js`, `assets/diagnostic-bridge.js`, `config.js`):** Automatic runtime error interception across portal and sub-apps, live state & canvas screenshot capture, local report history (`localStorage`), plus configurable cloud/no-login channels (Formspree, Google Forms, Webhook), GitHub Issues, Email, clipboard Markdown copy, and JSON download.
- **Hard constraints:**
  - Zero-cost static hosting only (no paid backend or required server runtime); works on GitHub Pages, Cloudflare Pages, Netlify Drop, or local static preview (`serve.ps1`).
  - Zero login or account requirement for students to use either lab tool or submit bug reports.
  - Pure static, zero-external-dependency HTML/CSS/JS architecture (no Node/build step required on the maintainer's Windows machine).
  - Preserve Taiwanese Earth Science classroom terminology ("抓積木", Klein & Dutrow Table 6.3, 19 bold classes, `#1–192` wooden block numbering, Goldschmidt $\varphi/\rho$ and `(hkl)`/`[uvw]` overbar conventions).
- **Undecided facts:**
  - Public hosting provider is not yet chosen (local build and deployment package `geoscience-mineralogy-lab-deploy.zip` + GitHub Pages workflow are prepared; final platform to be picked after local review).
  - Active cloud endpoints in `config.js` (`formspreeEndpoint`, `googleForm`, `webhookUrl`, `githubRepo`, `contactEmail`) are currently empty placeholders pending maintainer configuration.

## Brand Commitments

- **Product name:** 地科礦物學互動實驗室（Earth Science Mineralogy Lab）— intentionally kept department-general rather than tied to a single university.
- **Voice & terminology:** Practical, supportive Taiwanese Earth Science teaching tone in Traditional Chinese (繁體中文), preserving authentic classroom crystallography vocabulary ("抓積木", 晶系, 點群, 對稱要素, 吳爾夫網, 描圖紙, 晶帶軸, 密勒指數).

## Evidence on Hand

- Live merged portal and both working modules in workspace:
  - Portal entry & config: `index.html`, `config.js`, `assets/portal.css`, `assets/portal.js`, `assets/diagnostic-bridge.js`
  - Module 1 (Crystal Block Lab): `apps/crystal/index.html`, `apps/crystal/styles.css`, `apps/crystal/js/{math3d,crystallography,renderer3d,app}.js` (all 32 point groups and 49 presets self-tested with 0 geometric/order defects)
  - Module 2 (Stereographic Projection): `apps/stereo/index.html`, `apps/stereo/css/style.css`, `apps/stereo/js/{i18n,math,state,wulff2d,sphere3d,app}.js`
  - Local preview & deploy packaging: `serve.ps1`, `build-deploy-zip.ps1`, `geoscience-mineralogy-lab-deploy.zip`, `.github/workflows/deploy-pages.yml`, `README.md`
- **Absences not to fabricate:** No institutional logo, endorsement, usage counts, or live student testimonials exist yet; do not invent them.

## Product Principles

1. **Preserve lab accuracy above decoration:** Symmetry elements, group orders, Goldschmidt projection math, Miller indices, and lab block number mappings must remain mathematically and pedagogically exact.
2. **Zero-friction student access:** Every workflow—practicing crystal symmetry, drafting stereonets, and reporting bugs—must work immediately in the browser with zero sign-up, zero cost, and zero install steps.
3. **Continuity across both mineralogy tools:** Switching between 3D crystal inspection and 2D/3D stereographic projection must never discard the student's active model or stereonet drawing.
4. **Actionable feedback by default:** Bug reports should automatically capture the live crystallographic state, canvas snapshot, and runtime errors so students can report issues in seconds and maintainers can reproduce them reliably.
