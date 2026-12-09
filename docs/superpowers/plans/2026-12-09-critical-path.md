# Critical Path Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Next.js app that loads one Asana project's tasks, builds the dependency graph, and shows cycles, the
critical path, blocked work with blocking depth, and orphaned tasks as an accessible table and an interactive graph.

**Architecture:** Three layers with lint-enforced boundaries. `src/domain/graph` holds pure graph algorithms with no
I/O. `src/lib/asana` is a typed HTTP client with pagination, retries and error mapping, and knows nothing of graphs.
`src/server` + `src/adapters` orchestrate: fetch → adapt → build → analyse, and return a `Result`. Server components
render the analysis; client components handle the table, the graph and shared selection.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4, zod 4, `@xyflow/react` 13,
`@dagrejs/dagre` 3, Vitest 5 + Testing Library + jsdom, fast-check 4, axe-core, ESLint (flat config), Prettier, npm,
Node 24, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-09-critical-path-design.md`. Read it before starting any task.

## Global Constraints

- TypeScript `strict: true`. No `any` in `src/` (lint error).
- `src/domain/**` imports nothing outside `src/domain/**`: no `react`, `next`, `zod`, `@/lib`, `@/server`,
  `@/adapters`, `@/components`, `@/app`. Enforced by ESLint (Task 1).
- `src/lib/asana/**` imports nothing from `@/domain`, `@/server`, `@/adapters`, `@/components`, `@/app`, `react`, `next`.
- Base URL `https://app.asana.com/api/1.0`. Auth header `Authorization: Bearer <ASANA_PAT>`.
- Page size `limit=100`. Per-request timeout 15 000 ms. All fetches `cache: 'no-store'`.
- 429: honour `Retry-After` (seconds). Up to 3 retries while the cumulative wait is ≤ 30 s. If the header is missing,
  wait 10 s.
- 5xx and network errors: up to 2 retries, exponential backoff (base 500 ms) with jitter.
- External task lookups: concurrency 5, at most 200.
- Env vars: `ASANA_PAT`, `ALLOWED_PROJECT_GIDS` (comma-separated). Production = `VERCEL_ENV === 'production'` or
  `NODE_ENV === 'production'`. In production, an unset allowlist refuses every project.
- Edge direction everywhere in the domain: **blocker → blocked**.
- Completion `'unknown'` is treated as incomplete.
- Tests never call the network. Client tests inject `fetch` and `sleep`.
- Status is never conveyed by colour alone (text + icon).
- Commit after every task, message prefixed `feat:`, `test:`, `chore:`, `docs:` or `ci:`.

## Review Focus

1. **Tasks with empty names.** Asana allows `name: ""`. Expected: schema accepts it, UI shows "(untitled task)".
   Test in Task 7 (schema) and Task 11 (row label).
2. **The same task appearing on two pages** (data changed mid-pagination). Expected: `buildGraph` keeps the first and
   doesn't duplicate nodes or edges. Test in Task 2.
3. **Token pasted with whitespace or a trailing newline** into the env. Expected: trimmed; empty after trim means
   `missing_token`. Test in Task 9.
4. **429 with no `Retry-After` header.** Expected: wait 10 s (within budget), then retry. Test in Task 7.
5. **Large projects (1,000 tasks).** Expected: layout completes in < 2 s and the graph renders only visible elements.
   Test in Task 12 (layout timing).

---

## File map

```
.github/workflows/ci.yml
.env.example
eslint.config.mjs                 import boundaries
vitest.config.mts
src/lib/result.ts                 Result<T, E>, ok(), err()
src/domain/graph/
  types.ts  build.ts  scc.ts  cycles.ts  blocking.ts  critical-path.ts  orphans.ts  analyze.ts  index.ts
src/lib/asana/
  errors.ts  client.ts  schemas.ts  paginate.ts  projects.ts  tasks.ts
src/adapters/asana-to-domain.ts
src/server/
  config.ts  parse-project-ref.ts  load-project.ts  load-error.ts
src/demo/demo-project.ts
src/app/
  layout.tsx  page.tsx  open/route.ts  p/[gid]/page.tsx  demo/page.tsx
src/components/
  analysis-view.tsx  load-error-view.tsx  status-label.tsx
  summary/summary-bar.tsx  summary/cycles-list.tsx  summary/critical-path-list.tsx  summary/diagnostics-list.tsx
  task-table/task-table.tsx  task-table/sort-filter.ts
  graph/dependency-graph.tsx  graph/layout.ts  graph/task-node.tsx
tests/
  fixtures/graph.ts               g() builder
  fixtures/asana/*.json           sanitised responses
  domain/*.test.ts  asana/*.test.ts  server/*.test.ts  components/*.test.tsx
README.md
```

---

### Task 1: Scaffold, tooling, import boundaries, CI

**Files:**
- Create: Next.js scaffold, `vitest.config.mts`, `eslint.config.mjs` (modify the generated one), `.prettierrc.json`,
  `.env.example`, `.github/workflows/ci.yml`, `src/lib/result.ts`, `tests/smoke.test.ts`
- Modify: `package.json` scripts, `tsconfig.json`

**Interfaces:**
- Produces: `src/lib/result.ts`:
  `type Result<T, E> = { ok: true; value: T } | { ok: false; error: E }`, `ok<T>(value: T)`, `err<E>(error: E)`.
- Produces: npm scripts `dev`, `build`, `start`, `typecheck` (`tsc --noEmit`), `lint` (`eslint .`), `test`
  (`vitest run`), `test:watch`, `format` (`prettier --write .`).
- Produces: path alias `@/*` → `src/*`, in both tsconfig and vitest config (`resolve.alias`).

- [ ] **Step 1: Initialise git and scaffold**

```powershell
git init -b main
npx create-next-app@latest . --ts --eslint --tailwind --app --src-dir --import-alias "@/*" --use-npm --yes
```

If create-next-app refuses because `docs/` exists, move `docs/` to the scratchpad, scaffold, then move it back.
Expected: `npm run dev` serves the starter page.

- [ ] **Step 2: Install dev and runtime dependencies**

```powershell
npm i zod @xyflow/react @dagrejs/dagre
npm i -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom axe-core fast-check prettier
```

- [ ] **Step 3: Configure Vitest**

Configure `vitest.config.mts`: `@vitejs/plugin-react`, alias `@` → `src`, default `environment: 'node'`, `include:
['tests/**/*.test.{ts,tsx}']`. UI test files opt into jsdom with a `// @vitest-environment jsdom` docblock. Add a
`tests/setup-dom.ts` that imports `@testing-library/jest-dom/vitest`, wired through `setupFiles`.

