# Sales Studio Documentation Index

Last updated: 2026-12-25

Sales Studio is the browser extension in `extension/`. The old desktop app in `app/` and `lib/` is
being moved into it and will then be retired. The plan and its state are in `HANDOFF.md`.

## Start here

- [extension-known-issues.md](./extension-known-issues.md) - everything in Sales Studio that is not working
- [ui/ux-analysis-2026-12-25.md](./ui/ux-analysis-2026-12-25.md) - how the app works for the seller, and what to improve. Details: [UI review](./ui/ui-review-2026-12-25.md), [flows](./ui/ux-flows-2026-12-25.md)
- [REFERENCE.md](./REFERENCE.md) - commands, file map and known risks
- [extension/README.md](../extension/README.md) - how Sales Studio works today
- [ui/production-integration.md](./ui/production-integration.md) - how the current design was built in
- [bug-review-and-fixes-2026-12-15.md](./bug-review-and-fixes-2026-12-15.md) - latest bug review
- [BRIEF-TEMPLATE.md](./BRIEF-TEMPLATE.md) - shape of a brief for a specialist

## Reference for the move into Sales Studio

These describe logic in the old app that is still needed. When one disagrees with the code, trust the code.

- [17-auto-grouping-architecture.md](./17-auto-grouping-architecture.md) - technical shape for descriptor extraction, clustering, and confidence-based stock commits
- [20-hybrid-grouping-strategy.md](./20-hybrid-grouping-strategy.md) - product direction for automatic grouping plus fast manual correction
- [31-vinted-extension-field-contract.md](./31-vinted-extension-field-contract.md) - MVP field contract between the app and the extension
- [34-vinted-extension-dom-smoke-test.md](./34-vinted-extension-dom-smoke-test.md) - selector repair and live smoke-test checklist for the supported Vinted page
- [38-vinted-extension-stable-id-setup.md](./38-vinted-extension-stable-id-setup.md) - stable unpacked extension ID setup guide
- [39-vinted-dynamic-fields-research.md](./39-vinted-dynamic-fields-research.md) - research for Vinted category-dependent field behavior
- [40-vinted-dynamic-field-reference-pt.md](./40-vinted-dynamic-field-reference-pt.md) - PT dynamic field catalog and profile reference
- [41-vinted-dynamic-fields-rollout.md](./41-vinted-dynamic-fields-rollout.md) - rollout notes for category-dependent Vinted fields
- [50-vinted-category-resolver-reference.md](./50-vinted-category-resolver-reference.md) - scoring, diagnostics, manual override, and resolver behavior reference
- [51-local-cli-ai-provider-research.md](./51-local-cli-ai-provider-research.md) - research on using local Codex/Claude CLIs through subscription-authenticated command adapters
- [53-local-cli-provider-reference.md](./53-local-cli-provider-reference.md) - command contracts, env vars, safety rules, and test path for local CLI provider work
- [58-database-portability-reference.md](./58-database-portability-reference.md) - archive layout, manifest schema, import rules, secret handling, and verification reference

## Archive

History only. These are old plans and research. Do not use them as instructions.

