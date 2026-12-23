# One saved AI workbench request from the CLI

Use Java17 and explicitly choose your local data directory with INTEND_DATA. The saved request must use protocol ai,with provider/model/prompts/output settings already configured. No provider or key is bundled.

    java -jar java-backend/target/intend-runtime.jar cli ai-run --project PROJECT_ID --request REQUEST_ID

This prepares the same exact-payload review as the workbench. It does not send automatically. Read the complete endpoint,credential disclosure and JSON payload on stderr. Provider use may charge. To approve, type the displayed APPROVE line and full SHA256 disclosure fingerprint. Anything else or EOF declines (exit3). Review expires in120seconds. The digest binds endpoint/provider/credential notice/payload,not an authenticity signature. Never approve a digest without inspecting the disclosure.

Optional --unlock-stdin reads your local encrypted-snapshot password as the first stdin line,then the approval line. It never reads keys/passwords from arguments or environment. The encryption password is not echoed by the CLI,although terminal echo is controlled by your own terminal. Use a password-safe stdin source,not shell history. Do not store passwords in scripts. AI keys from the explicit local snapshot remain session-only after unlocking.

No --allow-send or --allow-mutation bypass exists for ai-run. No environment substitution,agent tools,source inclusion,automatic retries or provider fallback. This is not a CLI multi-turn investigation. stdout receives actual model result including private response text. Nothing is saved/uploaded by the CLI. Exit0 means transport/workbench completion and local checks passed,not semantic correctness. Exit2 indicates failed local output checks. Decline exits3. Other errors are nonzero. UI streaming settings still use bounded full stream assembly,not live CLI display.

Do not reuse HTTP cli run for AI: it remains refused. This addition does not extend real-provider/native acceptance. Local fixture acceptance only.