- [ ] **Step 4: Write the smoke test for `result.ts`**

```ts
// tests/smoke.test.ts
import { ok, err } from '@/lib/result';
test('ok and err discriminate', () => {
  expect(ok(1)).toEqual({ ok: true, value: 1 });
  expect(err('x')).toEqual({ ok: false, error: 'x' });
});
```

Run: `npx vitest run tests/smoke.test.ts`. Expected: FAIL (module not found). Implement `src/lib/result.ts`, then rerun.
Expected: PASS.

- [ ] **Step 5: Add the import-boundary lint rules**

In `eslint.config.mjs`, add `no-restricted-imports` blocks:
- `files: ['src/domain/**']`, patterns: `@/*`, `../*` (outside the folder), `react`, `react-*`, `react/**`, `next`,
  `next/**`, `zod`. Message: "Domain code must stay pure: no I/O, framework or app imports."
- `files: ['src/lib/asana/**']`, patterns: `@/domain/**`, `@/server/**`, `@/adapters/**`, `@/components/**`,
  `@/app/**`, `react`, `next`, `next/**`. Message: "The API client must not depend on domain or UI code."

Also enable `@typescript-eslint/no-explicit-any: 'error'`.

- [ ] **Step 6: Prove the boundary rule fires**

Temporarily create `src/domain/graph/_probe.ts` containing `import 'react';`. Run `npm run lint`.
Expected: an error that quotes the domain message. Delete the probe and rerun. Expected: clean.

- [ ] **Step 7: Add `.env.example` and confirm `.env*` is ignored**

```
# Asana Personal Access Token: https://app.asana.com/0/my-apps
ASANA_PAT=
# Comma-separated project gids this deployment may load. Required in production.
ALLOWED_PROJECT_GIDS=
```

Make sure `.gitignore` ignores `.env*` but **not** `.env.example` (add `!.env.example`).
Run: `git check-ignore .env.local` → ignored. `git check-ignore .env.example` → no output.

- [ ] **Step 8: Add the CI workflow**

Create `.github/workflows/ci.yml`: name `CI`, triggers `push` and `pull_request`, job on `ubuntu-latest` with
`actions/setup-node` (Node 24, npm cache). Steps: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`,
`npm run build`.

- [ ] **Step 9: Verify all four checks locally**

Run: `npm run typecheck; npm run lint; npm test; npm run build`. Expected: all succeed.

- [ ] **Step 10: Commit**

```powershell
git add -A
git commit -m "chore: scaffold Next.js app with Vitest, lint boundaries and CI"
```

---

### Task 2: Domain types and `buildGraph`

**Files:**
- Create: `src/domain/graph/types.ts`, `src/domain/graph/build.ts`, `src/domain/graph/index.ts`,
  `tests/fixtures/graph.ts`
- Test: `tests/domain/build.test.ts`

**Interfaces:**
- Produces (`types.ts`): exactly the types in the spec's "Data model" section: `TaskId`, `TaskInput`,
  `ExternalTaskInput` (with `status: 'resolved' | 'inaccessible' | 'not_fetched'`), `Completion`, `TaskNode` (`origin:
  'project' | 'external' | 'inaccessible'`), `DependencyGraph`, `Diagnostic` (add `| { kind: 'not_fetched_reference';
  from: TaskId; to: TaskId }`).
- Produces: `buildGraph(tasks: readonly TaskInput[], externals?: readonly ExternalTaskInput[]): DependencyGraph`.
- Produces: `isIncomplete(node: TaskNode): boolean` (true when `completed !== true`).
- Produces (test helper): `g(spec: Record<string, string[]>, opts?: { done?: string[]; unknown?: string[]; external?:
  string[] }): DependencyGraph`. `spec` maps each task id to the ids it **depends on**. Ids listed only in values become
  external nodes when listed in `opts.external`, and dangling (`not_fetched`) otherwise. `done` marks completed.
  `unknown` marks external nodes inaccessible. Every task's name is its id.

Rules for `buildGraph`:
- Edges come from `dependsOn` (dep → task) and `dependedOnBy` (task → dependent), deduplicated.
- Duplicate `TaskInput` ids: keep the first.
- Self-reference: the edge is kept (so it shows as a cycle) and a `self_reference` diagnostic is added once.
- A referenced id that isn't a project task becomes a node. With an `ExternalTaskInput` of status `resolved` it becomes
  `origin: 'external'` with that name and completion. With `inaccessible` or `not_fetched`, or with no entry, it becomes
  `origin: 'inaccessible'`, `completed: 'unknown'`, name `"Task <gid>"`. Diagnostic per edge: `external_reference`,
  `inaccessible_reference` or `not_fetched_reference`.
- `asymmetric_edge`: only when both ends are project tasks and the edge was seen from one side only.
- Every node has entries (possibly empty sets) in both `successors` and `predecessors`.
- Diagnostics are sorted deterministically (by kind, then ids).

- [ ] **Step 1: Write failing tests** in `tests/domain/build.test.ts`:

```ts
test('edge from dependsOn points blocker -> blocked', () => {
  const graph = buildGraph([t('A', { dependsOn: ['B'] }), t('B')]);
  expect([...graph.successors.get('B')!]).toEqual(['A']);
  expect([...graph.predecessors.get('A')!]).toEqual(['B']);
});
test('edge seen from both sides is stored once and is not asymmetric', ...);       // A.dependsOn B, B.dependedOnBy A
test('edge seen from one side only between project tasks is asymmetric', ...);    // diagnostic { kind: 'asymmetric_edge', blocker: 'B', blocked: 'A' }
test('duplicate task ids keep the first occurrence', ...);                         // names 'first'/'second' → 'first'; edge count unchanged
test('self reference keeps the edge and adds one diagnostic', ...);                // successors A has A; diagnostics has exactly one self_reference
test('resolved external becomes an external node with its status', ...);           // origin 'external', completed false, diagnostic external_reference
test('inaccessible and missing externals become unknown nodes', ...);              // origin 'inaccessible', completed 'unknown', name 'Task X'
test('dependent outside the project is discovered from dependedOnBy', ...);        // A.dependedOnBy ['Z'] → edge A→Z, Z external
test('empty input gives an empty graph', ...);                                     // nodes.size 0, no diagnostics
```

`t(id, partial?)` is a local helper that builds a `TaskInput` with defaults (`name: id`, `completed: false`, empty
arrays, `isMilestone: false`).

- [ ] **Step 2: Run to fail.** `npx vitest run tests/domain/build.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `types.ts`, `build.ts`, `index.ts` (re-exports), and `tests/fixtures/graph.ts` (`g`).**
- [ ] **Step 4: Run to pass.** Same command. Expected: PASS. Also run `npm run lint` and expect it clean (boundary holds).
- [ ] **Step 5: Commit.** `git commit -m "feat: dependency graph model and builder"`