- [01-project-context.md](./archive/01-project-context.md) - product framing, goals, constraints, and future fit inside GGM Admin
- [02-competition-scan.md](./archive/02-competition-scan.md) - competitor findings and product implications
- [03-mvp-spec.md](./archive/03-mvp-spec.md) - agreed MVP scope for the first usable version
- [04-stack-and-architecture.md](./archive/04-stack-and-architecture.md) - recommended stack, architecture, and implementation boundaries
- [05-roadmap.md](./archive/05-roadmap.md) - phased execution plan from scaffold to launchable MVP
- [06-implementation-plan.md](./archive/06-implementation-plan.md) - detailed execution plan for the first working vertical slice
- [07-ux-audit-and-simplification.md](./archive/07-ux-audit-and-simplification.md) - UX critique, audit findings, and simplification changes for the original desktop workflow
- [08-seller-workflow-analysis.md](./archive/08-seller-workflow-analysis.md) - real seller workflow breakdown, bottlenecks, and product implications
- [09-product-direction-batch-workstation.md](./archive/09-product-direction-batch-workstation.md) - earlier product framing after MVP proof
- [10-next-phase-roadmap.md](./archive/10-next-phase-roadmap.md) - current high-level roadmap after the watched-folder pivot
- [11-feature-decisions-and-open-questions.md](./archive/11-feature-decisions-and-open-questions.md) - current sequencing guidance and open decisions
- [12-product-pivot-watched-inbox.md](./archive/12-product-pivot-watched-inbox.md) - product reset from manual import to watched-folder ingest
- [13-watched-folder-and-ingest-architecture.md](./archive/13-watched-folder-and-ingest-architecture.md) - recommended technical architecture for automatic local ingest
- [14-ux-reset-and-information-architecture.md](./archive/14-ux-reset-and-information-architecture.md) - simplified IA, page model, and UX cleanup rules
- [15-implementation-plan-watched-ingest.md](./archive/15-implementation-plan-watched-ingest.md) - detailed implementation plan for the next build cycle
- [16-auto-grouping-target-workflow.md](./archive/16-auto-grouping-target-workflow.md) - target workflow for automatic grouping and stock creation
- [18-implementation-plan-auto-grouping.md](./archive/18-implementation-plan-auto-grouping.md) - step-by-step implementation plan for the next automation phase
- [19-ingest-reliability-diagnosis.md](./archive/19-ingest-reliability-diagnosis.md) - what is actually broken in the current auto-ingest flow and why
- [21-implementation-plan-reliable-ingest-and-grouping.md](./archive/21-implementation-plan-reliable-ingest-and-grouping.md) - next implementation plan: reliable ingest first, manual grouping second, stronger clustering third
- [22-safe-vinted-extension-strategy.md](./archive/22-safe-vinted-extension-strategy.md) - current product reset toward reviewed Vinted web autofill and manual final submit
- [23-dotb-feature-map-and-scope.md](./archive/23-dotb-feature-map-and-scope.md) - safe feature mapping from Dotb into build-now, build-later, and avoid buckets
- [24-multi-account-operations-and-finance.md](./archive/24-multi-account-operations-and-finance.md) - internal multi-account control, stock, order, and profit model
- [25-implementation-plan-extension-and-admin.md](./archive/25-implementation-plan-extension-and-admin.md) - phased implementation plan for extension, account admin, orders, and finance
- [26-ai-provider-research.md](./archive/26-ai-provider-research.md) - official-doc-backed research on OpenAI, Anthropic, and Ollama integration strategy
- [27-ai-provider-architecture.md](./archive/27-ai-provider-architecture.md) - recommended task-based provider routing architecture
- [28-implementation-plan-multi-provider-ai.md](./archive/28-implementation-plan-multi-provider-ai.md) - phased implementation plan for model and provider switching
- [29-vinted-extension-research.md](./archive/29-vinted-extension-research.md) - current research baseline for the safe Vinted extension MVP
- [30-vinted-extension-architecture.md](./archive/30-vinted-extension-architecture.md) - recommended MV3 extension shape, handoff flow, and adapter boundaries
- [32-implementation-plan-vinted-extension-mvp.md](./archive/32-implementation-plan-vinted-extension-mvp.md) - implemented extension MVP plan and remaining hardening reference
- [33-current-state-and-next-step.md](./archive/33-current-state-and-next-step.md) - current repo-state checkpoint and recommended next implementation step
- [35-vinted-extension-handoff-research-2026-05-03.md](./archive/35-vinted-extension-handoff-research-2026-05-03.md) - app-to-extension launch and handoff research
- [36-vinted-extension-recommended-bridge-architecture.md](./archive/36-vinted-extension-recommended-bridge-architecture.md) - direct bridge architecture and fallback route
- [37-vinted-extension-message-reference.md](./archive/37-vinted-extension-message-reference.md) - extension/app protocol, storage keys, and state machine
- [42-code-quality-baseline.md](./archive/42-code-quality-baseline.md) - project identity, current verification status, and code-quality risk baseline
- [43-simplified-ux-redesign-plan.md](./archive/43-simplified-ux-redesign-plan.md) - implementation plan for reducing UX complexity around one seller workbench
- [44-simplified-ux-flow-reference.md](./archive/44-simplified-ux-flow-reference.md) - flow diagrams, screen responsibilities, and simplified IA reference
- [45-simplified-ui-implementation-reference.md](./archive/45-simplified-ui-implementation-reference.md) - component-level implementation guidance and verification checklist
- [46-vinted-live-category-automation-roadmap.md](./archive/46-vinted-live-category-automation-roadmap.md) - roadmap for live Vinted category automation with manual final control
- [47-implementation-plan-vinted-category-phase-1.md](./archive/47-implementation-plan-vinted-category-phase-1.md) - Phase 1 implementation plan for image-first fill and live category resolver
- [48-implementation-plan-vinted-category-phase-2.md](./archive/48-implementation-plan-vinted-category-phase-2.md) - Phase 2 implementation plan for manual correction capture
- [49-implementation-plan-vinted-category-phase-3.md](./archive/49-implementation-plan-vinted-category-phase-3.md) - Phase 3 implementation plan for local taxonomy memory
- [52-implementation-plan-local-cli-provider.md](./archive/52-implementation-plan-local-cli-provider.md) - phased implementation plan for an experimental `local-cli` AI provider
- [54-inventory-management-ux-plan.md](./archive/54-inventory-management-ux-plan.md) - implementation plan for replacing the review queue with an Inventory management surface
- [55-inventory-management-reference.md](./archive/55-inventory-management-reference.md) - concrete Inventory status, filter, route, and table-layout reference
- [56-database-portability-plan.md](./archive/56-database-portability-plan.md) - product and architecture plan for local database creation, export, import, and portable folders
- [57-implementation-plan-database-portability.md](./archive/57-implementation-plan-database-portability.md) - phased implementation plan for data-root, backup, export, import, and merge work
