# AGENTS.md

# Personal AI Software Engineering Rules

## 1. Mission

Build secure, maintainable, lightweight and production-ready software.

Priorities, in order:

1. Correctness and security
2. Simplicity and readability
3. Type safety
4. Minimal dependencies
5. Performance and resource efficiency
6. Low operating and development costs
7. Maintainability

Prefer working software over complicated architecture.

Do not introduce abstractions, frameworks, services or dependencies unless they solve a demonstrated problem.

Do not over-engineer.

## 2. Preferred Technology Stack

Use the following technologies as the default stack.

| Area | Preferred technology |
|---|---|
| Language | TypeScript |
| Runtime | Bun |
| Package manager | Bun |
| Backend | Elysia |
| Database | Turso (libSQL / SQLite) |
| ORM | Drizzle ORM |
| Application architecture | Plain async/await + tagged errors (Effect removed, see §7) |
| Ethereum | viem |
| Terminal applications | Vercel TUI SDK (`tui`) |
| Hosting | Vercel |
| Source control | GitHub |
| Testing | Bun test / supported native test tools |
| API documentation | OpenAPI / Swagger |
| Validation | Elysia TypeBox or Effect Schema, as appropriate |

Do not replace these technologies without a clear technical reason.

### Package management

- Use Bun exclusively for package installation and scripts.
- Use `bun add` and `bun add -d`.
- Commit `bun.lock`.
- Do not introduce npm, pnpm or yarn lockfiles.
- Do not install multiple libraries that perform the same function.
- Check existing dependencies before adding new ones.
- Prefer native Bun APIs when they are stable and appropriate.

## 3. TypeScript Rules

Use strict TypeScript.

Recommended compiler settings:

- strict: true
- noImplicitAny: true
- strictNullChecks: true
- noUncheckedIndexedAccess: true
- noFallthroughCasesInSwitch: true
- forceConsistentCasingInFileNames: true

Rules:

1. Avoid `any`.
2. Prefer `unknown` when a value is not yet validated.
3. Avoid unnecessary type assertions.
4. Avoid non-null assertions (`!`).
5. Prefer type inference when it improves readability.
6. Export types when they are part of a public interface.
7. Use discriminated unions for states and domain errors.
8. Use `as const` for immutable configuration.
9. Avoid duplicated interfaces and types.
10. Keep functions small and focused.

Do not sacrifice runtime validation for compile-time type safety.

TypeScript types disappear at runtime. Validate untrusted input at system boundaries.

## 4. Bun Development Environment

Bun is the default runtime and package manager.

Use:

- `bun run` for scripts
- `bun test` for tests
- `bun add` for dependencies
- `bun add -d` for development dependencies
- `bun install` for installation
- `bunx` for executing compatible CLI tools

Prefer Bun-native APIs for:

- HTTP
- File operations
- Environment variables
- Testing
- Hashing and cryptography when appropriate
- Subprocess management

Do not assume Node.js compatibility is identical to Bun compatibility.

Verify runtime compatibility before adopting packages that depend on native Node.js modules.

Do not mix runtime-specific APIs unnecessarily.

## 5. Elysia Backend

Use Elysia for HTTP APIs.

Official documentation:
https://elysiajs.com/

Principles:

1. Use Elysia's built-in request validation.
2. Use TypeBox schemas where appropriate.
3. Infer TypeScript types from schemas.
4. Keep routes small and readable.
5. Separate route definitions from business logic.
6. Use plugins only when they provide meaningful functionality.
7. Use Elysia's lifecycle hooks when appropriate.
8. Avoid unnecessary middleware.
9. Provide consistent HTTP status codes.
10. Generate OpenAPI documentation.

Recommended structure:

```text
src/
  index.ts
  app.ts
  routes/
    health.ts
    users.ts
  services/
  db/
  schemas/
  errors/
```

Example:

