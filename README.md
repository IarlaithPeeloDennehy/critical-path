# Critical Path

![CI](https://github.com/IarlaithPeeloDennehy/critical-path/actions/workflows/ci.yml/badge.svg)
<!-- TODO(owner): confirm repo owner/name -->

Critical Path reads one Asana project's tasks and their dependencies, builds the dependency graph, and reports
four things:

- **Circular dependencies**: which tasks form a loop, and whether the loop still deadlocks open work.
- **Critical path**: the longest chain of remaining work.
- **Blocked work**: how many layers of unfinished work stand in front of each task.
- **Orphans**: tasks with no dependency links at all.

It shows the results as a sortable task list and as an interactive graph. It only reads from Asana.

## Why

In an
[Asana community thread from February 2020](https://forum.asana.com/t/why-can-i-create-a-circular-dependency-of-three-tasks/74295),
a user reported that Asana refused a direct two-task loop (A blocks B, B blocks A) but let them create a loop of
three tasks, and Asana's reply called it a product limitation. The two-task refusal is that user's report, not a
statement from Asana.
<!-- TODO(owner): re-verify in a scratch project and record the date -->

Every task in such a loop ends up waiting on itself, and everything downstream of the loop waits with it.
Finding those loops is the main reason this tool exists. It still handles one- and two-task loops, because the
tool doesn't assume Asana's guarantees.

## Screenshots

The `/demo` page, rendered from a committed fixture project:

![Summary: counts, one active and one inactive cycle, the critical path and diagnostics](docs/screenshot-summary.png)

![Graph tab: critical-path edges thick and labelled, active cycle edges dashed red, inactive cycle edges muted, with the selected task in the details panel](docs/screenshot-graph.png)

## Quick start

Requires Node 24 (the version CI uses) and an Asana workspace whose plan includes dependencies (see
[Asana API notes](#asana-api-notes)).

```bash
npm ci
cp .env.example .env.local   # then set ASANA_PAT
npm run dev
```

Open http://localhost:3000 and paste a project URL or gid. The parser accepts a raw gid,
`https://app.asana.com/0/{projectGid}/…` and `https://app.asana.com/{n}/{n}/project/{projectGid}/…`.
`/demo` works without a token.

| Variable               | Purpose                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `ASANA_PAT`            | Personal Access Token. Read only on the server.                                                                |
| `ALLOWED_PROJECT_GIDS` | Comma-separated project gids this instance may load. Optional in `npm run dev`; see [Deployment](#deployment). |

| Script              | Does                                               |
| ------------------- | -------------------------------------------------- |
| `npm run dev`       | Dev server                                         |
| `npm run typecheck` | `next typegen` then `tsc --noEmit` (strict)        |
| `npm run lint`      | ESLint, including the import-boundary rules        |
| `npm test`          | Vitest: unit, property, component and a11y tests   |
| `npm run test:perf` | Layout and analysis timing tests, run on their own |
| `npm run build`     | Production build                                   |

## How the graph is modelled

| Decision        | What the code does                                                                                                                                                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Edge direction  | **Blocker → blocked**, the direction work flows. Blocking depth and the critical path are each one pass in topological order.                                                                                                                                                                                                  |
| Edge source     | The **union** of every project task's `dependencies` and `dependents`, deduplicated. A link listed on only one side is still an edge. When both ends are project tasks, that one-sided link is also reported as an `asymmetric_edge` diagnostic. Reading `dependents` is how links into the project from outside it are found. |
| Nodes           | Every project task, plus every task a project task links to that isn't in the project (`external`). Each external is looked up once, for its name, completion and due date. A 403 or 404, or a task past the lookup cap, becomes `inaccessible`.                                                                               |
| Completion      | `true`, `false` or `'unknown'` (inaccessible tasks). Unknown counts as incomplete, so it blocks, and the UI labels it "status unknown".                                                                                                                                                                                        |
| Completed tasks | Stay in the graph and in the cycle search. They are dropped from blocking and the critical path: a task waiting on a done task isn't waiting. The list still shows completed links, marked "(done)".                                                                                                                           |

`GET /projects/{gid}/tasks` returns the tasks in the project. A subtask only appears there if it was itself added
to the project, so a dependency on any other subtask shows up as an external node.

## Algorithms

All analysis is in `src/domain/graph/`. It is pure TypeScript with no I/O. Cycles, their witness loops,
blocking depths and the critical path don't depend on the order the tasks arrive in. Task rows keep the input
order, by design.

**Strongly connected components (`scc.ts`).** Tarjan's algorithm with an explicit stack instead of recursion, so a
10,000-task chain cannot overflow the call stack. Roots are visited in sorted-id order and each component is
returned sorted.

**Cycles (`cycles.ts`).** SCC on the full graph. A component is a cycle if it has two or more nodes, or one node
with a self-edge. For display, each cycle gets one witness loop: a BFS inside the component from its smallest gid
(string order) back to itself, which gives the shortest loop through that task. A cycle is `active` if SCC on the
incomplete subgraph still finds a cyclic component inside it. Inactive cycles (someone completed a task to get
past the loop) are still reported, as modelling errors, but they don't deadlock anything.

**Blocking depth (`blocking.ts`).** Active-cycle members are `deadlocked`, and so is everything reachable from
them through incomplete tasks (BFS). Every other incomplete task gets a depth by Kahn's algorithm over the
incomplete, non-deadlocked subgraph: `0` (ready) if it has no incomplete blockers, otherwise
`1 + max(depth of its blockers)`. "Blocked" in the UI means depth ≥ 1 or deadlocked: the summary's Blocked count
(project tasks only) and the list's Blocked filter use the same definition, and the summary shows the deadlocked
tasks as a subset of it.

**Critical path (`critical-path.ts`).** Runs over incomplete, non-deadlocked tasks, externals included. It uses
Kahn's algorithm with a binary min-heap as the ready queue. As each task is popped it gets
`dist(v) = weight(v) + max(dist(u) for blockers u)` and a pointer to the blocker that gave the max. Weight is 1
per task; the function accepts a `weight` option, but nothing passes one yet. Ties break by earlier due date
(missing dates last; tasks outside the project use the due date from their lookup), then by gid (string order),
both when choosing a predecessor and when choosing where the path ends, so the result doesn't depend on input
order. The result includes `excludedCount`, the number of deadlocked tasks
left out, so the UI can say how many tasks can't be scheduled until a cycle is broken.

**Orphans (`orphans.ts`).** Project tasks with no edges in either direction. A link to an external or completed
task counts as an edge.

**`analyze`** composes these into one serialisable `ProjectAnalysis`: one row per task, plus the cycles, the
critical path, diagnostics and summary counts. The task counts cover project tasks only; the cycle counts and the
critical-path length cover the whole graph, so they can include tasks outside the project.

### Complexity

V = nodes (project tasks + external references), E = edges, C = cycles. Asana allows at most 30 dependencies and
dependents combined per task, so E ≤ 30 × (project tasks).

| Step           | Time                                                                                                                                                                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build graph    | O(V + E), plus O(E log E) to sort diagnostics                                                                                                                                                                                           |
| SCC (Tarjan)   | O(V + E), plus O(V log V) for the sorted visiting order and sorted components                                                                                                                                                           |
| Cycles         | Two SCC runs (full and incomplete subgraph), plus one BFS per cycle inside its component. Matching active components to full ones is O(C²) in the worst case; C is small in practice, but a node-to-component map would make it linear. |
| Blocking depth | O(V + E) for the deadlock BFS and Kahn pass, on top of one SCC run                                                                                                                                                                      |
| Critical path  | O(E + V log V): every task is pushed onto and popped from the heap once, and every edge is relaxed once                                                                                                                                 |
| Orphans        | O(V), plus sorting the result                                                                                                                                                                                                           |
| Graph layout   | dagre; see [UI](#ui-and-accessibility) for settings and timing                                                                                                                                                                          |

## Asana API notes

Each project load makes these requests, all GETs, with `Authorization: Bearer`, `cache: 'no-store'` and a 15 s
timeout per attempt:

| Request                     | When                                                                                 | `opt_fields`                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `GET /projects/{gid}`       | First. Gives the name and a clean "not found" before paginating.                     | `name,permalink_url`                                                                                  |
| `GET /projects/{gid}/tasks` | `limit=100`, following `next_page.offset`                                            | `name,completed,dependencies,dependents,due_on,start_on,resource_subtype,permalink_url,assignee.name` |
| `GET /tasks/{gid}`          | Once per referenced task outside the project: deduplicated, 5 at a time, at most 200 | `name,completed,permalink_url,due_on`                                                                 |

The home page also makes one `GET /projects/{gid}` (`opt_fields=name,permalink_url`) per allowlisted project, to
show its name. That lookup runs in a `'use cache'` function with `cacheLife('minutes')`, and any failure falls back
to "Project {gid}" rather than an error.

Inline `dependencies` and `dependents` entries carry only `gid` and `resource_type`, with no name or completion,
which is why externals need their own lookup. Every successful response body is validated with zod. A mismatch
becomes an `invalid_response` error rather than a crash in the UI.

**Retries (`src/lib/asana/client.ts`).**

| Condition                                | Behaviour                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 429                                      | Wait `Retry-After` seconds (10 s if missing or unparsable), up to 3 retries, while the total wait stays ≤ 30 s. Past that, the page shows `rate_limited` with the retry time. |
| ≥ 500, network error, timeout            | Up to 2 retries, backoff `500 · 2^n` ms plus 0–250 ms jitter. The 429 and transient budgets are counted separately.                                                           |
| 400 mentioning an offset, mid-pagination | Offsets are opaque and expire, so the listing restarts from page 1, once. Asana doesn't document the expired-offset response; this handling is unverified.                    |
| 400 mentioning truncation                | Asana documents a 400 for result sets too large to return. Shown as `truncated`.                                                                                              |
| Next offset doesn't advance              | Error instead of looping: a page that has a `next_page` must be non-empty and its offset must differ from the last.                                                           |

**Errors.** Each one has its own page with a next step: missing token, invalid project reference, project not on
the allowlist, 401 (token rejected), 402 (plan doesn't include dependencies), 403 or 404 (one "Project not found"
message), rate limited (with the retry time), truncated, and upstream, network or invalid-response failures with
their details (for a schema mismatch, the first 3 issues and how many more). In production, "project not on the
allowlist" and "missing token" speak to the visitor rather than the operator: they say the deployment only
analyses its example projects, or has no Asana connection, and point to running it locally, instead of naming
environment variables. An external lookup's 403 or 404 makes that task `inaccessible`, but any other failure in a
lookup fails the whole load.

**Plan tier.** Dependencies are a paid Asana feature, and Asana's API reference lists 402 Payment Required
for the dependency endpoints. The client maps 402 to "Dependencies need a paid Asana plan", and the home page
says up front that the project needs a workspace on a paid plan or trial. It is **not verified** whether a free
workspace returns 402 for `opt_fields=dependencies` or just empty arrays. If it is empty arrays, every task
would show as an orphan, and the tool can't tell "no dependencies" from "not available".

## Architecture

```
src/
  domain/graph/        pure graph model and algorithms
  lib/asana/           HTTP client: auth, timeout, retries, pagination, zod schemas, error mapping
  adapters/            Asana task DTO -> domain input (the one file that knows both shapes)
  server/              env config, allowlist, URL parsing, loadProject orchestration
  app/                 routes: /, /p/[gid], /demo, /open (no-JS form target)
  components/          summary, task table, graph
  demo/                the committed demo project
```

**Import boundaries are enforced by ESLint `no-restricted-imports`, not by convention:**

- `src/domain/**` may only import its own siblings (`./…`). Path-alias (`@/…`) and parent-relative (`../…`)
  imports are rejected, as are `react`, `next`, `zod` and Node built-ins (`node:*`, `fs`, `path`, `http`, `crypto`
  and so on).
- `src/lib/asana/**` may not import `domain`, `server`, `adapters`, `components` or `app` (by alias or relative
  path), `react` or `next`.
- `src/components/**` may import only types from `server` and `lib/asana` (by alias or relative path), via
  `@typescript-eslint/no-restricted-imports` with `allowTypeImports`. `src/app` is not covered, because its server
  components call `server` directly.

By convention, not lint: only `adapters/` and `server/` import runtime code from both `lib/asana` and `domain`.
Nothing stops `src/app` from doing the same.

**Server-only token.** `server/config.ts` and `server/load-project.ts`, the modules that read `ASANA_PAT`, import
`server-only`, so the build fails if either is pulled into a client bundle.

**Rendering.** Next.js 16.5 App Router with `cacheComponents`. `/p/[gid]` awaits `connection()` inside a
`Suspense` boundary, so the build prerenders only the shell and its loading fallback (partial prerendering). The
Asana fetch and the analysis run per request and stream in. On `/`, the form renders without waiting for Asana;
the allowlisted projects' names stream in behind their own `Suspense` boundary.

The server fetches from Asana, runs the analysis, and passes the serialisable `ProjectAnalysis` to a client
component. The token never reaches the browser, and the domain code runs the same way in tests and in
production. `/demo` runs the same view over a committed fixture and is fully static.

## UI and accessibility

- **List (default tab).** A `<table>` with sortable column headers (buttons inside `<th>`, with `aria-sort`) and
  filters for All, Blocked, Critical path, In cycle and Orphans. The count line says how many of the rows shown
  are outside the project ("Showing 22 of 22 tasks (2 outside the project)"). "Depends on" and "Blocks" are
  in-page links to the other tasks' rows, completed ones marked "(done)". Status is always text plus an icon,
  never colour alone. The list is the complete non-visual equivalent of the graph: every edge can be followed from it.
- **Graph.** React Flow 13 with a dagre left-to-right layout. Critical-path edges are thick and labelled
  "critical"; edges of an active cycle are dashed and labelled "cycle"; edges of an inactive cycle are thin,
  finely dashed, muted and labelled "cycle (inactive)" (if such an edge is also on the critical path, it is
  drawn as critical and labelled "critical, cycle (inactive)"). Each node is one native `<button>`, so Tab, Enter
  and Space work without custom key handling. The selected task's details, with the same links as the list, show in
  a panel below the canvas. React Flow's own keyboard shortcuts (select, delete, move) are turned off because
  the view is read-only.
- **Shared selection.** Selecting a task in either tab highlights it in the other, and brings back a row hidden
  by the current filter.
- **Large graphs.** Up to 300 nodes, dagre uses its default settings. Above that, it uses the `longest-path`
  ranker and skips the optimal-order heuristic, trading some edge crossings for speed: a 1,000-node random graph
  lays out in about 0.75 s instead of about 7 s on the author's machine. React Flow renders only the elements in
  the viewport (`onlyRenderVisibleElements`), and the view follows keyboard focus.

## How it's tested

No test calls the live API. The client tests inject a fake `fetch` that returns Asana-shaped JSON fixtures.

`npm test`: **261 tests in 28 files**, all passing.

| Area                        |         Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | ------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain                      |            73 | Cycles of length 1, 2 and n; disjoint cycles; a cycle with a tail; figure-8; inactive cycles. Critical path on chain, diamond, disconnected graphs, ties, completed and deadlocked tasks, custom weight, empty graph. Blocking with external and unknown blockers. Build: duplicate tasks and edges, asymmetric edges, self-references, references outside the project, external due dates. A 10,000-node chain and ring through SCC and through `analyze`. |
| Property-based (fast-check) | (4 of the 73) | Random graphs of 0–8 nodes with self-loops and random completion, 100 runs each: cycles found ⇔ no topological order; the critical path is a valid path among incomplete, non-deadlocked tasks; its length equals a brute-force longest path; blocking depth ≤ path length − 1.                                                                                                                                                                             |
| Asana client                |            41 | Pagination, offset restart, non-advancing offsets, 401/402/403/404, 429 with and without `Retry-After`, the 30 s budget, 5xx and network retries, timeouts, truncation, schema mismatch (and its 3-issue cap), external-lookup concurrency and cap.                                                                                                                                                                                                         |
| Server and adapter          |            51 | Allowlist and fail-closed rules (including each kind of `VERCEL_ENV` value), missing token, URL parsing (including lookalike hosts), adapter mapping, the full load pipeline, home-page project names and their fallback.                                                                                                                                                                                                                                   |
| Components                  |            83 | Table sorting, filtering and the count line, keyboard order and selection, summary counts and diagnostics copy, graph layout (critical, active and inactive cycle edges) and node labels, the details panel, error pages (operator and visitor copy), and the `axe-core` checks below.                                                                                                                                                                      |
| Demo fixture                |            12 | That the fixture really contains each case it claims to, and that its Blocked count equals the rows the Blocked filter shows.                                                                                                                                                                                                                                                                                                                               |
| Smoke                       |             1 | The shared `Result` helpers.                                                                                                                                                                                                                                                                                                                                                                                                                                |

**Accessibility.** `axe-core` runs, with no violations allowed, on the demo analysis with the List tab open, on
the Graph tab's surrounding page with the graph canvas replaced by a stub, and on the error pages. The React Flow
canvas, its nodes and the details panel are not axe-tested. They were checked by hand in a browser on `/demo`:
keyboard traversal of every node, no stray ARIA attributes, and WCAG AA contrast in light and dark themes.

`npm run test:perf`: **3 tests**. One lays out a seeded 1,000-node random graph and asserts the best of three runs
takes under 2 s (about 0.75 s on the author's machine). The other two build and analyse a 10,000-task chain and a
10,000-task ring and assert under 1 s each (about 0.15 s and 0.1 s on the author's machine). They run separately
and without file parallelism because the timing depends on the machine. CI runs them after the main suite.

CI (`.github/workflows/ci.yml`, on every push and pull request): `npm ci` → typecheck → lint → test → test:perf →
build.

## Deployment

The target is Vercel; no `vercel.json` is needed.

1. Use a token from a **separate demo workspace** containing only purpose-built projects. Anything the token can
   see is what a misconfiguration could expose. Dependencies need a paid or trial plan.
2. Set `ASANA_PAT` and `ALLOWED_PROJECT_GIDS` in the Vercel project's environment variables.
3. Deploy. The home page links to each allowlisted project by name, and to `/demo`.

**Fail closed.** Every Vercel deployment (any non-empty `VERCEL_ENV` other than `development`: `production`,
`preview`, and any value Vercel adds later) and any `next start` (`NODE_ENV=production`) refuses all projects
unless `ALLOWED_PROJECT_GIDS` is set. Local `next dev` allows any project, including with
`VERCEL_ENV=development`, which `vercel env pull` and `vercel dev` set. When the list is set, a gid that isn't on
it is refused everywhere.

**Function duration.** One request can take about 77 s in the worst realistic case: three attempts that time out
(45 s), 30 s of `Retry-After` waits and about 2 s of backoff. If every response arrived just before the 15 s
timeout, six attempts could take about two minutes. A page load makes several requests one after another
(the project, each task page, then up to 200 external lookups 5 at a time), so a load against a struggling API
could exceed Vercel's default function duration limit (300 s). No `maxDuration` is set.

## Trade-offs and known limits

<!-- TODO(owner): live check against a real project (brief Step 1); record any surprises here -->

- **One-hop external lookups.** The dependencies of tasks outside the project are not fetched. A loop that passes
  through a single outside task is detected, because both of its links are visible from project tasks. A loop
  that passes through two or more outside tasks in a row is not.
- **Lookup cap.** At most 200 outside tasks are looked up per load. The rest have unknown status.
- **Unit weighting.** The critical path counts tasks, not days. Tasks have no duration field, and dates are often
  missing, so mixing dated and undated tasks would mislead. The algorithm takes a weight function so this can
  change.
- **One witness per cycle.** A component with several loops (a figure-8) is reported once, with all its members
  and one loop drawn. The graph marks every edge inside the component as a cycle edge.
- **One critical path among ties.** Enumerating every longest path can be exponential, so one is chosen by the
  tie-break.
- **Unknown status blocks.** Inaccessible and unfetched tasks count as incomplete, which can overstate blocking.
- **403 and 404 look the same.** Both show as "Project not found", so a missing permission and a wrong gid can't
  be told apart from the error page.
- **Very large projects fail.** When Asana truncates the result set the load stops with a "too large" message.
  There are no partial results.
- **Error detection by message text.** Asana's docs say a result set too large to return gets a 400. They don't
  document what an expired offset returns; the client assumes a 400 as well and tells the two apart by matching
  `offset` and `truncat` in the error message. The expired-offset handling is unverified against the live API.
- **No caching of project loads.** Every project page view fetches again, including up to 200 external lookups,
  and all of it counts against the token's rate limit. Only the home page's project names are cached
  (`cacheLife('minutes')`), and with the default in-memory cache handler a serverless instance may not keep an
  entry between requests.
- **Keyboard reach in the graph.** Tab only reaches nodes React Flow has rendered, which are the ones in the
  viewport. The view follows keyboard focus, and the list is the complete keyboard equivalent.
- **Worst-case request time.** About 77 s for one request, as above. A whole page load (the project, each task
  page, then the external lookups) can exceed Vercel's 300 s default function duration. The user then sees a
  platform timeout rather than the app's error page.

## Further reading

- [Design spec](docs/superpowers/specs/2026-12-09-critical-path-design.md): goals, approaches considered, Asana API
  findings.
- [Implementation plan](docs/superpowers/plans/2026-12-09-critical-path.md): task-by-task build plan.
