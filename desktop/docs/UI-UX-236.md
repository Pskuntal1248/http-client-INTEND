# UI and interaction checkpoint236

Current source for local testing. Not a released frontend or completed product.

## Concrete local gaps fixed

The collection filter no longer leaves a blank tree when no request matches. A status explains the result and a Clear filters action resets both search and protocol. Existing selected request remains open. The empty-workspace state stays separate.

The collection context menu focuses its action after pointer or Shift+F10 opening, supports navigation keys and keyboard activation, and restores the originating control on Escape. Click outside and Tab dismiss it. The same protocol draft chooser remains behind New request; nothing is sent.

Open request/source tabs expose a named tablist, selected state and roving focus. Arrow keys and Home/End change the selected tab using existing request-state preservation. Request close buttons have explicit names. No transport, authorization, model or service behavior was changed.

## Fresh verification

172frontend tests passed and TypeScript/Vite production build passed. The existing main-bundle size warning remains (about813kB minified).

Production-preview checks reproduced the original gaps, then passed no-match copy, clear filters, context-menu focus, keyboard activation and Escape focus restoration, tab arrow/Home/End changes with edited-request preservation,1100dark/light and wider light layout. Fixed protocol/HTTP method/SSE creation and full workbench checks also passed: SSE selection/search/raw, HTTP response, network failure and explicit recovery, quick search, right-tool notes/state, pointer/keyboard resizing, independent sidebar collapse and light appearance. Pixels inspected. This is bounded browser-fixture evidence,not a complete accessibility audit.

## Remaining acceptance assessment

The original requested three-pane layout, independent sidebar controls, focused right tool, fixed request protocol, center Runner/workflows/History and dedicated Settings with Account/Team are implemented. All-actual gallery images do not prove redesign completion or competitor parity.

Local polish still needs broader light-theme contrast/readability, compact response-toolbar and long-content/state coverage beyond these fixtures. Bundle size is a performance warning,not a measured native-startup result. Protocol/import/schema breadth and passive security remain explicitly bounded by their feature documentation.

Native macOS/Windows build/install/launch,file dialogs,keychain and installed update/rollback,real identity/repository providers,actual-model usefulness and deployed team service remain separate acceptance gates. No paid calls,push,production disclosure or deployment were performed. Earlier checkpoint ledgers are prior evidence,not freshly repeated backend results. Screenshots use disposable local data.