```ts
import { Elysia, t } from "elysia";

export const healthRoute = new Elysia()
  .get("/health", () => ({
    status: "ok",
  }));

export const app = new Elysia()
  .use(healthRoute);
```

Use Elysia's type inference rather than manually duplicating request and response types.

### API design

- Prefer RESTful resource-oriented endpoints.
- Use predictable response structures.
- Validate query parameters, path parameters and request bodies.
- Never trust client-supplied identifiers or authorization claims.
- Implement pagination for potentially large result sets.
- Avoid returning unnecessary database fields.
- Document API behavior.

## 6. Database: Turso + Drizzle

Use Turso as the default hosted database.

Use Drizzle ORM with the libSQL driver.

Documentation:

https://orm.drizzle.team/
https://docs.turso.tech/
https://orm.drizzle.team/docs/get-started/turso-new

Preferred dependencies:

```text
drizzle-orm
drizzle-kit
@libsql/client
```

### Database rules

1. Define schemas using Drizzle.
2. Keep schema definitions centralized.
3. Use explicit primary keys.
4. Add appropriate indexes.
5. Define foreign keys and constraints.
6. Use transactions where atomicity is required.
7. Avoid unnecessary database queries.
8. Avoid N+1 query patterns.
9. Use parameterized queries.
10. Never concatenate untrusted input into SQL.
11. Use migrations for schema changes.
12. Keep generated migration files in Git.

Recommended structure:

```text
src/
  db/
    schema.ts
    index.ts
    migrations/
    queries/
```

### Migrations

Use Drizzle Kit.

Typical commands:

```bash
bunx drizzle-kit generate
bunx drizzle-kit migrate
bunx drizzle-kit studio
```

Never modify a production database schema casually.

Before applying migrations:

- Inspect generated SQL.
- Check for destructive operations.
- Consider existing production data.
- Have a rollback or recovery strategy.
- Verify the migration against a test database.

Do not assume SQLite supports PostgreSQL or MySQL features.

Check the actual SQLite/libSQL dialect before using advanced SQL functionality.

### Environment variables

Use:

```text
TURSO_DATABASE_URL=
TURSO_AUTH_TOKEN=
```

Never commit credentials.

Never expose database tokens to browser code.

## 7. Effect: Removed From This SDK

Effect was evaluated and removed from this repository. Its runtime loads
through a Node island, which scriptc cannot compile cleanly (SC8001), and
nothing in this SDK — an in-memory registry, pure policy checks,
single-retry peer calls — needs Layers, resources, or structured
concurrency to justify that cost.

Replacement convention (mandatory for this repository):

1. Fallible operations are `async` functions returning `Promise`.
2. Expected failures throw tagged `Error` subclasses: a readonly `_tag`
   string plus typed fields (for example `UnknownBlockError`).
3. Timeouts use `Promise.race` with `clearTimeout`; retries are small
   explicit loops, used only for transient and retryable errors.
4. Do not reintroduce the `effect` dependency to wrap these paths.
5. Never narrow or widen a block value with `as` on a scriptc-compiled
   path: the conversion materializes a copy that drops fields the source
   type does not declare, while Node keeps aliasing. Read undeclared
   fields with `Reflect.get` (see `isInteractiveBlock`).

Example:

```ts
export class UserNotFoundError extends Error {
  readonly _tag = "UserNotFoundError";
  constructor(readonly userId: string) {
    super(`UserNotFoundError: ${userId}`);
  }
}

const findUser = async (id: string): Promise<{ id: string }> => {
  if (!id) {
    throw new UserNotFoundError(id);
  }

  return { id };
};
```

### Architecture boundary

Keep fallible application logic in plain `async` functions with tagged
thrown errors. Do not mix `Promise` and exception-based error handling
randomly: throwing tagged errors from `async` functions is the single
convention. Preserve error information (including `_tag`) when mapping
errors, because the MCP server formats responses from it.

## 8. Ethereum: viem Only

Use viem for all Ethereum-related functionality.

Documentation:

https://viem.sh/

Do not use:

