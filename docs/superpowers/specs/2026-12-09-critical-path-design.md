# Critical Path — design

Date: 2026-12-09
Status: draft, awaiting approval

## Intent

A portfolio project supporting an application for Software Engineer, Product at Asana. It must read as
production engineering by someone who knows the domain, not a weekend toy. The reviewer is an Asana engineer:
they will know the API, so every claim about Asana's behaviour must be accurate.

The tool reads one Asana project's tasks, builds the dependency graph, and surfaces what Asana's UI doesn't make
obvious: circular dependencies, the critical path, blocked work with blocking depth, and orphaned tasks. It renders
an interactive graph plus a sortable list.

## Goals

- Correct results on the hard cases: cycles of length 1, 2 and n, disconnected subgraphs, diamonds, tasks
  referencing dependencies outside the fetched set, self-references, empty projects.
- Clear separation: API client / pure domain logic / UI. The domain module has no network or React imports.
- Real failure handling: invalid token, project not found, rate limited, truncated results, malformed responses.
- Accessible: keyboard navigable, semantic HTML, a non-visual equivalent of the graph.
- CI (typecheck, lint, test, build) on every push, badge in README.
- A README written for an engineer evaluating the work.

## Non-goals

- Accounts, auth, database, multi-user. Token in env, graph out.
- Writing to Asana (no editing dependencies from the tool).
- Portfolio / multi-project analysis.
- Following external tasks' own dependencies beyond one hop.
- Date- or estimate-weighted scheduling (the algorithm accepts a weight function so it can be added later; not
  shipped).
- Webhooks / live updates.

## Anti-goals (would be a failure even if it works)

- A false claim about Asana's behaviour in the UI or README (see "Asana's own cycle prevention").
- A deployed instance that lets anyone with the URL read arbitrary projects visible to the owner's token.
- Graph algorithms that are only tested through the UI or against a live API.
- A graph that is only usable with a mouse and eyes.

## Constraints

- Next.js (App Router) + TypeScript (strict), deployed to Vercel.
- Asana Personal Access Token from env (`ASANA_PAT`), never committed. `.env.example` provided.
- Tests use fixtures, never live API calls.

## Findings from the Asana API docs (read 2026-12-09)

- `GET /projects/{project_gid}/tasks` accepts `opt_fields` including `dependencies` and `dependents` (verified in
  the operation's enum in Asana's OpenAPI spec, `defs/asana_oas.yaml`). One paginated call yields the whole graph:
  no per-task requests.
- Inline `dependencies` / `dependents` entries are `{ gid, resource_type }` only, with no name or completion.
- Pagination: `limit` 1–100, follow `next_page.offset` until `next_page` is null. Offsets are opaque and expire.
  Very large result sets are truncated, and the last page answers **400** with a truncation message.
- Rate limits are per token: 150 req/min (free) or 1,500 (paid), plus a cost-based quota and 50 concurrent GETs. A 429
  carries `Retry-After` in **seconds**, and rejected requests still count.
- Error body: `{ errors: [{ message, help?, phrase? }] }`. Relevant statuses: 400, 401, 402, 403, 404, 429, 500.
- A task can have at most **30 dependencies + dependents combined**.
- Tasks have no duration/estimate field (only optional custom fields).
- `GET /projects/{gid}/tasks` returns top-level tasks in the project; subtasks appear only if themselves added to
  the project. Dependencies may point at subtasks or tasks in other projects.

### Asana's own cycle prevention

