# Claude B handover

Branch: claude/b-work (from origin/develop e52f87c)

## Done: Circuit Studio wiring and labels
- Drag from terminal to terminal to wire (click then click still works), with snap highlight
- Wires are routed around component symbols
- Part labels and voltage badges are placed clear of symbols, wires and each other (checked on the 5 built-in examples)
- "From picture" button renamed to "Import image"

## Done: one Virtual Lab (round 2)
- Model Library tab merged into Virtual Lab: 13 guided experiments with search; readings and write-ups persist in the browser
- Data Studio renamed Insight Studio (labels only)
- Chart legend no longer sits on the axis title
- AdvancedLab.tsx is kept in the repo but no longer shown; its instruments reference page and its report drafting form were not carried over

## Done: Virtual Lab layout (round 3)
- Experiment gallery with field filters, then Understand, Measure, Write up stages
- Procedure step guide above the bench; latest readings shown under the graph

## Done: Lab Report tab (round 4)
- src/components/lab/LabReport.tsx and src/lib/docx.ts (new): guided write-up, import from Virtual Lab, Word export, one figure
- Not yet on claude/recent-developments

## Done: department report layout and polish (round 5)
- Lab Report follows Simon's sample layout; data analysis, graph and Calibri Word export (src/lib/labAnalysis.ts)
- Global polish in src/index.css (focus ring, sideways scroll, tabular figures)
- Not yet: AI drafting from lab manuals (needs a server function)

## Changed files
- src/lib/canvasLayout.ts (new), src/lib/libraryLabs.ts (new)
- src/components/lab/CircuitStudio.tsx, src/components/lab/VirtualLabs.tsx
- src/pages/EngineeringLab.tsx, src/styles/engineering-lab.css

## Tests
TypeScript check and production build passed in Claude's copy. Drag wiring and all 13 experiments exercised in Chromium. Not tested on a phone.

## Remaining
- Branching a wire from the middle of another wire
- Overlapping text on other pages (screenshots needed)
- Distinct role for Circuit Analysis
- Free and premium limits

## Round 6: site polish
- Sign-in wordmark clipping fixed, slogans rewritten; 9-10px text raised to 11px; svh heights; warm shadows
- App.tsx here is develop-based: apply its small class change to main by hand, do not copy the file over (main has Analytics)

## Round 7
- Original slogans restored; frequency From/To fields no longer overflow; Ctrl+Enter hint; "Import image" in Insight Studio; lab header chips removed; tabs reordered
- Formula Engine now opens in Typeset

## Round 8
- "Check my working" lives in Circuit Studio (StudioCheck.tsx, lib/checkWork.ts); practice mode hides solutions. Circuit Analysis page is unchanged from develop.

## Round 9: response to ChatGPT review
- Lab Report: quoted CSV and Excel tab paste; choose x and y columns; real cover page with page break (checked with python-docx and LibreOffice, NOT Microsoft Word)
- Virtual Lab: Oscilloscope measurements experiment added (14 total); restores the old Instruments page
- Circuit Studio: new wires avoid running along existing wires; examples and imports centred on the canvas
- Insight Studio: starter grid no longer leaves an orphan card
- npm test added (vitest, 11 tests: analysis, DOCX zip structure, all experiments finite at min/max, label and wire layout, answer marking). New devDependency: vitest
- Still open: wire branching from mid-wire, AC practice mode, account-linked saving, Word-native check, phone test

## Round 10: ergonomics
- Insight Studio: graph and analysis moved above the data table, settings rail sticky, "STEP 03" label removed
- Circuit Studio: canvas sized to fit the screen so results are closer
- Lab Report: Back/Next beside the heading with "n of 13", three-step guide on top

## Round 11: workbench layouts
- Insight Studio: data and settings left, summary, graph and analysis right (CSS grid, no logic changes)
- Lab Report: live page preview beside the editor (hidden below 1250px)