---

### Task 3: Strongly connected components and cycles

**Files:**
- Create: `src/domain/graph/scc.ts`, `src/domain/graph/cycles.ts`
- Test: `tests/domain/scc.test.ts`, `tests/domain/cycles.test.ts`

**Interfaces:**
- Consumes: `DependencyGraph`, `isIncomplete`, `g()`.
- Produces: `stronglyConnectedComponents(nodeIds: readonly TaskId[], successorsOf: (id: TaskId) => Iterable<TaskId>):
  TaskId[][]`. This is iterative Tarjan. Each component is sorted by id. Visit order is `nodeIds` sorted ascending.
  Successors outside `nodeIds` are ignored, which is how it runs on subgraphs.
- Produces: `interface Cycle { id: string; members: TaskId[]; witness: TaskId[]; active: boolean }`. `id` is
  `members.join('|')`. `witness` is a closed loop that starts and ends at `members[0]`, e.g. `['A','B','C','A']`. A
  self-loop is `['A','A']`.
- Produces: `findCycles(graph: DependencyGraph): Cycle[]`, sorted by `id`.
- Produces: `activeCycleMembers(graph: DependencyGraph): Set<TaskId>`. These are the members of cycles in the incomplete
  subgraph.

Implementation notes:
- Tarjan must use an explicit stack (no recursion).
- A component is a cycle if it has size ≥ 2, or size 1 with a self-edge.
- Witness: BFS from `members[0]` over edges restricted to the component, until an edge returns to `members[0]`. Follow
  parent pointers back to build the loop. This gives the shortest loop through that node.
- `active`: the cycle is active if any component of the incomplete subgraph (SCC over incomplete nodes) is a cycle
  whose members are all in this cycle's members.

- [ ] **Step 1: Write failing tests:**

```ts
// scc.test.ts
test('10 000-node chain completes without stack overflow', () => {
  const ids = Array.from({ length: 10_000 }, (_, i) => `n${String(i).padStart(5, '0')}`);
  const succ = (id: string) => { const i = ids.indexOf(id); return i < ids.length - 1 ? [ids[i + 1]] : []; };
  // use a Map for succ in the real test to stay O(n)
  expect(stronglyConnectedComponents(ids, succ)).toHaveLength(10_000);
});
test('ignores successors outside the given node set', ...);

// cycles.test.ts
test('length-1 cycle: self reference', () =>
  expect(findCycles(g({ A: ['A'] }))).toEqual([{ id: 'A', members: ['A'], witness: ['A', 'A'], active: true }]));
test('length-2 cycle', ...);                         // g({ A:['B'], B:['A'] }) → one Cycle, members ['A','B'], witness length 3, expectValidLoop
test('length-n cycle (5)', ...);                     // members length 5, witness length 6
test('no cycles in a DAG (diamond)', ...);           // g({ B:['A'], C:['A'], D:['B','C'] }) → []
test('two disjoint cycles are reported separately', ...);
test('cycle with a tail reports only the loop members', ...);   // A→B→C→A plus C→D
test('figure-8: two loops sharing a node form one component', ...); // loops A→B→C→A and A→D→E→A → one Cycle, members ['A','B','C','D','E']
test('cycle broken by a completed task is inactive', ...);       // g({A:['C'],B:['A'],C:['B']}, { done: ['B'] }) → active false
test('activeCycleMembers excludes inactive cycles', ...);
test('results are sorted and deterministic across input orderings', ...);
```

Add a helper `expectValidLoop(graph, witness)` that asserts first === last and that every consecutive pair is an edge
(blocker → blocked).

- [ ] **Step 2: Run to fail.** `npx vitest run tests/domain/scc.test.ts tests/domain/cycles.test.ts`
- [ ] **Step 3: Implement `scc.ts` and `cycles.ts`.**
- [ ] **Step 4: Run to pass.**
- [ ] **Step 5: Commit.** `git commit -m "feat: iterative Tarjan SCC and cycle detection"`

---

### Task 4: Blocking depth

**Files:**
- Create: `src/domain/graph/blocking.ts`
- Test: `tests/domain/blocking.test.ts`

**Interfaces:**
- Consumes: `activeCycleMembers`, `isIncomplete`.
- Produces: `type BlockingState = { kind: 'complete' } | { kind: 'ready' } | { kind: 'blocked'; depth: number } | {
  kind: 'deadlocked' }`.
- Produces: `blockingStates(graph: DependencyGraph): Map<TaskId, BlockingState>`, with an entry for every node.
- Produces: `deadlockedTasks(graph: DependencyGraph): Set<TaskId>`. These are active-cycle members plus everything
  reachable from them through incomplete nodes (forward BFS over `successors`, visiting only incomplete nodes).

Rules: completed node → `complete`. Deadlocked → `deadlocked`. Otherwise depth over incomplete predecessors: `0` →
`ready`, `n ≥ 1` → `blocked` with `depth: n`, where `depth = 1 + max(depth(incomplete predecessor))`. This is computed
in Kahn order over incomplete, non-deadlocked nodes.

- [ ] **Step 1: Write failing tests:**

