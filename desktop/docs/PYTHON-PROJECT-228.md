# Python project investigation checkpoint 228

The locally usable workflow now connects an explicitly reviewed mixed Java/Python folder report to Python-owned project investigation,route evidence,missing evidence,test guidance and reviewed request/test drafts. Python chat uses the same report. The former weaker duplicate chat route parser is removed. Java syntax analysis remains Java-owned;Python source analysis remains AST-based. Project code is never imported or executed.

## Workflow
1. Open a read-only local source folder. Review the exact selected files and omitted-file reasons before static analysis.
2. Choose Investigate reviewed project locally. This uses only the visible report,with no model call or API send. It preserves file/line/function attribution,parser confidence,selection coverage,omissions,duplicate inventory and Java issues.
3. Review each route's missing base URL,auth/input and expected-response evidence. Suggested success/authorization/input checks are guidance,not invented contract assertions.
4. Enter an explicit base URL and prepare a route/test draft. Parameterized/wildcard routes still refuse automatic runnable drafts. Status200 is an editable placeholder,never claimed as source-derived truth.
5. Inspect the exact draft and explicitly add it to the editor. Save and Send remain separate actions.
6. For chat,select the Python layer and Project task,and explicitly include the reviewed snippet or folder report. Each actual model turn requires exact payload/destination/cost review,including the turn containing the project tool result. Declining prevents that model turn.

## Verification
- Full Java suite:515 tests,0 failures/errors/skips. Frontend:168 tests. Production build passes.
- New Java proof: mixed Python/Spring report,Java route attribution,oversized-file omission preserved,placeholder-not-executed tests,no local model/request/source mutation;second model-turn review sees project result and decline leaves exactly one provider call. Invalid/oversized report and missing source/Python layer refused.
- Production-preview browser proof uses the bundled Java runtime. Mixed source selection -> local Python investigation -> explicit route/test draft review -> editor add -> two exact model-turn approvals -> fixture answer. Sources remain byte-identical,no API request sent. Dark/light pixels inspected.
- Existing Python chat snippet browser regression passes through the shared analyzer.
- Browser provider is a local deterministic fixture,not evidence of real model quality. No real account/provider consent,remote source disclosure,native install or deployed-team/cloud acceptance performed.

## Limits
Static route candidates are not complete project understanding or proof of deployed endpoints. Existing selection/file/route/output bounds remain. Java duplicate detection remains outside the Python-only duplicate inventory. Unresolved registrations/framework constructs remain visibly qualified. No arbitrary model-selected file access,source edits,automatic network execution or hidden disclosure is enabled.