## Round 12: security hardening (from the vibe-coded checklist video)
- supabase/functions: ask admin actions need ADMIN_TOKEN and fail closed; formula-lookup needs sign-in; ask-ai retired (410). NOT DEPLOYED yet.
- vercel.json security headers; sourcemap off; https-only source links
- Needs owner check in Supabase SQL editor: RLS on every table, storage buckets, bump_ai_usage grants

## Round 13: UI cleanup (from the design-slop videos)
- Home: removed ENGINUITY corner label, topic pills now quiet text links (6), input text no longer monospace
- Solution label now "Reasoned answer" / "Solved exactly by the program" with a tooltip that says a language model wrote it
- Lab labels: sentence case, no tracked capitals; numeric readouts use tabular figures, not mono
- Removed duplicate helper sentences (graph, numerical methods)
- Left as chosen by Simon: login slogans (contain "Intelligence", "Magic", trailing periods)

## Round 14: UI cleanup, second pass
- Auth: slogan, caption and "or continue with" in sentence case; Formula Engine discipline pills became tabs, "Try" row became plain links
- index.css: non-button capital labels sentence case, tracking removed, mono numerals use tabular sans

## Round 15: exact engines for statistics, thermodynamics, fluids, mechanics, materials
- src/lib/physSolve.ts (new): 5 domains, ~30 problem types, narrative working; routed in pipeline.ts right after solveEM (4-line change)
- src/lib/queryKind.ts (new): theory-or-problem classifier moved out of pipeline.ts; numbers with units, data lists and "transform of sin(3t)" are now calculations
- tests: phys.test.ts (41), route.test.ts (28)
- FINDING (not changed, shared Supabase function): SYSTEM_THEORY in supabase/functions/ask forbids intuition/why-it-matters and uses low thinking, so theory answers are shallow by design

## Round 16: numerical engine
- src/lib/rootSolve.ts (new): Newton-Raphson, bisection, secant; own parser and symbolic derivative; shared-instruction preamble and flattened superscripts ("3x2 -ex") understood; headline = last table row
- src/lib/texSafe.ts (new): 5e-7 inside formulas becomes 5 x 10^-7 (applied to physSolve too)
- routed in pipeline.ts before the calculus engine; plain algebra without a method or accuracy is left to the algebra engine
- tests: roots.test.ts (30), latex.test.ts (13); derivatives checked against finite differences
- Cause of the wrong headline answers: these questions went to the language model, whose stated answer disagreed with its own calculator working

## Round 17: pictures from the Studios into the Lab Report
- "Add to report" in Circuit Studio and on the Insight Studio graph: print-ready PNG (cropped, white, darkened) via src/lib/snapshot.ts, shared shelf src/lib/reportBasket.ts (localStorage)
- Lab Report shows the shelf; "Use in Procedure" / "Use in Data analysis" place it; Word export verified to contain both pictures and captions
- Limit: the graph legend is outside the SVG so it is not in the picture; name the series in the caption

## Round 18: Insight Studio is data | graph and analysis | settings at 1280px and wider; double scrollbar on the data panel removed (CSS only)

## Round 19: Insight Studio top row is data | settings (half and half), summary, graph and analysis tools full width beneath; redundant graph footer sentence removed

## Round 20: numerical methods suite (src/lib/numSolve.ts)
- Named methods worked with full tables: trapezoidal, Simpson 1/3 and 3/8, Romberg (single, tabulated, double integrals); Euler, Heun, midpoint, RK4; Gauss, Gauss-Jordan, Gauss-Seidel, Jacobi; Lagrange, Newton divided differences; forward/backward/central differences
- Routed in pipeline.ts before physSolve and the calculus engine. Fixes: Simpson/Romberg questions used to be claimed by the calculus engine, which ignored the method and gave only the exact integral
- rootSolve.ts now also understands the variable y (root finder rejects equations containing y)
- tests: num.test.ts (28); latex.test.ts extended
- NOTE: sandbox was reset mid-session; project rebuilt from the original zip plus every delivered package and re-verified (128 tests identical) before this work was re-created
