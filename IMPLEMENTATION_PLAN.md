# Implementation state

Reconciled on 2026-10-16 from source and local verification. The previous generated checklist described an unbuilt scaffold and batch work that already existed or had been removed. Use [the merge-safety record](specs/merge-safety-verification.md) for the current contract, test commands, native evidence, and remaining gaps.

- Project/build/manifest, variable loading, pickers, previews, single merge, confirmation, values, progress messages, refresh, and result UI already exist (specs 001–008, 014, 017–019). Existing UI is not a claim that every historical acceptance criterion is verified.
- Specs 009–013: merge safety implementation and failure-injection tests are in place. Native verification is recorded separately. Unsupported text-range/component-property/prototype references deliberately stop a merge and retain sources. On 2026-11-19 Jason decided these safe stops are the 1.0 behavior; the remaining replacement coverage moves to later (see [the ship call](specs/merge-safety-verification.md#ship-call-2026-11-19)).
- Spec 015: a synthetic 10,000-node regression exists. On 2026-11-25 a hand pass in real Figma, on a 10,203-layer file with 9,900 bound fills, took 1.6 s to preview and 4.1 s to merge (stopwatch). That is 5.7 s together, over the spec's combined target of 5 s; Jason accepted it as meeting spec 015 for 1.0 on 2026-11-25. Responsiveness wasn't reported separately; 100,000 layers is untested.
- Spec 016: hidden instance descendants are traversed; styles and main components are updated before inherited consumers. Native component/instance acceptance evidence is tracked in the safety record; the variant and nested-instance matrix passed a hand test on 2026-11-25 (`qa/merge-matrix-2026-11-25.md`). Component-property bindings remain a 1.0 safe stop.
- Spec 017: node, style, and variable-alias counts are separate. The historical alias-name tooltip criterion remains unimplemented.
- Spec 020: batch messages/UI are already removed and spec 007 already archived. Old batch CSS and historical documentation remain; no new batch work is planned.

No commit, push, publication, or Ralph network update is part of this local review handoff.