```ts
test('chain A→B→C: depths 0,1,2', () => {
  const s = blockingStates(g({ A: [], B: ['A'], C: ['B'] }));
  expect(s.get('A')).toEqual({ kind: 'ready' });
  expect(s.get('B')).toEqual({ kind: 'blocked', depth: 1 });
  expect(s.get('C')).toEqual({ kind: 'blocked', depth: 2 });
});
test('diamond takes the longer branch', ...);          // B:['A'], C:['X'], X:['A'], D:['B','C'] → D depth 3
test('completed blocker does not block', ...);         // B:['A'] done A → B ready
test('incomplete external blocker blocks', ...);       // B:['E'] external E incomplete → B blocked depth 1
test('unknown-status blocker blocks', ...);            // B:['E'] unknown E → B blocked depth 1
test('cycle members and their descendants are deadlocked', ...); // A↔B↔C loop, D:['C'] → A,B,C,D deadlocked
test('task downstream of an inactive cycle is not deadlocked', ...);
test('completed tasks are complete even inside a cycle', ...);
```

- [ ] **Step 2: Run to fail.** `npx vitest run tests/domain/blocking.test.ts`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to pass.**
- [ ] **Step 5: Commit.** `git commit -m "feat: blocking depth with deadlock propagation"`

---

### Task 5: Critical path

**Files:**
- Create: `src/domain/graph/critical-path.ts`
- Test: `tests/domain/critical-path.test.ts`

**Interfaces:**
- Consumes: `deadlockedTasks`, `isIncomplete`.
- Produces: `interface CriticalPath { path: TaskId[]; length: number; excludedCount: number }`. `path` is ordered from
  first blocker to final task. `length` is the sum of weights. `excludedCount` is the number of deadlocked incomplete
  nodes.
- Produces: `criticalPath(graph: DependencyGraph, options?: { weight?: (node: TaskNode) => number }): CriticalPath`.
  The default weight is `() => 1`.

Algorithm: restrict to incomplete, non-deadlocked nodes (externals included). Run Kahn's topological sort. Process the
ready queue in tie-break order so results are deterministic. Then
`dist(v) = weight(v) + max(dist(u))` over in-subgraph predecessors, keeping the argmax predecessor.

Tie-break comparator, used both for choosing between equal-`dist` predecessors and for choosing the end node among
equal maxima: `dueOn` ascending, with missing last, then id ascending. Walk back from the chosen end node. An empty
subgraph gives `{ path: [], length: 0, excludedCount }`.

- [ ] **Step 1: Write failing tests:**

```ts
test('linear chain is the whole chain', () =>
  expect(criticalPath(g({ A: [], B: ['A'], C: ['B'] }))).toEqual({ path: ['A', 'B', 'C'], length: 3, excludedCount: 0 }));
test('diamond picks the longer branch', ...);            // A→B→D, A→X→Y→D → ['A','X','Y','D']
test('disconnected subgraphs: the longest component wins', ...);
test('ties are broken by due date then id', ...);        // two equal chains; the one with earlier dueOn wins; swap inputs order → same answer
test('completed tasks are dropped', ...);                // A done, B:['A'], C:['B'] → ['B','C']
test('deadlocked tasks are excluded and counted', ...);  // loop A,B,C + D:['C'] + E:['F'], F → path ['F','E'], excludedCount 4
test('custom weight changes the winner', ...);           // weight from a lookup map
test('empty graph', ...);                                // { path: [], length: 0, excludedCount: 0 }
test('single node', ...);
```

- [ ] **Step 2: Run to fail.** `npx vitest run tests/domain/critical-path.test.ts`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to pass.**
- [ ] **Step 5: Commit.** `git commit -m "feat: critical path over incomplete, non-deadlocked tasks"`

---

### Task 6: Orphans, `analyze`, property tests

**Files:**
- Create: `src/domain/graph/orphans.ts`, `src/domain/graph/analyze.ts`
- Test: `tests/domain/orphans.test.ts`, `tests/domain/analyze.test.ts`, `tests/domain/properties.test.ts`

**Interfaces:**
- Produces: `findOrphans(graph: DependencyGraph): TaskId[]`. These are project-origin nodes with empty successors and
  predecessors, sorted.
- Produces (`analyze.ts`):

```ts
type RowStatus = 'complete' | 'ready' | 'blocked' | 'deadlocked';
interface TaskRow {
  id: TaskId; name: string; url?: string; origin: TaskNode['origin']; completed: Completion;
  isMilestone: boolean; dueOn?: string; assignee?: string;
  status: RowStatus; depth: number | null;          // null unless status === 'blocked' (ready → 0)
  blockedBy: TaskId[]; blocks: TaskId[];            // sorted
  criticalPathIndex: number | null;                 // 0-based position on the path
  cycleIds: string[]; isOrphan: boolean;
}
interface ProjectAnalysis {
  tasks: TaskRow[];                                 // project tasks first (input order), then externals by id
  cycles: Cycle[]; criticalPath: CriticalPath; diagnostics: Diagnostic[];
  summary: { taskCount: number; cycleCount: number; activeCycleCount: number; criticalPathLength: number;
             blockedCount: number; deadlockedCount: number; orphanCount: number };  // counts over project-origin rows only
}
function analyze(graph: DependencyGraph): ProjectAnalysis;
```

`ProjectAnalysis` must be JSON-serialisable (no Map or Set). `depth` for `ready` is `0`.

- [ ] **Step 1: Write failing tests:**

```ts
// orphans.test.ts
test('isolated project tasks are orphans', ...);
test('a task linked only to an external node is not an orphan', ...);
test('external nodes are never orphans', ...);

// analyze.test.ts
test('analysis survives a JSON round trip unchanged', () => {
  const a = analyze(g({ A: [], B: ['A'], C: ['C'] }));
  expect(JSON.parse(JSON.stringify(a))).toEqual(a);
});
test('rows carry status, depth, critical-path index and cycle ids', ...);
test('summary counts only project tasks', ...);
test('empty project gives zero counts and no rows', ...);

// properties.test.ts — fast-check, random graphs of 0–8 nodes, edge probability ~0.3, random completion
test('findCycles is empty iff a topological sort of the full graph succeeds', ...);
test('critical path is a valid path in the incomplete subgraph', ...);              // consecutive pairs are edges, all incomplete
test('critical path length equals brute-force longest path when acyclic', ...);    // brute force: DFS over all simple paths
test('blocking depth never exceeds critical path length - 1', ...);
```

- [ ] **Step 2: Run to fail.** `npx vitest run tests/domain`
- [ ] **Step 3: Implement `orphans.ts`, `analyze.ts`, and re-export everything from `index.ts`.**
- [ ] **Step 4: Run to pass.** `npx vitest run tests/domain`, then `npm run lint`.
- [ ] **Step 5: Commit.** `git commit -m "feat: orphans, project analysis and property tests"`