Asana refuses a direct two-task loop (A ⇄ B) but, per an Asana community thread (Feb 2020, answered by Asana as "a
product limitation"), allows longer loops such as A → B → C → A. The tool's value is therefore detecting **cycles of
length ≥ 3**, which Asana lets you create silently. The domain module still handles length 1 and 2 because it must not
assume upstream guarantees (data can come from imports, templates, other API clients, or future behaviour changes).

**To verify before the README is written:** the owner creates a 2-task loop and a 3-task loop in a scratch project
and records what happens today. The README states the verified behaviour and the date.

### Plan tier

The dependency endpoints document **402 Payment Required** ("above your current premium level"), and dependencies are
a paid-plan feature in Asana. The demo workspace therefore needs a paid or trial plan. The client maps 402 to its own
UI state ("this workspace's plan doesn't include dependencies"). What `opt_fields=dependencies` returns on a free
workspace (a 402 or empty arrays) is unverified. If it is empty arrays, the tool can't tell "no dependencies" from "not
available". In that case the home page notes the requirement.

## Approaches considered

**Where the work runs**

1. **Server-rendered analysis (chosen).** A server component fetches from Asana, runs the pure analysis, and passes a
   serialisable `ProjectAnalysis` to client components. The token never reaches the browser, there is one round trip,
   and the domain module is exercised identically in tests and production.
2. Client-side analysis behind an API route that proxies Asana. Equivalent security, but it adds a route, a loading
   waterfall and a larger client bundle for no benefit.
3. Static export from fixtures. No live data, which defeats the point.

**Graph rendering**

1. **React Flow (`@xyflow/react`) + `@dagrejs/dagre` layout (chosen).** Nodes are real DOM/React elements, so they can
   be focused, labelled with ARIA and given custom content. Dagre gives a layered left-to-right layout that suits
   dependency chains, and it is small and synchronous.
2. Cytoscape.js. It is strong for graph analysis but renders to canvas, which makes accessibility much harder, and it
   duplicates algorithms we write ourselves.
3. D3 from scratch. Zoom, pan, focus and selection would all be rebuilt by hand, which is scope with no product value.
4. ELK (`elkjs`) instead of dagre gives better edge routing, but it is heavier and async. It's not needed at Asana-project scale.

**Critical-path weighting**

1. **Unit weight per incomplete task (chosen).** "The longest chain of remaining work." It works on every project.
2. Calendar duration from `start_on`/`due_on`. It is more faithful to delivery dates, but dates are often missing, and
   mixing dated and undated tasks produces misleading answers. The algorithm takes a `weight(task)` function so this can
   be added later.

## Architecture

```
src/
  lib/asana/            HTTP only. Knows Asana; knows nothing about graphs.
    client.ts           fetch wrapper: base URL, Bearer auth, timeout, retry policy, error mapping
    paginate.ts         async generator over next_page.offset
    errors.ts           AsanaError discriminated union
    schemas.ts          zod schemas for the response shapes we read
    projects.ts         getProject(gid)
    tasks.ts            getProjectTasks(gid), getTasksByGid(gids)
  domain/graph/         Pure. No imports from lib/, react, next.
    types.ts
    build.ts            buildGraph(inputs) -> DependencyGraph (+ diagnostics)
    scc.ts              iterative Tarjan
    cycles.ts           findCycles(graph)
    critical-path.ts    criticalPath(graph, weight?)
    blocking.ts         blockingDepths(graph)
    orphans.ts          findOrphans(graph)
    analyze.ts          analyze(graph) -> ProjectAnalysis
  adapters/
    asana-to-domain.ts  the only file that knows both Asana DTOs and domain types
  server/
    load-project.ts     orchestration: allowlist check, fetch, adapt, build, analyze -> Result
    config.ts           env parsing (ASANA_PAT, ALLOWED_PROJECT_GIDS), fail-closed rules
  app/
    page.tsx            project picker
    p/[gid]/page.tsx    analysis page (server component)
    demo/page.tsx       same UI over a committed fixture project
  components/
    summary/            counts, cycles list, critical-path list, diagnostics
    task-table/         sortable, filterable table
    graph/              React Flow canvas, custom node, legend
tests/
  fixtures/             graph builders + sanitised Asana JSON responses
```

Dependency rule: `domain` imports nothing from the project; `lib/asana` imports nothing from `domain`; only
`adapters` and `server` see both. Enforced with an ESLint `no-restricted-imports` rule so it is not just a convention.

## Data model

```ts
type TaskId = string; // Asana gid

interface TaskInput {               // what the adapter produces
  id: TaskId;
  name: string;
  completed: boolean;
  dependsOn: TaskId[];              // from task.dependencies
  dependedOnBy: TaskId[];           // from task.dependents
  dueOn?: string; startOn?: string;
  isMilestone: boolean;
  url?: string;
  assignee?: string;
}

interface ExternalTaskInput {       // a referenced task outside the project, looked up once
  id: TaskId;
  status: 'resolved' | 'inaccessible';   // inaccessible = 403/404 on lookup
  name?: string; completed?: boolean; url?: string;
}

type Completion = boolean | 'unknown';

interface TaskNode {
  id: TaskId; name: string; completed: Completion;
  origin: 'project' | 'external' | 'inaccessible';
  isMilestone: boolean; dueOn?: string; url?: string; assignee?: string;
}

interface DependencyGraph {
  nodes: ReadonlyMap<TaskId, TaskNode>;
  successors: ReadonlyMap<TaskId, ReadonlySet<TaskId>>;    // blocker -> blocked
  predecessors: ReadonlyMap<TaskId, ReadonlySet<TaskId>>;  // blocked -> blocker
  diagnostics: Diagnostic[];
}

type Diagnostic =
  | { kind: 'self_reference'; task: TaskId }
  | { kind: 'external_reference'; from: TaskId; to: TaskId }
  | { kind: 'inaccessible_reference'; from: TaskId; to: TaskId }
  | { kind: 'asymmetric_edge'; blocker: TaskId; blocked: TaskId }; // seen from one side only
```

**Edge direction is blocker → blocked** (the direction work flows), so the critical path and blocking depth are each a
single pass in topological order.

**Edges are the union of both sides.** Each task's `dependencies` and `dependents` are both read and deduplicated. A
link visible from only one side is still an edge. When both ends are project tasks, it is also noted as an
`asymmetric_edge` diagnostic (for external ends we never see the other side, so no diagnostic). Reading `dependents`
is how links from tasks outside the project into it are discovered.

**External references:** any referenced gid not in the fetched set becomes a node, looked up once with
`GET /tasks/{gid}?opt_fields=name,completed,permalink_url` (5 at a time, at most 200 lookups). A 403/404 lookup
makes it `inaccessible` with `completed: 'unknown'`. External nodes' own dependencies are **not** followed, so
cycles that leave the project and come back cannot be detected. This is documented as a known limit.

**Unknown completion is treated as incomplete** (conservative: it is shown as blocking, labelled "status unknown").

## Algorithms

All are O(V + E). V ≤ project tasks + external refs, and E ≤ 30·V by Asana's per-task limit.

### Strongly connected components: iterative Tarjan

The base for cycle detection. It is iterative (explicit stack) so a 10,000-task chain cannot overflow the call stack.
Output order is deterministic: nodes are visited in sorted-id order.

### Cycles: `findCycles(graph)`

- Run SCC on the **full** graph. A component is a cycle if it has ≥ 2 nodes, or 1 node with a self-edge.
- For each, extract one concrete witness loop for display (BFS inside the component from its smallest id back to
  itself), e.g. `A → B → C → A`.
- Each cycle is flagged `active` if it still exists among incomplete tasks (SCC re-run on the incomplete subgraph). A
  cycle that someone worked around by completing a task is still reported, as a modelling error, but isn't a deadlock.

### Blocking depth: `blockingDepths(graph)`

For each incomplete node, its blockers are its incomplete predecessors (including external/unknown ones).

- `deadlocked` if the node is in an active cycle or is reachable from one through incomplete edges.
- else `depth = 0` if it has no blockers (ready to start), otherwise `1 + max(depth(blocker))`.
- Computed by DP in topological order over the incomplete, non-deadlocked subgraph. Completed nodes have no depth.

"Blocked" in the UI means `depth ≥ 1` or `deadlocked`. Depth is "how many layers of unfinished work stand in front
of this".

### Critical path: `criticalPath(graph, weight = () => 1)`

- Operates on incomplete, non-deadlocked nodes. Completed nodes and their edges are dropped (a task waiting on a done
  task isn't waiting).
- Kahn topological sort, then DP: `dist(v) = weight(v) + max(dist(u) for blockers u)`, keeping a predecessor pointer.
- Returns the path ending at the max `dist`, plus `excludedCount` (deadlocked nodes) so the UI can say "N tasks can't
  be scheduled until the cycle is broken".
- Ties break deterministically: earlier `dueOn` first, then the smaller gid. The same input always gives the same path.
- If there are several longest paths, one is returned. This is documented rather than enumerating all (which can be
  exponential).

### Orphans: `findOrphans(graph)`

Project tasks with no edges in either direction, counting edges to external nodes. Completed orphans are included but
filterable.

### `analyze(graph) -> ProjectAnalysis`

Composes the above into one serialisable object: per-task row data (status, depth, onCriticalPath, inCycleIds,
isOrphan, blocker and blocked lists), the cycles list, the critical path, diagnostics and summary counts.

## API client

- Base `https://app.asana.com/api/1.0`, `Authorization: Bearer ${ASANA_PAT}`, `cache: 'no-store'`, 15 s timeout per
  request.
- `getProject(gid)` (`opt_fields=name,permalink_url`) is called first. It gives a clean "not found" before paginating
  tasks, plus the project name.
- `getProjectTasks(gid)`: `limit=100`, `opt_fields=name,completed,dependencies,dependents,due_on,start_on,
  resource_subtype,permalink_url,assignee.name`.
- Every response is validated with zod. On a mismatch, the result is `invalid_response`, never a crash deep in the UI.
- **Retry policy (GETs only, all idempotent):**
  - 429: wait `Retry-After` seconds and retry, up to 3 times, but only while the total wait stays under 30 s. After that,
    return `rate_limited` with `retryAfterSeconds`.
  - 500/503 and network errors: up to 2 retries with exponential backoff and jitter.
  - 400 mid-pagination whose message indicates an expired offset: restart pagination once.
  - 400 with a truncation message: `truncated`.
- Error mapping:

```ts
type AsanaError =
  | { kind: 'unauthorized' }                        // 401
  | { kind: 'payment_required' }                    // 402
  | { kind: 'forbidden' }                           // 403
  | { kind: 'not_found' }                           // 404
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'truncated' }
  | { kind: 'upstream'; status: number; phrase?: string }
  | { kind: 'network'; cause: string }
  | { kind: 'invalid_response'; issues: string };
```

The server returns `Result<ProjectAnalysis, LoadError>`, where `LoadError` is `AsanaError` plus `missing_token` and
`project_not_allowed`. Each variant has a specific UI state with a next step. For example, 401 shows "Token rejected:
check ASANA_PAT", and 403/404 on a project shows "Project not found, or this token can't see it". 403 and 404 are
merged for projects because Asana doesn't let us tell them apart reliably.

## Deployment safety

- `ALLOWED_PROJECT_GIDS` (comma-separated). If set, only those projects load, and the home page lists them by name.
- **Fail closed:** in production (`VERCEL_ENV=production` or `NODE_ENV=production`), an unset allowlist refuses every
  project. Local dev allows any gid.
- The deployed token belongs to a separate demo workspace containing purpose-built example projects. The owner sets this
  up.
- `/demo` renders a committed fixture project that covers every edge case, so a reviewer sees the tool working even
  without Asana access or during rate limiting. The same fixture drives the UI tests and the README screenshot.

## UI

**Home (`/`):** paste an Asana project URL or gid → `/p/{gid}`. The URL parser accepts a raw gid and both Asana URL shapes
(`/0/{projectGid}/…` and `/…/project/{projectGid}/…`) and is unit-tested. The allowlisted projects and the demo link are
listed.

**Analysis (`/p/[gid]`):**

```
┌ Project name ─────────────────────────────── [Open in Asana] ┐
│ 2 cycles · critical path 7 tasks · 12 blocked · 3 orphaned    │
├───────────────────────────────────────────────────────────────┤
│ Cycles:         A → B → C → A   [active]                      │
│ Critical path:  1. Spec → 2. API → 3. UI → …                  │
│ Diagnostics:    4 refs outside project, 1 inaccessible        │
├ [ List ] [ Graph ]  (tablist) ────────────────────────────────┤
│ Filter: All | Blocked | Critical path | In cycle | Orphans    │
│ Task ▲ | Status | Depth | Blocked by | Blocks | Due           │
└───────────────────────────────────────────────────────────────┘
```

- **List (default tab):** a `<table>` with sortable column headers (buttons inside `<th>` with `aria-sort`). Status is
  text plus an icon, never colour alone. "Blocked by" and "Blocks" are lists of in-page links to those tasks' rows. This
  is the non-visual equivalent of the graph: every edge is navigable.
- **Graph tab:** React Flow with dagre layout. Critical-path edges are thick, cycle edges are dashed, and node status uses
  text, icon and colour. Nodes are focusable in DOM order. Enter or click selects a node and opens a details panel with
  the same blocker and blocked links. A "Show in list" action and a skip link jump to the table. The canvas has a label
  pointing to the list as the equivalent view.
- Selection is shared between tabs: selecting in one highlights and scrolls to the task in the other.
- Empty project: an explanatory empty state, not an empty canvas.
- Each `LoadError` has its own message and next step.

## Testing

- **Domain (Vitest, fixtures built in code):**
  - Cycles: length 1 (self-reference), 2, n. Two disjoint cycles. A cycle with a tail. Two cycles sharing a node
    (figure-8, one component). A cycle broken by a completed task (inactive).
  - Critical path: linear chain, diamond (A→B, A→C, B→D, C→D), disconnected subgraphs (the longest component wins),
    ties (deterministic), completed tasks dropped, deadlocked tasks excluded with the count reported, a custom weight
    function, empty graph, single node.
  - Blocking: diamond depth, external incomplete blocker, unknown-status blocker, downstream of a cycle → deadlocked.
  - Orphans: isolated tasks, a task linked only to an external node (not an orphan).
  - Build: duplicate edges, asymmetric edges, self-reference, dangling references.
  - Scale: a 10,000-node chain (no stack overflow, under 1 s).
  - Property tests (`fast-check`) on random small graphs: no cycles found ⇔ a topological sort succeeds. The critical
    path is a valid path whose length equals brute-force longest path on DAGs of ≤ 8 nodes. Blocking depth ≤ critical
    path length.
- **Client (Vitest, injected `fetch` returning recorded, sanitised Asana JSON):** multi-page pagination, 401/403/404,
  429 then success, 429 beyond budget, 500 retry, truncation 400, schema mismatch.
- **Adapter and server:** allowlist and fail-closed rules, missing token, URL parsing.
- **UI (Testing Library + `vitest-axe`):** table sorting and filtering, keyboard selection, no axe violations on the
  analysis page rendered from the demo fixture.

## Tooling and CI

- Next.js (latest stable), React, TypeScript strict, Tailwind CSS, ESLint (Next config + the import-boundary rule),
  Prettier, Vitest, npm, Node 24.
- GitHub Actions on push and pull request: `npm ci` → `typecheck` → `lint` → `test` → `build`. Status badge in README.

## README outline

What it does and why (including the verified Asana cycle behaviour) · screenshot · quick start · how the graph is
modelled (edge direction, union of both sides, external nodes, unknown completion) · each algorithm with complexity ·
trade-offs and known limits (one-hop externals, unit weighting, single witness per cycle, one critical path among
ties) · architecture and the import boundary · testing approach · deployment and the allowlist.

## Calls made by Claude (open to change)

- Server-rendered analysis, React Flow + dagre, unit weighting with a pluggable weight function.
- Allowlist + fail-closed in production + separate demo workspace token.
- `/demo` fixture route (added scope, small: the same UI over a fixture; also serves tests and the screenshot).
- One-hop external lookups capped at 200, 5 concurrent. Unknown status treated as blocking.
- Cycles reported on the full graph with an `active` flag; deadlock uses only active cycles.
- Critical path excludes deadlocked tasks rather than treating a cycle as one node.
- List is the default tab, since it's the accessible equivalent and faster to scan.
- zod for response validation, ESLint-enforced import boundaries, fast-check property tests.

## Left to the builder

Visual styling, exact copy, component breakdown inside `components/`, dagre spacing, and fixture content beyond the
cases listed above.
