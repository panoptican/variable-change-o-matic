import * as esbuild from "esbuild";
import * as fs from "fs";

const watch = process.argv.includes("--watch");

// Build main thread (code.ts)
const codeConfig = {
  entryPoints: ["src/code.ts"],
  bundle: true,
  outfile: "dist/code.js",
  sourcemap: "inline",
  target: "es2017",
  format: "iife",
};

// Build UI script (ui.ts) — bundled inline into HTML
const uiConfig = {
  entryPoints: ["src/ui.ts"],
  bundle: true,
  write: false,
  sourcemap: "inline",
  target: "es2017",
  format: "iife",
};

async function build() {
  await esbuild.build(codeConfig);

  const uiResult = await esbuild.build(uiConfig);
  const uiScript = uiResult.outputFiles[0].text;

  // Collect all CSS files from src/ui/
  let css = "";
  const cssDir = "src/ui";
  if (fs.existsSync(cssDir)) {
    for (const f of fs.readdirSync(cssDir)) {
      if (f.endsWith(".css")) css += fs.readFileSync(`${cssDir}/${f}`, "utf8") + "\n";
    }
  }

  const html = fs.readFileSync("src/ui.html", "utf8");
  fs.mkdirSync("dist", { recursive: true });
  fs.writeFileSync(
    "dist/ui.html",
    html.replace("UI_CSS_PLACEHOLDER", css).replace("UI_SCRIPT_PLACEHOLDER", uiScript)
  );

  console.log("Build complete");
}

if (watch) {
  const ctx = await esbuild.context(codeConfig);
  await ctx.watch();
  // For watch mode, also do initial UI build
  await build();
  console.log("Watching for changes...");
} else {
  await build();
}
