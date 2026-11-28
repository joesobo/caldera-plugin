# Working on the Caldera plugin

Keep the local MCP package and shared skill in this repository. Diagram semantics and the visual editor are built in the Caldera application repository and imported as versioned artifacts. Do not copy a parser, diagram catalog, or editor into server code.

Use Node.js 22 or later, TypeScript and the pinned npm lockfile. Run `npm ci`, `npm run typecheck`, `npm run lint`, and `npm test`. Test the packed package when changing installation or release contents. Keep stdout reserved for MCP messages in server mode.

Protect full-file revisions, Markdown prose, user Undo and pending saves. Validate tool inputs and artifact exports at their boundaries. Keep filesystem access inside explicit roots. Never silently override an external edit or remove another process's lock.

Describe prototype limits and tested client versions precisely. Tools working in a CLI does not establish embedded UI support. Do not add hosted traffic, a hidden browser, or a daemon without a concrete product requirement and measurements.

Use the existing Caldera icons. Keep user-facing instructions short and actionable. Preserve unrelated work. Generated vendor assets must include build provenance and third-party notices.