---

### Task 7: Asana client: errors, request, retries, schemas

**Files:**
- Create: `src/lib/asana/errors.ts`, `src/lib/asana/client.ts`, `src/lib/asana/schemas.ts`
- Test: `tests/asana/client.test.ts`, `tests/asana/schemas.test.ts`, `tests/asana/fake-fetch.ts`

**Interfaces:**
- Produces (`errors.ts`): the `AsanaError` union exactly as in the spec. Also
  `mapErrorResponse(status: number, body: unknown, retryAfterHeader: string | null): AsanaError`.
- Produces (`client.ts`):

```ts
interface AsanaClientOptions {
  token: string; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; random?: () => number;
  baseUrl?: string; timeoutMs?: number;
}
interface AsanaClient {
  get<T>(path: string, query: Record<string, string>, schema: z.ZodType<T>): Promise<Result<T, AsanaError>>;
}
function createAsanaClient(options: AsanaClientOptions): AsanaClient;
```

- Produces (`schemas.ts`): `envelope<T>(data: z.ZodType<T>)` → `{ data: T; next_page?: { offset: string } | null }`.
  Also `AsanaProjectSchema` (`gid`, `name`, `permalink_url?`), and `AsanaTaskSchema` (`gid`, `name` (may be `""`),
  `completed`, `dependencies` and `dependents` as `{ gid }[]` defaulting to `[]`, `due_on?`, `start_on?`,
  `resource_subtype?`, `permalink_url?`, `assignee?: { name } | null`), plus their inferred types `AsanaProject` and
  `AsanaTask`.

Mapping rules for `mapErrorResponse`:
- 401 → `unauthorized`, 402 → `payment_required`, 403 → `forbidden`, 404 → `not_found`.
- 429 → `rate_limited` with `retryAfterSeconds` = the parsed header, or 10 if it is missing or unparsable.
- 400 whose first `errors[].message` matches `/truncat/i` → `truncated`. Any other 400 → `upstream` with status 400.
  Pagination (Task 8) inspects the message for `/offset/i`, so put `message` on the upstream variant:
  `{ kind: 'upstream'; status: number; phrase?: string; message?: string }`.
- Other statuses → `upstream` with `phrase` from `errors[0].phrase`.

Retry behaviour lives in `client.get`, using the values from Global Constraints. It retries only GETs, which is all
this client does. A schema mismatch → `invalid_response` with `issues` taken from `z.prettifyError`. A fetch rejection,
including a timeout via `AbortSignal.timeout`, → `network` after retries.

- [ ] **Step 1: Write the fake fetch helper.** `fakeFetch(responses: Array<{ status: number; body?: unknown; headers?:
  Record<string, string> } | Error>)` returns a `typeof fetch` that serves them in order and records each request's URL
  and headers in `.calls`.

- [ ] **Step 2: Write failing tests:**

```ts
test('sends bearer token, query params and no-store', ...);   // calls[0].headers.authorization === 'Bearer tkn'; url has opt_fields
test('401 maps to unauthorized without retry', ...);           // calls.length === 1
test('403, 404, 402 map to their kinds', ...);
test('429 then 200: waits Retry-After seconds and succeeds', async () => {
  const sleeps: number[] = [];
  const client = createAsanaClient({ token: 't', fetch: fakeFetch([{ status: 429, headers: { 'retry-after': '2' } }, { status: 200, body: { data: { gid: '1', name: 'P' } } }]), sleep: async ms => { sleeps.push(ms); } });
  const r = await client.get('/projects/1', {}, envelope(AsanaProjectSchema));
  expect(r.ok).toBe(true);
  expect(sleeps).toEqual([2000]);
});
test('429 without Retry-After waits 10 s', ...);              // Review Focus 4: sleeps [10000]
test('429 beyond the 30 s budget returns rate_limited without waiting past it', ...); // retry-after 45 → no sleep, error { kind:'rate_limited', retryAfterSeconds: 45 }
test('429 four times returns rate_limited after 3 retries', ...);
test('500 then 200 retries with backoff', ...);
test('network error twice then success', ...);
test('400 truncation message maps to truncated', ...);
test('schema mismatch maps to invalid_response', ...);

// schemas.test.ts
test('task with empty name parses', ...);                     // Review Focus 1
test('missing dependencies default to []', ...);
```

- [ ] **Step 3: Run to fail.** `npx vitest run tests/asana`
- [ ] **Step 4: Implement `errors.ts`, `schemas.ts`, `client.ts`.**
- [ ] **Step 5: Run to pass.** Then run `npm run lint` and expect no boundary errors.
- [ ] **Step 6: Commit.** `git commit -m "feat: Asana client with error mapping and rate-limit aware retries"`

---

### Task 8: Pagination and endpoints

**Files:**
- Create: `src/lib/asana/paginate.ts`, `src/lib/asana/projects.ts`, `src/lib/asana/tasks.ts`,
  `tests/fixtures/asana/tasks-page-1.json`, `tests/fixtures/asana/tasks-page-2.json`, `tests/fixtures/asana/task-external.json`
- Test: `tests/asana/paginate.test.ts`, `tests/asana/endpoints.test.ts`

**Interfaces:**
- Consumes: `AsanaClient`, `envelope`, schemas.
- Produces: `paginate<T>(client: AsanaClient, path: string, query: Record<string, string>, item: z.ZodType<T>):
  Promise<Result<T[], AsanaError>>`. It always sends `limit=100` and follows `next_page.offset`. On an `upstream` 400
  whose `message` matches `/offset/i` it restarts from the first page **once**; a second time returns the error.
- Produces: `getProject(client, gid: string): Promise<Result<AsanaProject, AsanaError>>`, with
  `opt_fields=name,permalink_url`.
- Produces: `PROJECT_TASK_FIELDS = 'name,completed,dependencies,dependents,due_on,start_on,resource_subtype,permalink_url,assignee.name'`.
- Produces: `getProjectTasks(client, projectGid: string): Promise<Result<AsanaTask[], AsanaError>>`.
- Produces: `type ExternalLookup = { gid: string; status: 'resolved'; task: AsanaTask } | { gid: string; status:
  'inaccessible' | 'not_fetched' }`.
