# Runtime

- `bun install` — install dependencies
- `bun run typecheck` — TypeScript typecheck (`tsc --noEmit`)
- `bun test` — run tests
- `bun run build` — emit to `dist/`

Run the plain console example:

```bash
bun examples/cli.ts render --count 3
```

Native build (needs clang and the `scriptc` devDependency):

```bash
bunx scriptc build examples/fx-ticker.ts -o dist/apps/fx-ticker
```

scriptc type-checks the program with the nearest tsconfig
(`examples/tsconfig.json`), which relaxes `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes` — tui's shipped sources are not clean under
them (repo `tsc` stays strict). In scriptc-compiled code, use
callback-style `execFile`: the promisified `.then` form has no lowering
yet (SC2020).
The SDK has no `effect` dependency: fallible operations are plain
`async` functions that throw tagged `Error` subclasses (`_tag` +
fields, e.g. `UnknownBlockError`), so there are no Node-island imports on
the compiled path and clean builds emit zero diagnostics.
`src/mcp/session.ts` still copies `block.initialState` with
`structuredClone` at handover — behavior-preserving because session state
is replace-wholesale, never mutated in place, and block states are
JSON-friendly by convention (they also travel through JSON casts).
Never narrow or widen a block value with `as` on a compiled path: the
conversion materializes a copy built from the source layout, dropping
fields the source type does not declare (e.g. `reduce`), while Node keeps
aliasing. Read undeclared fields with `Reflect.get` instead — see
`isInteractiveBlock`.
The compiled binary passes the same MCP round-trip as Node.
