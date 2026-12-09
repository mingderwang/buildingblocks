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
