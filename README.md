# Variable Change-o-Matic

Merge local Figma variables into one variable you keep, and see every reference before deleting the extras. Variable Change-o-Matic works with color, number, string, and boolean variables across pages, styles, component instances, and variable aliases.

[Try the playground](https://www.figma.com/design/6KWyg870ZvfXsaCyXTkJKS/Variable-Change-o-matic-Playground?node-id=4-8) · [Report a bug or request a feature](https://github.com/panoptican/variable-change-o-matic/issues/new/choose)

![Variable Change-o-Matic showing the reference check for merging Tangerine and Violet into Press green: 3 references across 1 layer, 1 style, and 1 variable alias.](community/02-check-references.png)

## Try a merge

To run the plugin from this repo, use Node 24 (pinned in [.nvmrc](.nvmrc)) and Figma Desktop. Clone the repo, run `npm ci` and `npm run build`, then in Figma Desktop choose **Plugins → Development → Import plugin from manifest**, select `manifest.json`, and open **Variable Change-o-Matic** from the Development menu.

1. Duplicate the [playground](https://www.figma.com/design/6KWyg870ZvfXsaCyXTkJKS/Variable-Change-o-matic-Playground?node-id=4-8). The print shop has three gig posters (**Moth Disco**, **Frog Chorus**, and **Moon Radio**) using **Tangerine** and **Violet**, and one can of **Press green** left.
2. Open **Variable Change-o-Matic**, choose **Press green** as the variable to keep, and add **Tangerine** and **Violet** to merge into it.
3. Click **Check references**. The plugin finds 3 references across 1 layer, 1 style, and 1 variable alias.
4. Click **Merge and delete 2 variables** and confirm. The plugin saves a version to Figma’s history, switches all three posters to **Press green**, and deletes **Tangerine** and **Violet**. You can undo the merge in Figma.

## Using it in your own file

Pick a local variable to keep, then pick one or more local variables of the same type to merge into it. The plugin scans the whole file across pages, paint, effect, grid, and text styles, component instances, and variable aliases. Checking references leaves your file alone.

Before moving the first reference, the plugin saves a named version to the file’s version history. If Figma cannot save that version, the merge stops with nothing changed. Replacements run in one undo step, followed by a full-file audit to confirm no references to the source variables remain before those variables are deleted.

Everything runs locally inside the open file with network access disabled. To show a result you missed if the window closes mid-merge, the plugin stores a summary of the last completed merge in the file’s plugin data (`lastMerge`) and keeps seen result IDs in Figma’s local `clientStorage` (`seenMerges`). When a source variable is published from the file’s library, the check flags it so you know other files using it will lose that binding once you publish the library update.

## Troubleshooting and support

- A problem stops the merge before anything changes. Open the list under **What stops this merge** to see why, including unsupported bindings (mixed text ranges, component property bindings, composed colors, extension overrides, or prototype bindings), scope mismatches on the keep variable, alias cycles, unreadable layers, or missing fonts. Select a layer in the list to inspect it in Figma, fix the issue or remove that source variable, then click **Check again**.
- The plugin asks you to check again. If layers, styles, or variables change after a reference check, run **Check again** so the counts stay current before merging.
- A merge finishes as incomplete. If a rewrite fails or a reference still points to a source variable during the final audit, the plugin keeps the remaining source variables instead of deleting them and lists what failed. Use Figma’s **Undo** command or restore the pre-merge checkpoint from **File → Show version history**.
- The report or merge looks wrong. Include the variable type, where it is used, what you expected, and any text from the plugin’s copy button or error message. Use sample content for screenshots or files you share in a public issue.

[Search existing issues](https://github.com/panoptican/variable-change-o-matic/issues) · [Open a bug report or feature request](https://github.com/panoptican/variable-change-o-matic/issues/new/choose)

## Development

Built with TypeScript, Preact, and `@create-figma-plugin`. `src/code.ts` handles the plugin lifecycle and Figma messages. `src/references.ts` and `src/scan.ts` discover bindings across layers, styles, and aliases. `src/preview.ts` and `src/replace.ts` run the reference check, replacement, and final audit. `src/ui.tsx` and `src/ui/` render the plugin window.

```sh
npm ci
npm run dev        # Rebuild as you edit; reopen the plugin in Figma
npm run build      # Typecheck, generate CSS type definitions, and build bundles
npm run typecheck  # Run tsc --noEmit (run npm run build first)
npm test           # Run the automated test suite
```

Use the Node version in [.nvmrc](.nvmrc). Run `npm run build` before `npm run typecheck` so the generated `*.css.d.ts` files are in place. The [Community submission packet](community/listing.md) contains the listing copy and artwork.

## License

[MIT](LICENSE).
