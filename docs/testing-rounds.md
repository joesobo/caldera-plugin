# Local usability and failure testing

## November 28, 2026: 0.3.0 testing

This round exercises agent-assisted diagram creation, visual editing, recovery and long sessions. Anyone can use this work-in-progress release. Updates can break compatibility. These checks do not prove the absence of defects.

### Fixed and verified

- Reopening a file and diagram block reuses its handle. `caldera_close` releases ownership and invalidates its local view. Failed opens release their locks.
- Bounded recent receipts replace the permanent 256-operation limit. Tests include 310 meaningful Markdown edits and 320 no-op saves. Old retries remain stale after receipt eviction and after content returns to earlier bytes.
- `caldera_view` opens the bundled editor through a loopback listener in the existing MCP process. The real browser test saves a canvas edit to disk, refreshes an agent edit, reopens a consumed link, closes a document and checks listener and lock cleanup after MCP EOF.
- The local viewer permits document downloads. A browser regression downloads the document and compares its bytes with the saved file.
- HTTP checks reject invalid hosts, origins, tokens, document IDs, tool names, arguments and oversized requests. Views have bounded capacity and expiry.
- Editor recovery retains drafts after failed saves and offers full-document downloads. Source typing history is grouped and bounded. Private browser checks cover invalid-source repair, delayed saves, Undo during saves, conflicts, CRLF and emoji.
- Repository line-ending rules preserve generated artifact hashes and avoid Windows checkout lint failures. The baseline OS matrix passed after this correction.

### Evidence so far

On the MacBook, the combined package passed strict server/browser type checks, lint, 37 unit/integration tests, the real stdio editor test and the local-view browser test. The latter also verifies downloaded document contents. These use the real bundled source engine and editor.

The Mac mini tested the 0.2.0 baseline through a packed installation and authenticated Codex CLI. It reproduced repeated-open exhaustion and confirmed creation, editing, verification, seven diagram kinds, Markdown preservation, invalid-draft correction and conflict handling. The Mac mini also passed the revised server checkpoint `0000ddd`: all 37 package tests, typecheck, lint, doctor, editor/viewer tests, a packed install with 100 reopens, 330 edits and 70 open/close cycles, and authenticated Codex create/edit/verify/view/close. No owned servers or locks remained. This remote run preceded the final canvas Undo artifact.

The final private editor source `0292f02679830bef12df88db118a3b0e8801354f` passed lint, types, builds, all 4,895 application tests and focused browser/session tests. Application CI could not start because of account billing.

Hands-on browser testing confirmed flowchart and sequence saves, block switching, conflict preservation and visible controls at a 390-pixel viewport. It found per-character canvas Undo. The fix passes existing canvas edit grouping to the MCP history owner. The final local-view regression types sequential characters, checks that one Undo restores the exact original file, then checks Redo and downloaded contents. Private browser tests also cover pauses between keystrokes, separate label edits and Escape cancellation.

A packed installation outside the MacBook checkout passed an authenticated Codex CLI 0.172.0 run and 12 SDK checks covering saved bytes, receipt retries, stale rejection, loopback authentication, resource delivery, close and EOF cleanup. Those protocol checks preceded the final editor-only artifact; the final artifact passed local editor/viewer tests and doctor.

### Lifecycle refactor

The follow-up refactor replaces separate listener flags with explicit lifecycle states and makes concurrent identical writes share one pending result. It removes cached revision data and derives editor status from its save lifecycle. The public suite now has 41 passing tests, including shutdown during startup, listener retry and failed concurrent write retry cases. The local-view browser test also passes.

The editor refactor at `d45141dd38754119e0d960931a2eae5a466809d7` passed all 4,897 application tests on Node 26.7.0. The required Node 26.13.0/npm 12.2.1 run passed 4,896 tests with one failure in an unchanged multiplayer test. Two focused reruns passed all 48 tests in the affected file and MCP session tests. Required-toolchain lint, types, production build and emitted-core checks passed.

### Follow-up review

The review found that a partially received HTTP request could finish after its local view expired and still save a document. The viewer now rechecks expiry and invalidation after reading authentication and tool request bodies. Four regression cases verify rejection with unchanged disk contents. All 45 package tests, strict type checks, lint and the local-view browser test pass.

### Remaining limits

- Inline rendering inside Codex and other desktop clients remains unverified. Codex CLI tool execution and the browser fallback have separate evidence.
- Keep the interactive MCP session open for the local viewer. One-shot command completion closes its server and links. Views also expire after eight hours.
- Refresh after agent edits. Have the agent inspect again after visual edits.
- A crash can leave a lock requiring deliberate manual recovery. Graceful shutdown removes owned locks.
- Forced view destruction can lose unsaved drafts. Download recovery while the view is available.
- External writers can race atomic replacement. Use trusted directories; there is no shared writable owner across client processes.
- The Windows desktop is not linked for this run. CI results do not establish native desktop-client behavior.