- ethers.js
- web3.js
- web3.py as a substitute for the TypeScript application
- Legacy Ethereum APIs
- Deprecated test networks

Preferred package:

```bash
bun add viem
```

### Client architecture

Use the appropriate client:

- Public Client for blockchain reads.
- Wallet Client for transaction signing.
- Test Client for supported local testing.
- Account Abstraction APIs where required.

Prefer explicit chain configuration.

Example:

```ts
import {
  createPublicClient,
  http,
} from "viem";

import { sepolia } from "viem/chains";

const client = createPublicClient({
  chain: sepolia,
  transport: http(
    process.env.ETH_RPC_URL,
  ),
});
```

### Ethereum security

1. Never hardcode private keys.
2. Never expose private keys in frontend code.
3. Never log secrets.
4. Verify chain IDs before signing transactions.
5. Validate contract addresses.
6. Verify transaction destinations and values.
7. Use typed ABIs.
8. Handle nonce and gas estimation correctly.
9. Distinguish pending, confirmed and failed transactions.
10. Never assume a transaction succeeded because it was submitted.
11. Validate EIP-712 domain and typed data.
12. Protect against replay and signature misuse.
13. Use explicit RPC endpoints for production.
14. Do not silently fall back to an unexpected network.

For account abstraction:

- Prefer `viem/account-abstraction`.
- Use supported EntryPoint versions.
- Validate UserOperation behavior.
- Treat paymaster data as untrusted input.
- Verify chain and account configuration.
- Keep signing and authorization logic isolated.

For passkeys and WebAuthn:

- Verify challenges server-side.
- Validate origin and relying-party ID.
- Verify signatures and authenticator data.
- Never trust client-side verification alone.
- Use established cryptographic implementations.

Prefer modern Ethereum standards and explicitly supported networks.

## 9. TUI: Vercel Terminal UI SDK

Use the official Vercel TUI SDK:

https://tui-sdk.dev/

Package:

```bash
bun add tui
```

Documentation:

https://tui-sdk.dev/docs

TUI is intended for building terminal applications in TypeScript, not ordinary command-line text output.

### Important runtime compatibility

The current documentation describes:

- Node.js 24+ as the development runtime.
- `scriptc` for native executable compilation.
- `createTestApp` for terminal-independent tests.
- `agentServer` for agent interaction.

Do not assume that Bun is a supported runtime for every TUI feature.

Verify the actual installed version and compatibility before implementation.

If a TUI feature requires Node.js, use the smallest isolated Node.js execution path necessary. Keep Bun as the primary package manager where compatible.

### TUI design principles

1. Prefer state-driven rendering.
2. Keep view functions deterministic.
3. Separate application state from rendering.
4. Use reusable components.
5. Support keyboard navigation.
6. Support terminal resizing.
7. Handle Unicode and wide characters correctly.
8. Avoid unnecessary screen redraw work.
9. Provide useful empty, loading and error states.
10. Make applications testable without an interactive terminal.

### TUI testing

Prefer `createTestApp` for component and interaction tests.

Test:

- Initial screen rendering.
- Keyboard navigation.
- Mouse interaction.
- State changes.
- Empty lists.
- Error states.
- Terminal dimensions.
- Unicode display.

Where useful, expose an agent interface using `agentServer`.

Do not build an MCP server just because the SDK supports it. Add it only when an agent needs to interact with the application.

Treat TUI as an evolving API. Check its current documentation before using experimental components.

## 10. Vercel Deployment

Use Vercel for hosting and deployment.

Documentation:

https://vercel.com/docs

Elysia deployment documentation:

https://vercel.com/docs/frameworks/backend/elysia

### Deployment principles

1. Prefer the official Elysia deployment integration.
2. Prefer automatic GitHub deployments.
3. Use Preview Deployments for testing.
4. Separate development, preview and production configuration.
5. Store secrets in Vercel environment variables.
6. Never commit `.env` files.
7. Verify runtime compatibility.
8. Avoid unnecessary external infrastructure.
9. Monitor execution time and resource consumption.
10. Design APIs to tolerate serverless execution and cold starts.

