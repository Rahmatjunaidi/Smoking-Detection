# Project agent instructions

This workspace currently contains machine-learning experiment artifacts. Do not assume it is a web application or add frontend dependencies unless a web app/framework is present or the user asks to create one.

## Frontend and web UI work

- For interface and page work, use the `frontend-ui-engineering` skill. Build responsive, accessible interfaces that match the existing project stack and design system.
- When a project uses shadcn/ui, use the `shadcn` skill and its guidance; prefer its existing components and conventions instead of recreating them.
- For animation work, use `animate`; for improving motion across an existing interface, use `improve-animations`. Use `animation-vocabulary`, `choreograph`, and `animation-performance` when relevant.
- Respect reduced-motion preferences, use motion purposefully, and avoid adding animation dependencies when CSS or the platform is sufficient.
- Use `design-taste-frontend` for landing pages, product/company sites, and UI redesign or visual polish.
- Verify frontend changes with the checks already provided by the app (tests, lint, typecheck, build).

## Skills location

Project skills are installed in `.agents/skills/`. OpenCode-compatible skill definitions are also available under `.opencode/skills/`.
