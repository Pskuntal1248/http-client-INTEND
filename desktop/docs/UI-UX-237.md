# UI and interaction checkpoint237

Current local-test source,not a released product or complete redesign.

## Response filtering

Filter results now put the match count,actual returned values and Show original response first. Singular/plural match counts are correct. The full query language and limit text remains available in a secondary disclosure instead of pushing a one-line result below the compact viewport. Filtering remains read-only;query semantics,limits and error behavior are unchanged.

## Fresh verification

172frontend tests and TypeScript/Vite production build passed. Production-preview1100px checks verified compact toolbar wrapping within its553px center,settled light selected-tab text,one/zero-match results,visible original-response recovery,retained technical limits,dark/light results and a long request name without center overflow. Actual received JSON and original-response restoration were checked. Full workbench SSE/search/raw,HTTP,error/recovery,right-tool/collapse/resizing/light regression passed. The first fixture failure used visible Show setup instead of its accessible Expand request setup name;corrected fixture passed. Pixels inspected.

## Scope assessment

No compact response-toolbar clipping reproduced:existing wrapping is functional. Light selected-text colors settle correctly after the theme transition;immediate transition captures are not proof of a persistent contrast failure. Long request names truncate in tabs/tree while the editor retains exact text. These checks do not substitute for broad accessibility,long-content or complete theme coverage.

The major user-requested pane/Runner/workflow/History/Settings/Account/Team destinations and protocol-choice behavior are implemented. Local UI acceptance remains bounded,not competitor parity or whole-product completion. Bundle size remains about813kB minified with a warning;native startup was not measured. Native Mac/Windows install,keychain,file dialogs,update/rollback,real provider/model usefulness and deployed team acceptance remain separately unverified. No paid calls,push or deployment. Earlier ledgers remain historical evidence,not fresh backend results.