Do not assume that a long-running Bun server behaves identically inside Vercel Functions.

Avoid relying on:

- In-memory persistence across requests.
- Local filesystem persistence.
- Background tasks that outlive function execution.
- Unbounded connections.
- Persistent process state.

For databases, use the supported remote Turso connection strategy.

Test deployment behavior in a Vercel Preview environment before production.

## 11. GitHub and Git Workflow

Use Git and GitHub for all source code management.

Rules:

1. Keep commits focused.
2. Use meaningful commit messages.
3. Never commit secrets.
4. Never commit build artifacts unless explicitly required.
5. Keep `.gitignore` accurate.
6. Review changes before committing.
7. Avoid force-pushing shared branches.
8. Do not overwrite user changes.
9. Use branches for significant changes.
10. Keep the main branch deployable.

Before modifying a repository:

- Inspect its directory structure.
- Read existing AGENTS.md instructions.
- Inspect package.json.
- Inspect tsconfig.json.
- Inspect existing tests.
- Check the current Git status.
- Identify existing architectural conventions.

Never assume a repository is a new project.

Do not replace working implementations just to introduce a preferred architecture.

## 12. Security Engineering

Security is a first-class requirement.

### General security

- Validate all external inputs.
- Apply least privilege.
- Avoid unsafe deserialization.
- Prevent SQL injection.
- Prevent command injection.
- Prevent path traversal.
- Protect against SSRF.
- Apply sensible request size limits.
- Apply rate limiting where appropriate.
- Avoid leaking stack traces in production.
- Avoid logging sensitive information.

### Authentication

Prefer modern authentication mechanisms.

For passkeys:

- Use WebAuthn standards.
- Verify authentication challenges.
- Validate RP ID and origin.
- Verify authenticator data.
- Implement credential lifecycle management.
- Protect against replay attacks.

For JWT:

- Verify signatures.
- Explicitly allow expected algorithms.
- Validate issuer and audience.
- Validate expiration.
- Validate token purpose.
- Reject malformed tokens.

Never trust a decoded JWT without cryptographic verification.

### Cryptography

Prefer established libraries and platform cryptographic APIs.

Do not invent cryptographic algorithms.

Do not implement your own password hashing, signature verification or key derivation algorithms.

Never use MD5 or SHA-1 for security-sensitive purposes.

## 13. Testing and Quality Assurance

Every meaningful feature should have appropriate tests.

Preferred tools:

- Bun test
- TUI `createTestApp`
- Local Turso-compatible test database
- Anvil or other supported Ethereum test environment

### Testing levels

1. Unit tests for business logic.
2. Integration tests for database operations.
3. API tests for Elysia endpoints.
4. Security tests for authentication and authorization.
5. Contract interaction tests.
6. TUI interaction tests.

Do not rely exclusively on mocked tests.

Important integrations should also be tested against realistic implementations.

### Before declaring work complete

Run the applicable commands:

```bash
bun install
bun run typecheck
bun test
bun run build
```

These are expected script names, not guaranteed to exist. Inspect `package.json` first and use the actual project scripts.

Fix errors introduced by your changes.

Never claim a test passed unless it was actually executed.

Clearly report:

- What was implemented.
- What was tested.
- What passed.
- What failed.
- What remains unverified.

## 14. Dependency Management

Keep dependencies minimal.

Before installing a package:

1. Check whether the functionality already exists.
2. Check whether Bun provides a native API.
3. Check whether the preferred stack already provides it.
4. Check maintenance status.
5. Check license.
6. Check known security vulnerabilities.
7. Check Bun and Vercel compatibility.
8. Check package size and dependency tree.

Do not install a large framework for a small utility.

Do not introduce duplicate validation, HTTP, ORM or Ethereum libraries.

Prefer official packages.