- Produces: `getTasksByGid(client, gids: readonly string[], opts?: { concurrency?: number; max?: number }):
  Promise<Result<ExternalLookup[], AsanaError>>`. It uses `GET /tasks/{gid}` with
  `opt_fields=name,completed,permalink_url,due_on`. 403/404 → `inaccessible`. Gids beyond `max` (default 200) →
  `not_fetched`. Any other error fails the whole call. Defaults: concurrency 5. Output is in input order.

The fixture JSON is shaped like real Asana responses, with made-up gids and names.

- [ ] **Step 1: Write failing tests:**

```ts
test('follows next_page.offset across two pages and concatenates', ...);   // calls[1].url contains offset=...; result length = sum
test('sends limit=100 and the task opt_fields', ...);
test('restarts once on an expired offset, then succeeds', ...);
test('second expired offset returns the error', ...);
test('error on page 2 propagates', ...);
test('getTasksByGid: 404 and 403 become inaccessible, order preserved', ...);
test('getTasksByGid: never more than 5 requests in flight', ...);          // fake fetch with deferred promises tracks max concurrency
test('getTasksByGid: beyond max become not_fetched without requests', ...); // max: 2 with 3 gids → 2 calls
test('getTasksByGid: 401 fails the whole lookup', ...);
```

- [ ] **Step 2: Run to fail.** `npx vitest run tests/asana`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to pass.**
- [ ] **Step 5: Commit.** `git commit -m "feat: paginated project tasks and bounded external lookups"`

---

### Task 9: Adapter, config, project-ref parsing, `loadProject`

**Files:**
- Create: `src/adapters/asana-to-domain.ts`, `src/server/config.ts`, `src/server/parse-project-ref.ts`,
  `src/server/load-error.ts`, `src/server/load-project.ts`
- Test: `tests/server/adapter.test.ts`, `tests/server/config.test.ts`, `tests/server/parse-project-ref.test.ts`,
  `tests/server/load-project.test.ts`

**Interfaces:**
- Produces: `toTaskInput(task: AsanaTask): TaskInput`. It maps `resource_subtype === 'milestone'` → `isMilestone`,
  `assignee?.name` → `assignee`, and `due_on`/`start_on`/`permalink_url`. `dependencies` → `dependsOn` and `dependents`
  → `dependedOnBy` (gids).
- Produces: `toExternalInput(lookup: ExternalLookup): ExternalTaskInput`.
- Produces: `type LoadError = AsanaError | { kind: 'missing_token' } | { kind: 'project_not_allowed' } | { kind:
  'invalid_project_ref' }` (in `load-error.ts`).
- Produces: `interface Config { token: string | null; allowlist: ReadonlySet<string> | null; isProduction: boolean }`.
  Also `readConfig(env: Record<string, string | undefined>): Config` and `isProjectAllowed(config: Config, gid:
  string): boolean`.
- Produces: `parseProjectRef(input: string): string | null`.
- Produces: `interface LoadedProject { project: { gid: string; name: string; url?: string }; analysis: ProjectAnalysis }`.
- Produces: `loadProject(gid: string, deps: { config: Config; client: AsanaClient | null }): Promise<Result<LoadedProject,
  LoadError>>`. `client` is null when the token is missing.
- Produces: `loadProjectFromEnv(gid: string): Promise<Result<LoadedProject, LoadError>>`. This is the production wiring:
  `readConfig(process.env)` and `createAsanaClient`.

`loadProject` order: check that `gid` matches `/^\d+$/`, else `invalid_project_ref`. Then: token missing →
`missing_token`. Not allowed → `project_not_allowed`. Then `getProject`, then `getProjectTasks`. Collect the referenced
gids that are not in the task set (from both `dependencies` and `dependents`) and run `getTasksByGid` on them. Then
adapt, `buildGraph`, `analyze`.

- [ ] **Step 1: Write failing tests:**

```ts
// config.test.ts
test('token is trimmed; whitespace-only is null', ...);            // Review Focus 3: ' abc\n' → 'abc'; ' \n' → null
test('allowlist parses comma list, trims, drops empties', ...);
test('production without allowlist refuses every project', ...);
test('development without allowlist allows any project', ...);
test('VERCEL_ENV=production counts as production', ...);

// parse-project-ref.test.ts
test.each([
  ['1204567890123456', '1204567890123456'],
  ['  1204567890123456 ', '1204567890123456'],
  ['https://app.asana.com/0/1204567890123456/list', '1204567890123456'],
  ['https://app.asana.com/0/1204567890123456/1209999999999999', '1204567890123456'],
  ['https://app.asana.com/1/1100000000000000/project/1204567890123456/list', '1204567890123456'],
  ['https://app.asana.com/1/1100000000000000/project/1204567890123456/list?foo=bar#x', '1204567890123456'],
  ['https://example.com/0/123/list', null],
  ['not a project', null],
  ['', null],
])('parseProjectRef(%j) → %j', (input, expected) => expect(parseProjectRef(input)).toBe(expected));

// adapter.test.ts
test('milestone subtype, assignee name and edges map correctly', ...);

// load-project.test.ts (fake client built on fakeFetch + recorded fixtures)
test('happy path returns project name and analysis with external nodes', ...);
test('missing token short-circuits before any request', ...);
test('disallowed project short-circuits before any request', ...);
test('non-numeric gid is invalid_project_ref', ...);
test('project 404 returns not_found and never fetches tasks', ...);
test('empty project returns an analysis with zero tasks', ...);
test('rate limit during tasks propagates as rate_limited', ...);
```

- [ ] **Step 2: Run to fail.** `npx vitest run tests/server`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to pass.** Then run the full suite: `npm test`.
- [ ] **Step 5: Commit.** `git commit -m "feat: load project pipeline with config, allowlist and adapters"`

---

### Task 10: Demo fixture project

**Files:**
- Create: `src/demo/demo-project.ts`
- Test: `tests/demo/demo-project.test.ts`

**Interfaces:**
- Produces: `demoProject: { name: string; tasks: TaskInput[]; externals: ExternalTaskInput[] }`.
- Produces: `loadDemo(): LoadedProject`, which builds and analyses the demo with gid `'demo'`.

Content: about 20 tasks themed as a small product launch, containing at least:
- an active 3-task cycle
- a 3-task cycle broken by one completed task
- a diamond
- a chain of at least 6 that is the critical path
- 2 completed tasks upstream of incomplete ones
- 1 resolved external blocker (incomplete) and 1 inaccessible one
- 2 orphans (one completed)
- a milestone
- one task with an empty name
- due dates on about half the tasks

