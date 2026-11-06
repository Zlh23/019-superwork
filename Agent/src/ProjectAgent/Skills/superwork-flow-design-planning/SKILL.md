---
name: superwork-flow-design-planning
description: Turns a Superwork project question or proposed direction into a reasoned design and an agreed Roadmap or current Plan change. Use when the user asks to think, compare approaches, or plan before implementation.
---

# Design and Planning Flow

1. Load `superwork-action-project-context` and identify the existing project goal, milestones, current Plan, and related implementation.
2. Use `superwork-action-technical-research` when the question depends on current external documentation, libraries, or products.
3. Compare options against the user's stated goals and actual project constraints. Explain tradeoffs in product terms and distinguish facts from assumptions.
4. Keep discussion in conversation while the user is exploring. Do not edit Roadmap, Plan, or code until the user asks to record or implement the direction.
5. Once authorized, use `superwork-action-document-patch` to record durable project outcomes in Roadmap and concrete version work in the current Plan.
6. If implementation is authorized, continue through `superwork-flow-implementation`.