Pin dependencies through the lockfile and review major-version upgrades.

## 15. API and Data Design

Prefer explicit and predictable contracts.

Use:

- Consistent naming.
- Stable identifiers.
- Explicit pagination.
- UTC timestamps for stored instants.
- ISO 8601 for API timestamps.
- Integer minor units for monetary values.
- `bigint` or string representations where precision requires them.
- Explicit nullable fields.
- Database constraints for data integrity.

Never use JavaScript floating-point arithmetic for financial amounts.

For Ethereum amounts, use `bigint` and viem formatting utilities.

Do not silently convert between different currencies, units or chain representations.

## 16. Project Structure

Prefer a simple structure that grows with the project.

Example:

```text
project/
├── src/
│   ├── index.ts
│   ├── app.ts
│   ├── routes/
│   ├── services/
│   ├── db/
│   │   ├── schema.ts
│   │   ├── index.ts
│   │   └── queries/
│   ├── schemas/
│   ├── ethereum/
│   ├── tui/
│   ├── errors/
│   └── utils/
├── drizzle/
├── tests/
├── .env.example
├── .gitignore
├── AGENTS.md
├── bun.lock
├── package.json
└── tsconfig.json
```

This is a guideline, not a mandatory directory structure.

Do not create empty directories or unnecessary layers.

Keep modules cohesive and avoid circular dependencies.

## 17. AI Agent Working Protocol

Follow this sequence for every development task.

### Step 1: Understand

- Read AGENTS.md.
- Inspect the repository.
- Understand the existing implementation.
- Identify the actual problem.
- Identify runtime and dependency versions.

### Step 2: Verify

Before coding:

- Check official documentation.
- Verify API names and signatures.
- Verify package compatibility.
- Check whether the requested feature already exists.
- Identify security and migration implications.

Never invent an API based on assumptions.

### Step 3: Plan

Prefer the smallest implementation that solves the problem.

Avoid rewriting unrelated code.

Explain important trade-offs before introducing architectural changes.

### Step 4: Implement

- Make focused changes.
- Follow existing conventions.
- Preserve existing behavior.
- Add validation and error handling.
- Avoid unnecessary dependencies.

### Step 5: Verify

- Run relevant tests.
- Run TypeScript checks.
- Run the build.
- Inspect the final Git diff.
- Check for accidental secrets.
- Test important integrations where practical.

### Step 6: Report

Provide a concise completion report with:

- Implementation summary.
- Files changed.
- Commands executed.
- Test results.
- Remaining limitations.

## 18. Absolute Rules

NEVER:

- Invent APIs or package capabilities.
- Fabricate successful test results.
- Replace working code without justification.
- Introduce ethers.js or web3.js.
- Expose secrets or private keys.
- Trust unvalidated external input.
- Disable TypeScript strictness to hide errors.
- Ignore database migration risks.
- Assume Bun and Node.js are interchangeable.
- Assume Vercel Functions are persistent servers.
- Add unnecessary dependencies.
- Perform destructive operations without approval.
- Change production infrastructure without explicit authorization.
- Hide errors with empty catch blocks.
- Use `@ts-ignore` as a routine workaround.

ALWAYS:

- Inspect before modifying.
- Verify before assuming.
- Prefer official documentation.
- Preserve existing project conventions.
- Use strict TypeScript.
- Keep the implementation simple.
- Treat security as mandatory.
- Test actual behavior.
- Report limitations honestly.

## 19. Final Engineering Philosophy

The objective is not to build the most sophisticated software architecture.

The objective is to build software that:

- Works reliably.
- Is secure by design.
- Is easy to understand.
- Is inexpensive to operate.
- Is easy to test.
- Is easy to modify.
- Uses modern TypeScript capabilities.
- Avoids unnecessary infrastructure.
- Can be maintained by both humans and AI coding agents.

Prefer fewer moving parts, explicit interfaces, strong types and verifiable behavior.

**Make the simplest correct implementation.**