There is no self-reference and no 2-cycle, because Asana refuses those. Gids are 16-digit strings starting `1999`.

- [ ] **Step 1: Write failing tests:** these assert the properties above through `analyze`, e.g.
  `summary.activeCycleCount === 1`, `cycles.length === 2`, `criticalPath.path.length >= 6`, `summary.orphanCount ===
  2`, and that some row has `origin === 'inaccessible'`. The test documents the demo, so a future edit to the fixture
  can't silently drop a case.
- [ ] **Step 2: Run to fail.** `npx vitest run tests/demo`
- [ ] **Step 3: Write the fixture.**
- [ ] **Step 4: Run to pass.**
- [ ] **Step 5: Commit.** `git commit -m "feat: demo project fixture covering every edge case"`

---

### Task 11: Pages, summary, error states, task table

**Files:**
- Create: `src/app/page.tsx` (replace starter), `src/app/open/route.ts`, `src/app/p/[gid]/page.tsx`,
  `src/app/demo/page.tsx`, `src/components/analysis-view.tsx`, `src/components/load-error-view.tsx`,
  `src/components/status-label.tsx`, `src/components/summary/*.tsx`, `src/components/task-table/task-table.tsx`,
  `src/components/task-table/sort-filter.ts`
- Modify: `src/app/layout.tsx` (title "Critical Path", `lang="en"`, skip link to `#main`), `src/app/globals.css`
- Test: `tests/components/sort-filter.test.ts`, `tests/components/task-table.test.tsx`,
  `tests/components/analysis-view.test.tsx`, `tests/components/load-error-view.test.tsx`, `tests/server/open-route.test.ts`

**Interfaces:**
- Consumes: `ProjectAnalysis`, `TaskRow`, `LoadedProject`, `LoadError`, `loadProjectFromEnv`, `loadDemo`,
  `parseProjectRef`, `readConfig`.
- Produces: `type SortKey = 'name' | 'status' | 'depth' | 'blockedBy' | 'blocks' | 'dueOn'`.
- Produces: `type Filter = 'all' | 'blocked' | 'critical' | 'cycle' | 'orphan'`.
- Produces (`sort-filter.ts`):
  - `sortRows(rows: TaskRow[], key: SortKey, dir: 'asc' | 'desc'): TaskRow[]` (stable, with null and undefined last in
    both directions).
  - `filterRows(rows: TaskRow[], filter: Filter): TaskRow[]` (`blocked` = blocked or deadlocked).
  - `displayName(row: TaskRow): string` (`"(untitled task)"` for an empty name).
- Produces: `<AnalysisView project={LoadedProject['project']} analysis={ProjectAnalysis} />` (client component). It
  owns `selectedId: TaskId | null`, `tab: 'list' | 'graph'`, `filter`, `sort`, and passes `selectedId` and `onSelect` to
  the table and the graph.
- Produces: `<TaskTable rows selectedId onSelect />`.
- Produces: `<LoadErrorView error={LoadError} />`.

Behaviour:
- `/open` route (GET `?project=`): `parseProjectRef` → 307 to `/p/{gid}`, or to `/?error=invalid` when it fails. This
  works without JavaScript.
