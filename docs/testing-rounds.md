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

The Mac mini tested the 0.2.0 baseline through a packed installation and authenticated Codex CLI. It reproduced repeated-open exhaustion and confirmed creation, editing, verification, seven diagram kinds, Markdown preservation, invalid-draft correction and conflict handling. The revised package still needs its final Mac mini pass.

Private editor checks passed lint, types, builds and focused browser/session tests. The full application run passed 4,893 tests with two initial failures; the affected files passed all nine tests on a bounded rerun. Application CI could not start because of account billing.

Hands-on browser testing confirmed flowchart and sequence saves, block switching, conflict preservation and visible controls at a 390-pixel viewport. It found per-character canvas Undo, which is being repaired and will be retested before the final package checkpoint.

### Remaining limits

- Inline rendering inside Codex and other desktop clients remains unverified. Codex CLI tool execution and the browser fallback have separate evidence.
- Keep the interactive MCP session open for the local viewer. One-shot command completion closes its server and links. Views also expire after eight hours.
- Refresh after agent edits. Have the agent inspect again after visual edits.
- A crash can leave a lock requiring deliberate manual recovery. Graceful shutdown removes owned locks.
- Forced view destruction can lose unsaved drafts. Download recovery while the view is available.
- External writers can race atomic replacement. Use trusted directories; there is no shared writable owner across client processes.
- The Windows desktop is not linked for this run. CI results do not establish native desktop-client behavior.
