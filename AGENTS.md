# Agent Instructions

**Read:** `.specify/memory/constitution.md`

That file is your source of truth for this project.

## Ship

- **Deploys by:** not deployed; the plugin is not published to the Figma Community. Run it as a development plugin: `npm run build`, then in Figma desktop use Plugins → Development → Import plugin from manifest and pick `manifest.json`.
- **Merge:** merge commits; `main` is the trunk.
- **Check live:** nothing is live; after `npm run build`, rerun the imported development plugin in Figma.
- **Checks:** `npm run typecheck`, `npm test` and `npm run build` before a pull request; no CI runs them.
