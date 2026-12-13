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
- Lab Report window with Word export (waiting for Simon's brief)
- Free and premium limits

Release branch: claude/recent-developments (from main 851e612)
Code commit: 969bb6b3a427b5456b6eabc06f4c012fe712fb46
Build on this branch: passed
