# Implementation state

Reconciled on 2026-10-16 from source and local verification. The previous generated checklist described an unbuilt scaffold and batch work that already existed or had been removed. Use [the merge-safety record](specs/merge-safety-verification.md) for the current contract, test commands, native evidence, and remaining gaps.

- Project/build/manifest, variable loading, pickers, previews, single merge, confirmation, values, progress messages, refresh, and result UI already exist (specs 001–008, 014, 017–019). Existing UI is not a claim that every historical acceptance criterion is verified.
- Specs 009–013: merge safety implementation and failure-injection tests are in place. Native verification is recorded separately. Unsupported text-range/component-property/prototype references deliberately stop a merge and retain sources. On 2026-11-19 Jason decided these safe stops are the 1.0 behavior; the remaining replacement coverage moves to later (see [the ship call](specs/merge-safety-verification.md#ship-call-2026-11-19)).
- Spec 015: a synthetic 10,000-node regression exists. Real Figma performance and UI responsiveness at that scale remain unverified.
- Spec 016: hidden instance descendants are traversed; styles and main components are updated before inherited consumers. Native component/instance acceptance evidence is tracked in the safety record; variants, nested overrides, and every component-property type are not declared complete.
- Spec 017: node, style, and variable-alias counts are separate. The historical alias-name tooltip criterion remains unimplemented.
- Spec 020: batch messages/UI are already removed and spec 007 already archived. Old batch CSS and historical documentation remain; no new batch work is planned.

No commit, push, publication, or Ralph network update is part of this local review handoff.
