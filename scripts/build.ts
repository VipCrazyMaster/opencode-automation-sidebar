import solidPlugin from "@opentui/solid/bun-plugin"
import { rm } from "node:fs/promises"

const DIST = "dist"
const OUT = "dist/tui.tsx"
const PLUGIN_ID = "local.sidebar.automation"

const fail = (message: string): never => {
  process.stderr.write(`build failed: ${message}\n`)
  process.exit(1)
}

await rm(DIST, { recursive: true, force: true })

const result = await Bun.build({
  entrypoints: ["tui.tsx"],
  target: "bun",
  format: "esm",
  packages: "external",
  plugins: [solidPlugin],
  sourcemap: "none",
})

if (!result.success) {
  for (const log of result.logs) process.stderr.write(`${String(log)}\n`)
  fail("Bun.build reported errors")
}

const output = result.outputs[0]
if (!output) fail("Bun.build produced no outputs")

const code = await output.text()
if (code.trim().length === 0) fail("compiled output is empty")
if (!code.includes(PLUGIN_ID)) fail(`compiled output does not contain plugin id ${PLUGIN_ID}`)
if (code.includes("@jsxImportSource")) fail("JSX directive survived compilation; JSX was not compiled")

// Write explicitly as dist/tui.tsx so it matches package.json exports["./tui"].
await Bun.write(OUT, code)

const written = await Bun.file(OUT).text()
if (written.trim().length === 0) fail(`${OUT} is empty after write`)
if (!written.includes(PLUGIN_ID)) fail(`${OUT} is missing plugin id ${PLUGIN_ID}`)
process.stdout.write(`built ${OUT} (${written.length} bytes)\n`)
