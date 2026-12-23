# Desktop onboarding

Onboarding appears after a workspace loads successfully, not while a development gateway connection is missing or failing.

## Flow

On first launch, **Welcome to INTEND** offers **Continue with Google**, **Continue with GitHub**, and **Continue without an account**. Choosing a provider opens that provider’s setup. After preparing sign-in, review the destination and open it in your browser. In the native app, copy the link to your system browser. Return to INTEND and select **Check completed sign-in**, then **Continue to setup**.

- **Try a sample request** opens a ready-to-send GET draft for JSONPlaceholder in the normal request editor. Choose **Send** to contact the public test API. The inline guide then points to the response body, headers, and **Save changes**.
- **Create a request** opens the protocol picker for your own endpoint. **Import a collection** opens file selection and the usual review screen before anything is applied.
- **Explore a sample project** opens a separate local practice project for an API you run yourself. You can also skip onboarding and continue in your workspace.

New requests are unsaved drafts. Importing configuration and opening an example do not send requests. The create, import, and separate sample paths also offer optional walkthrough tips.

Close or Escape dismisses onboarding. Failed task actions stay open with an error and Retry; they do not mark onboarding complete. While a task is opening, dismissal and duplicate selections are blocked. Keyboard focus stays inside the dialog and returns to Getting started on dismissal.

## Local preference and replay

The browser/webview's `localStorage` key `intend-onboarding` stores only `{"version":1,"completed":true}`. Dismissal or successful task handoff records completion; navigating screens or signing in alone does not. It is an origin/device-local UI preference, not an account setting, workspace file or synced record. Missing, invalid or unknown-version values show onboarding again. If storage is unavailable, local work still opens, with a warning that onboarding may return.

Replay at any time with **Getting started** in the toolbar or **Settings → General → Restart onboarding**. Replay does not clear the completion preference or reset workspace data.

## Sample isolation and network boundaries

The sample creates and switches to a separate local **INTEND sample** project. Existing workspace data is not merged or overwritten. Normal dirty-work and active-work guards still apply; if switching is refused, Retry reuses the pending sample project rather than creating duplicates.

The sample contains unsaved GET and POST drafts plus a `BASE_URL` environment value of `http://localhost:8080`. Save explicitly to keep them. No server is bundled or started; configure an API you control before sending anything. Switching projects or reloading can discard unsaved drafts after the normal confirmation.

Onboarding does not automatically send API requests, call AI models, clone repositories, upload workspaces or share team snapshots. It does read configuration through the local runtime, and sample creation uses local project commands. Optional provider consent requires explicit actions. BYOK AI requires your own configuration and an explicit model action; those calls may send data to your chosen provider.

## Current account limitation

Without a configured account service (or if configuration cannot be loaded), onboarding explains that account sign-in is unavailable and disables the provider buttons. Local work remains available. A configured service enables the existing reviewed identity flow; browser fixtures do not prove live Google/GitHub consent, deployed account/team services or native acceptance.

## Validation

From `desktop/`, run `npm run build`, `npm test -- --maxWorkers=2`, `node scripts/validation/onboarding.mjs` and `node scripts/validation/new-request-connection.mjs`. From the repository root, run `npm run format:check`.

The browser scripts require an already-running frontend on port 1420; they do not start or restart services. The onboarding regression uses synthetic projects/accounts and intercepts gateway commands and non-frontend traffic. The legacy new-request connection regression seeds the completion preference before page scripts run so it tests missing/invalid-token recovery, not onboarding; its gateway is also intercepted. Neither script uses real workspace data or sends sample requests.