- `/`: a `<form action="/open">` with a labelled input. It shows an error message when `?error=invalid` is present.
  It lists the allowlisted projects as links (gids only, no extra API calls; this is the builder's call) and links to
  `/demo`.
- `/p/[gid]`: `export const dynamic = 'force-dynamic'`. It awaits `params`, calls `loadProjectFromEnv`, and renders
  `AnalysisView` or `LoadErrorView`.
- `/demo`: renders `AnalysisView` with `loadDemo()`, plus a banner saying it is example data.
- Tabs follow the WAI-ARIA tabs pattern: `role="tablist"`, arrow keys move between tabs, and the tabpanels are labelled.
  List is the default tab.
- Table: a `<caption>`. Each sortable `<th>` contains a `<button>`, and the `<th>` has `aria-sort`. Each row has
  `id="task-{id}"`. "Blocked by" and "Blocks" cells are lists of `<a href="#task-{id}">` that also call `onSelect`. The
  selected row has `aria-selected` and a visible highlight. The filter is a group of toggle buttons with `aria-pressed`.
- `StatusLabel` renders an icon plus text: "Done", "Ready", "Blocked (depth n)", "Deadlocked", plus "status unknown" when
  `completed === 'unknown'`.
- Summary: counts, cycles list (`witness` rendered as `A → B → C → A` with links, plus an "active" or "inactive" tag),
  critical path as an `<ol>` of links, `excludedCount` note when > 0, and diagnostics grouped by kind with counts.
- Empty project: an empty state that says the project has no tasks. Don't render the table or graph.
- `LoadErrorView` copy (headline / next step):

| kind | Headline | Next step |
|---|---|---|
| missing_token | No Asana token configured | Set ASANA_PAT in .env.local (see .env.example). |
| unauthorized | Asana rejected the token | Check ASANA_PAT is current and not revoked. |
| not_found, forbidden | Project not found | Check the project ID, and that this token's user can see it. |
| project_not_allowed | This project isn't enabled here | Add its ID to ALLOWED_PROJECT_GIDS. |
| invalid_project_ref | That doesn't look like an Asana project | Paste a project URL or its numeric ID. |
| payment_required | Dependencies need a paid Asana plan | Use a workspace on a paid plan or trial. |
| rate_limited | Asana is rate limiting requests | Try again in {retryAfterSeconds} seconds. |
| truncated | This project is too large for one request | Split it into smaller projects. |
| upstream, network, invalid_response | Couldn't load from Asana | Try again. Details: {status/phrase/cause/issues}. |

- [ ] **Step 1: Write failing tests:**

```ts
// sort-filter.test.ts
test('sort by depth desc puts null last', ...);
test('sort is stable for equal keys', ...);
test('filter blocked includes deadlocked', ...);
test('displayName of empty name is "(untitled task)"', ...);        // Review Focus 1

// task-table.test.tsx  (// @vitest-environment jsdom)
test('clicking a column header sorts and updates aria-sort', ...);
test('blocker link selects that task', ...);
test('keyboard: Tab reaches header buttons and links in order', ...);

// analysis-view.test.tsx
test('demo analysis renders with no axe violations', async () => {
  const { container } = render(<AnalysisView {...loadDemo()} />);
  const results = await axe.run(container);
  expect(results.violations).toEqual([]);
});
test('arrow keys move between tabs', ...);
test('empty project shows the empty state and no table', ...);

// load-error-view.test.tsx
test.each(allErrorKinds)('%s renders its headline', ...);

// open-route.test.ts
test('valid URL redirects to /p/{gid}', ...);
test('invalid input redirects to /?error=invalid', ...);
```

The graph tab panel is stubbed in these tests (`vi.mock('@/components/graph/dependency-graph')`), because React Flow
needs layout APIs that jsdom lacks.

- [ ] **Step 2: Run to fail.** `npx vitest run tests/components tests/server/open-route.test.ts`
- [ ] **Step 3: Implement** the pages and components. The graph tab renders a placeholder until Task 12.
- [ ] **Step 4: Run to pass.** Then run `npm run typecheck; npm run lint; npm run build`.
- [ ] **Step 5: Manual check.** Run `npm run dev`, open `/demo`. Using only the keyboard: tab to the table, sort by
  depth, and follow a blocker link. Take a screenshot.
- [ ] **Step 6: Commit.** `git commit -m "feat: analysis page with summary, accessible task table and error states"`

---

### Task 12: Dependency graph view

**Files:**
- Create: `src/components/graph/layout.ts`, `src/components/graph/task-node.tsx`,
  `src/components/graph/dependency-graph.tsx`
- Modify: `src/components/analysis-view.tsx` (render the graph in the Graph tab via `next/dynamic` with `ssr: false`)
- Test: `tests/components/graph-layout.test.ts`

**Interfaces:**
- Consumes: `ProjectAnalysis`, `TaskRow`, `selectedId`, `onSelect`.
- Produces: `layoutGraph(analysis: ProjectAnalysis): { nodes: LayoutNode[]; edges: LayoutEdge[] }`, where
  `LayoutNode = { id: TaskId; x: number; y: number; row: TaskRow }` and `LayoutEdge = { id: string; source: TaskId;
  target: TaskId; onCriticalPath: boolean; inCycle: boolean }`. It is pure: dagre with `rankdir: 'LR'`, a fixed node size
  of 220 × 64, and positions as top-left corners.
- Produces: `<DependencyGraph analysis selectedId onSelect />`.

Before writing this task, read the current `@xyflow/react` v13 docs for custom nodes, `nodesFocusable`,
`onlyRenderVisibleElements` and `fitView`. Don't rely on memory of older versions.

Behaviour:
- `nodesFocusable={false}` and `edgesFocusable={false}`. Each custom node renders one native `<button>` whose accessible
  name is `"{name}, {status text}, blocked by {n}, blocks {m}"`, with `aria-pressed` set to selected. Native buttons give
  tab order and Enter/Space for free, without nested interactive roles.
- `onlyRenderVisibleElements`, `fitView`, and the built-in `<Controls>` (keyboard-operable) and `<MiniMap>`
  (`aria-hidden`).
- Critical-path edges are thicker and marked "critical" in the edge label. Cycle edges are dashed with a "cycle" label.
  Node status shows icon + text (reuse `StatusLabel`).
- When `selectedId` changes from the table, centre the viewport on that node.
- The graph region has `aria-label="Dependency graph"`, plus a visible note and link: "The task list shows the same
  dependencies as text." It links to the List tab.

- [ ] **Step 1: Write failing tests:**

```ts
test('every row becomes a node and every blocker relation an edge', ...);
test('blocker is left of blocked (rankdir LR)', ...);              // x(source) < x(target) for a DAG
test('critical-path edges are flagged', ...);
test('cycle edges are flagged and layout does not throw on cycles', ...);
test('1,000-node layout completes in under 2 s', ...);             // Review Focus 5: random DAG, performance.now()
```

- [ ] **Step 2: Run to fail.** `npx vitest run tests/components/graph-layout.test.ts`
- [ ] **Step 3: Implement `layout.ts`, `task-node.tsx`, `dependency-graph.tsx`, and wire it into `AnalysisView`.**
- [ ] **Step 4: Run to pass.** Then `npm test; npm run typecheck; npm run lint; npm run build`.
- [ ] **Step 5: Manual check** in `npm run dev` on `/demo`. Switch to the Graph tab with arrow keys, tab through the
  nodes, press Enter on one, and switch back to List to confirm the same task is selected. Check that the cycle and the
  critical path are distinguishable in grayscale. Take a screenshot (it is reused in the README).
- [ ] **Step 6: Commit.** `git commit -m "feat: interactive dependency graph with keyboard-operable nodes"`

---

### Task 13: README, live check, deploy notes

**Files:**
- Create: `README.md` (replace starter), `docs/screenshot.png`
- Modify: none

**Interfaces:**
- Consumes: everything above. Also the owner's cycle verification result (2-task and 3-task loops) and the plan-tier
  result.

- [ ] **Step 1: Live check against a real project.** Ask the user to put a PAT in `.env.local` and name a scratch project.
  Run `npm run dev` and open `/p/{gid}`. Confirm that the tasks, dependencies and externals match what Asana shows.
  Record any surprises in the README "Known limits". Do not write to Asana.
- [ ] **Step 2: Write the README** following the spec's README outline. Include:
  - the CI badge `![CI](https://github.com/<owner>/critical-path/actions/workflows/ci.yml/badge.svg)`, with the owner
    confirmed with the user
  - the verified Asana cycle behaviour with its date
  - a complexity table: build O(V+E), SCC O(V+E), cycles O(V+E) plus a BFS per component, blocking O(V+E), critical path
    O(V+E), orphans O(V)
  - the trade-offs and known limits from the spec
  - the import-boundary rule
  - quick start using `.env.example`
  - deployment: Vercel env vars, the allowlist, and fail-closed behaviour
- [ ] **Step 3: Full verification.** Run `npm ci; npm run typecheck; npm run lint; npm test; npm run build`. Expected: all
  pass. Confirm `git ls-files | Select-String '\.env'` lists only `.env.example`.
- [ ] **Step 4: Commit.** `git commit -m "docs: README with model, algorithms, complexity and trade-offs"`
- [ ] **Step 5: Publishing is the user's call.** Creating the GitHub repo, pushing, and the Vercel project and env vars
  each need the user's explicit go-ahead. Offer them; don't do them unasked.
