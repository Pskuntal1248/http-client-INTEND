# History workspace checkpoint 234

Current source for local testing. Not a released frontend or completed product.

## Implemented

History now has a dedicated main workspace. The left pane groups session executions by local date, with a selected-run marker. The main area shows retained execution name/time, status, duration, byte count, test count, response body and expandable headers/tests. Opening a run retrieves its exact session ID without resending. Open current request returns to the editable request, with an explicit warning that editor settings may differ.

Small valid JSON bodies have a formatted display; Exact retained text shows the original retained string. Formatting is display-only, capped at 256 KB, and does not alter the saved execution or comparison inputs. Non-JSON and larger payloads remain text. Session history remains memory-only, at most 100 metadata rows, with the existing completed-response budget and expiry behavior.

Offline exact-run comparisons, reviewed download, baseline pinning and matching-configuration refusal remain. Prepare comparison for Assistant review returns to the current request and opens Assistant. The Context & model disclosure remains collapsed until opened. Comparison inclusion defaults off; exact model payload approval and stale request/environment/project checks remain. Historical response bodies are not automatically included in model context.

Light selected rail/tab surfaces now use readable neutral backgrounds and foregrounds. Labels use ordinary units and spacing. History panel borders use the application's line token.

## Fresh verification

48 frontend test files / 172 unit tests passed. TypeScript/Vite production build passed, main bundle about 806 KB with size warning.

Production-preview localhost fixtures passed: empty History, exact retrieval, no extra API sends, selected state, formatted/raw JSON data equivalence, comparison dialog, current-request return, reload clearing, dark 1440 and light 1100 screenshots. Existing repeated-run history and delayed retrieval tests passed for newer sends, editor edits and request selection. Controlled unavailable/expired retrieval reports failure without replacing the previous detail or resending. Delayed retrieval after project switching is ignored; the new project's history and detail are empty. An active slow localhost request cannot be replaced by historical retrieval.

Existing offline comparison/download, pinned configuration identity, changed-configuration refusal, Assistant default-off comparison, mock-model exact payload approvals, values omitted from comparison context and stale-context refusal passed. These use controlled loopback fixtures, not a real provider or paid model. Response comparison implementation and its backend remain unchanged.

Actual dark/light History pixels were inspected. Fresh source startup verification reuses locked node_modules, not a clean dependency installation.

## Remaining

Richer Account/Team layouts remain open. Native macOS/Windows build/install/launch, real identity/repository providers, deployed team service, production update channel and real-model usefulness remain unverified. No push, deployment or paid calls. Earlier checkpoint ledgers describe earlier results, not fresh results. Screenshots use disposable localhost fixtures.
