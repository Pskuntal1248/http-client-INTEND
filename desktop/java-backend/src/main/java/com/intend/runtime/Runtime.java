package com.intend.runtime;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.file.*;
import java.util.*;

final class Runtime implements AutoCloseable {

  final AccountClient accounts = new AccountClient(System.getenv("INTEND_ACCOUNT_SERVICE"));
  final Store root;
  final SourceView source = new SourceView();
  final GitWorkspace gitWorkspaces = new GitWorkspace();
  private Engine engine;
  private String session;
  private String currentProjectId = "default";
  private boolean updating;
  private String updateTicket;
  volatile boolean secretBusy;

  Runtime(Path p) {
    root = new Store(p);
  }

  JsonNode dispatch(String name, JsonNode args, String token) throws Exception {
    if (name.equals("account_repo_fetch")) {
      synchronized (this) {
        Json.require(session != null && session.equals(token), "Stale project session");
      }
      JsonNode fetched = accounts.dispatch(name, args);
      synchronized (this) {
        Json.require(
          session != null && session.equals(token),
          "Project changed during source download;not opened"
        );
        return AccountSource.save(root, source, fetched);
      }
    }
    if (name.startsWith("account_")) return accounts.dispatch(name, args);
    Engine e;
    PrivateImport.Download privateDownload = null;
    Map<String, String> secretSnapshot = null;
    synchronized (this) {
      Json.require(
        !updating ||
          name.equals("end_update") ||
          name.equals("runtime_status") ||
          name.equals("load_workspace"),
        "Update installation is active. Workspace changes are paused."
      );
      switch (name) {
        case "end_update":
          Json.require(
            updating &&
              updateTicket != null &&
              updateTicket.equals(Json.text(args, "updateTicket")),
            "Update completion ticket mismatch"
          );
          updating = false;
          updateTicket = null;
          return Json.M.nullNode();
        case "list_projects":
          return root.projects();
        case "create_project":
          return root.create(Json.text(args, "name"), Json.text(args, "description"));
        case "rename_project":
          root.rename(
            Json.text(args, "id"),
            Json.text(args, "name"),
            Json.text(args, "description")
          );
          return Json.M.nullNode();
        case "preview_legacy":
          return Legacy.preview(root);
        case "load_workspace": {
          source.close();
          gitWorkspaces.close();
          Json.require(!secretBusy, "Wait for encrypted credential work before switching projects");
          if (updating) {
            Json.require(
              !args.has("projectId") || Json.text(args, "projectId").equals(currentProjectId),
              "Update installation is active. Stay in the current project until it finishes."
            );
            session = UUID.randomUUID().toString();
            ObjectNode result = Json.obj()
              .put("sessionToken", session)
              .put("updateInProgress", true)
              .put("projectId", currentProjectId);
            result.set("workspace", engine.store.load());
            return result;
          }
          Json.require(
            engine == null || !engine.privateImport.busy.get(),
            "Wait for active collection download before switching projects"
          );
          Json.require(
            engine == null || !engine.workflow.busy.get(),
            "Stop graph execution before switching projects"
          );
          Json.require(
            engine == null || !engine.benchmark.busy.get(),
            "Stop benchmark before switching projects"
          );
          Json.require(
            engine == null || !engine.socketio.busy.get(),
            "Stop Socket.IO before switching projects"
          );
          Json.require(
            engine == null || !engine.grpc.busy.get(),
            "Stop gRPC before switching projects"
          );
          Json.require(
            engine == null || !engine.subscription.busy.get(),
            "Stop MQTT subscription before switching projects"
          );
          Json.require(
            engine == null || !engine.mqtt.busy.get(),
            "Stop MQTT call before switching projects"
          );
          Json.require(
            engine == null || !engine.mcp.busy.get(),
            "Wait for MCP call before switching projects"
          );
          Json.require(
            engine == null || !engine.tokenBusy.get(),
            "Wait for OAuth exchange to finish before switching projects"
          );
          String selectedId = args.path("projectId").asText("default");
          Store selected = root.project(selectedId);
          ObjectNode w = selected.load();
          if (engine != null) engine.close();
          engine = new Engine(selected);
          currentProjectId = selectedId;
          session = UUID.randomUUID().toString();
          ObjectNode result = Json.obj()
            .put("sessionToken", session)
            .put("projectId", currentProjectId);
          result.set("workspace", w);
          return result;
        }
        default:
          break;
      }
      Json.require(
        session != null && session.equals(token),
        "Stale project session. Command rejected."
      );
      e = engine;
      if (Set.of("private_import_prepare", "private_import_fetch").contains(name)) Json.require(
        !secretBusy,
        "Wait for encrypted credential work before import review"
      );
      if (name.equals("private_import_fetch")) privateDownload = e.privateImport.consume(
        Json.text(args, "ticket"),
        args.path("source")
      );
      if (Set.of("workflow_prepare", "workflow_start").contains(name)) Json.require(
        idle(token),
        "Stop other requests and credential work before reviewing/starting a graph"
      );
      if (
        Set.of(
          "set_secret",
          "unlock_encrypted_secrets",
          "keychain_auth",
          "workflow_prepare",
          "workflow_start"
        ).contains(name)
      ) Json.require(!secretBusy, "Wait for credential work before graph or secret changes");
      if (
        e.workflow.busy.get() &&
        Set.of(
          "set_secret",
          "unlock_encrypted_secrets",
          "keychain_auth",
          "oauth_client_credentials",
          "device_oauth_start",
          "device_oauth_poll",
          "pkce_start",
          "pkce_loopback_start",
          "pkce_complete"
        ).contains(name)
      ) throw new IllegalArgumentException(
        "Stop graph execution before changing session credentials"
      );
      if (
        name.equals("save_encrypted_secrets") ||
        name.equals("unlock_encrypted_secrets") ||
        name.equals("keychain_auth")
      ) {
        Json.require(!secretBusy, "Encrypted credential work already active");
        if (name.equals("keychain_auth")) Json.require(
          idle(token),
          "Stop requests, OAuth and assistant work before OS-keychain access"
        );
        secretBusy = true;
        if (name.equals("save_encrypted_secrets")) secretSnapshot = new HashMap<>(e.secrets);
      }
      if (
        Set.of(
          "set_secret",
          "clear_session",
          "start_request",
          "ask_agent",
          "oauth_client_credentials",
          "device_oauth_start",
          "pkce_start",
          "pkce_loopback_start"
        ).contains(name)
      ) Json.require(
        !secretBusy,
        "Wait for encrypted credential work before changing session secrets"
      );
      if (
        !name.equals("mqtt_sub_receive") &&
        !name.equals("pkce_complete") &&
        !name.equals("socketio_send") &&
        !name.equals("grpc_send") &&
        !name.equals("grpc_reflect_send") &&
        !name.equals("device_oauth_start") &&
        !name.equals("device_oauth_poll") &&
        !name.equals("mqtt_send") &&
        !name.equals("benchmark_run") &&
        !name.equals("mcp_send") &&
        !name.equals("ai_workbench_send") &&
        !name.equals("ask_agent") &&
        !name.equals("list_ai_models") &&
        !name.equals("private_import_fetch") &&
        !name.equals("fetch_import") &&
        !name.equals("oauth_client_credentials") &&
        !name.equals("send_message") &&
        !name.equals("save_encrypted_secrets") &&
        !name.equals("unlock_encrypted_secrets") &&
        !name.equals("keychain_auth") &&
        !name.equals("inspect_graphql_schema")
      ) return switch (name) {
        case "mqtt_sub_prepare" -> e.subscription.prepare(args);
        case "mqtt_sub_cancel" -> {
          e.subscription.cancel();
          yield Json.M.nullNode();
        }
        case "mqtt_sub_decline" -> {
          e.subscription.decline();
          yield Json.M.nullNode();
        }
        case "pkce_loopback_start" -> e.pkce.loopback.start(args);
        case "pkce_loopback_poll" -> e.pkce.loopback.poll(Json.text(args, "id"));
        case "pkce_start" -> e.pkce.start(args);
        case "pkce_cancel" -> {
          e.pkce.cancel(Json.text(args, "id"));
          yield Json.M.nullNode();
        }
        case "device_oauth_cancel" -> {
          e.device.cancel(Json.text(args, "id"));
          yield Json.M.nullNode();
        }
        case "socketio_prepare" -> e.socketio.prepare(args);
        case "socketio_decline" -> {
          e.socketio.decline();
          yield Json.M.nullNode();
        }
        case "socketio_cancel" -> {
          e.socketio.cancel();
          yield Json.M.nullNode();
        }
        case "grpc_reflect_prepare" -> {
          e.grpc.decline();
          yield e.grpc.reflection.prepare(args);
        }
        case "grpc_method_docs" -> GrpcInspector.document(
          Json.text(args, "descriptor"),
          Json.text(args, "method")
        );
        case "grpc_inspect" -> GrpcInspector.inspect(Json.text(args, "descriptor"));
        case "grpc_prepare" -> e.grpc.prepare(args);
        case "grpc_cancel" -> {
          e.grpc.cancel();
          yield Json.M.nullNode();
        }
        case "grpc_decline" -> {
          e.grpc.decline();
          yield Json.M.nullNode();
        }
        case "mqtt_prepare" -> e.mqtt.prepare(args);
        case "mqtt_decline" -> {
          e.mqtt.decline();
          yield Json.M.nullNode();
        }
        case "mqtt_cancel" -> {
          e.mqtt.cancel();
          yield Json.M.nullNode();
        }
        case "benchmark_prepare" -> e.benchmark.prepare(args);
        case "benchmark_poll" -> e.benchmark.snapshot();
        case "benchmark_cancel" -> {
          e.benchmark.cancel();
          yield Json.M.nullNode();
        }
        case "mcp_prepare" -> e.mcp.prepare(args);
        case "mcp_cancel" -> {
          e.mcp.cancel();
          yield Json.M.nullNode();
        }
        case "mcp_forget" -> {
          e.mcp.forget();
          yield Json.M.nullNode();
        }
        case "mcp_decline" -> {
          e.mcp.clear();
          yield Json.M.nullNode();
        }
        case "begin_update" -> {
          Json.require(idle(token), "Stop active requests and assistant work before updating");
          updating = true;
          updateTicket = UUID.randomUUID().toString();
          yield Json.obj().put("updateTicket", updateTicket);
        }
        case "graphql_root_operations" -> GraphqlDraft.roots(Json.text(args, "text"));
        case "graphql_operation_draft" -> GraphqlDraft.draft(
          Json.text(args, "text"),
          Json.text(args, "kind"),
          Json.text(args, "field")
        );
        case "check_graphql_response" -> GraphqlResponseCheck.check(
          Json.text(args, "text"),
          Json.text(args, "query"),
          Json.text(args, "operationName"),
          Json.text(args, "response"),
          args.has("variables") ? Json.text(args, "variables") : "{}"
        );
        case "check_graphql_variables" -> GraphqlVariables.check(
          Json.text(args, "text"),
          Json.text(args, "query"),
          Json.text(args, "operationName"),
          Json.text(args, "variables")
        );
        case "check_graphql_query" -> GraphqlQueryCheck.check(
          Json.text(args, "text"),
          Json.text(args, "query"),
          Json.text(args, "operationName")
        );
        case "read_request_mirrors" -> DirectoryReadback.mirrors(Json.text(args, "path"));
        case "read_directory_snapshot" -> DirectoryReadback.preview(Json.text(args, "path"));
        case "preview_directory" -> DirectoryMirror.preview(
          args.path("workspace"),
          Json.text(args, "path")
        );
        case "export_directory" -> DirectoryMirror.export(
          args.path("workspace"),
          Json.text(args, "path"),
          Json.text(args, "revision")
        );
        case "save_workspace" -> {
          e.store.save(args.path("workspace"));
          yield Json.M.nullNode();
        }
        case "start_request" -> Json.M.getNodeFactory().textNode(
          args.path("retainReproduction").asBoolean()
            ? e.startRetained(
                args.path("request"),
                args.path("environment"),
                args.path("extensions")
              )
            : e.start(
                args.path("request"),
                args.path("environment"),
                args.has("extensions") ? args.path("extensions") : Json.arr()
              )
        );
        case "discard_reproduction" -> {
          var run = e.run(Json.text(args, "id"));
          synchronized (run) {
            Json.require(!run.active(), "Stop request before discarding retained private data");
            run.reproduction = null;
          }
          yield Json.M.nullNode();
        }
        case "collection_preflight" -> e.collectionPreflight(
          args.path("request"),
          args.path("environment"),
          args.path("extensions")
        );
        case "prepare_reproduction" -> Reproduction.prepare(e, args);
        case "inspect_reviewed_project" -> PythonAgent.investigateReport(Json.text(args, "report"));
        case "inspect_api_with_python" -> PythonSource.inspect(e, args);
        case "analyze_source_snippet" -> PythonSource.analyze(args);
        case "prepare_source_tree" -> source.prepareTree(Json.text(args, "rootId"));
        case "analyze_source_tree" -> source.analyzeReviewed(
          Json.text(args, "rootId"),
          Json.text(args, "ticket")
        );
        case "open_source_folder" -> source.open(Json.text(args, "path"));
        case "import_git_source" -> GitImport.clone(root.root, source, Json.text(args, "url"));
        case "git_workspace_link" -> gitWorkspaces.link(Json.text(args, "path"));
        case "git_workspace_init" -> gitWorkspaces.init(Json.text(args, "rootId"));
        case "git_workspace_status" -> gitWorkspaces.status(Json.text(args, "rootId"));
        case "git_workspace_preview" -> gitWorkspaces.preview(
          Json.text(args, "rootId"),
          args.path("workspace")
        );
        case "git_workspace_commit" -> gitWorkspaces.commit(
          Json.text(args, "rootId"),
          args.path("workspace"),
          Json.text(args, "message"),
          Json.text(args, "authorName"),
          Json.text(args, "authorEmail"),
          Json.text(args, "revision")
        );
        case "git_environment_snapshot_review" -> gitWorkspaces.environmentSnapshotReview(
          Json.text(args, "rootId"),
          args.path("workspace"),
          Json.text(args, "environmentId")
        );
        case "git_environment_snapshot_apply" -> gitWorkspaces.environmentSnapshotApply(
          Json.text(args, "rootId"),
          args.path("workspace"),
          Json.text(args, "ticket")
        );
        case "git_branch_environment" -> gitWorkspaces.environmentBinding(
          Json.text(args, "rootId"),
          e.store,
          args.path("workspace"),
          Json.text(args, "action"),
          Json.text(args, "branch"),
          Json.text(args, "head"),
          Json.text(args, "environmentId")
        );
        case "git_merge_status" -> gitWorkspaces.mergeStatus(Json.text(args, "rootId"));
        case "git_merge_review" -> gitWorkspaces.mergeReview(
          Json.text(args, "rootId"),
          Json.text(args, "action"),
          Json.text(args, "target"),
          Json.text(args, "author"),
          Json.text(args, "email"),
          Json.text(args, "message")
        );
        case "git_merge_apply" -> gitWorkspaces.mergeApply(
          Json.text(args, "rootId"),
          Json.text(args, "ticket")
        );
        case "git_conflict_read" -> gitWorkspaces.conflictRead(
          Json.text(args, "rootId"),
          Json.text(args, "path")
        );
        case "git_conflict_review" -> gitWorkspaces.conflictReview(
          Json.text(args, "rootId"),
          Json.text(args, "path"),
          Json.text(args, "content"),
          Json.text(args, "sourceState")
        );
        case "git_conflict_apply" -> gitWorkspaces.conflictApply(
          Json.text(args, "rootId"),
          Json.text(args, "ticket")
        );
        case "git_branch_list" -> gitWorkspaces.branchList(Json.text(args, "rootId"));
        case "git_branch_review" -> gitWorkspaces.branchReview(
          Json.text(args, "rootId"),
          Json.text(args, "action"),
          Json.text(args, "target")
        );
        case "git_branch_apply" -> gitWorkspaces.branchApply(
          Json.text(args, "rootId"),
          Json.text(args, "action"),
          Json.text(args, "target"),
          Json.text(args, "ticket")
        );
        case "git_workspace_compare" -> gitWorkspaces.compare(
          Json.text(args, "rootId"),
          Json.text(args, "before"),
          Json.text(args, "after")
        );
        case "git_workspace_history" -> gitWorkspaces.history(Json.text(args, "rootId"));
        case "read_source_file" -> source.read(Json.text(args, "rootId"), Json.text(args, "id"));
        case "close_source_folder" -> {
          source.close();
          yield Json.M.nullNode();
        }
        case "prepare_client_certificate" -> {
          String password = e.clientCertificates.takePassword();
          yield e.clientCertificates.prepare(args, password == null ? "" : password);
        }
        case "install_client_certificate" -> {
          e.clientCertificates.install(Json.text(args, "id"), args.path("approved").asBoolean());
          yield Json.M.nullNode();
        }
        case "decline_client_certificate" -> {
          e.clientCertificates.decline();
          yield Json.M.nullNode();
        }
        case "remove_client_certificate" -> {
          e.clientCertificates.remove(Json.text(args, "requestId"));
          yield Json.M.nullNode();
        }
        case "session_cookie_summary" -> e.cookies.summary();
        case "clear_session_cookies" -> {
          e.cookies.clear();
          yield Json.M.nullNode();
        }
        case "import_response_cookies" -> {
          JsonNode r = args.path("request");
          Json.validateRequest(r);
          Json.require(Json.text(r, "protocol").equals("http"), "HTTP cookie import only");
          Engine.Run cookieRun = e.run(Json.text(args, "id"));
          JsonNode run = cookieRun.snapshot();
          Json.require(
            Json.text(run, "state").equals("complete") &&
              Json.text(run, "requestId").equals(Json.text(r, "id")),
            "Matching completed response required"
          );
          Json.require(
            Json.text(r, "url").equals(Json.text(args, "expectedUrl")),
            "Request URL changed"
          );
          Json.require(cookieRun.target != null, "Completed run destination missing");
          yield e.cookies.importResponse(cookieRun.target, run.path("headers"));
        }
        case "runner_contract_prepare" -> e.runnerContracts.prepare(args.path("requests"));
        case "runner_contract_approve" -> {
          e.runnerContracts.approve(Json.text(args, "ticket"), args.path("requests"));
          yield Json.M.nullNode();
        }
        case "runner_contract_before_send" -> {
          e.runnerContracts.before(Json.text(args, "ticket"), args.path("request"));
          yield Json.M.nullNode();
        }
        case "runner_contract_check" -> e.runnerContracts.check(
          Json.text(args, "ticket"),
          Json.text(args, "runId")
        );
        case "runner_contract_end" -> {
          e.runnerContracts.clear();
          yield Json.M.nullNode();
        }
        case "audit_saved_contract_runs" -> ContractAudit.audit(e, args);
        case "preview_folder_subtree" -> FolderVariables.subtree(
          e.store,
          Json.text(args, "source"),
          Json.text(args, "target"),
          Json.text(args, "operation")
        );
        case "export_folder_snapshot" -> FolderVariables.snapshot(e.store);
        case "preview_folder_snapshot" -> FolderVariables.previewSnapshot(
          e.store,
          args.path("snapshot")
        );
        case "import_folder_snapshot" -> {
          FolderVariables.importSnapshot(
            e.store,
            args.path("snapshot"),
            Json.text(args, "revision")
          );
          yield Json.M.nullNode();
        }
        case "preview_folder_merge" -> FolderVariables.previewMerge(e.store, args.path("records"));
        case "import_folder_merge" -> FolderVariables.importMerge(
          e.store,
          args.path("records"),
          Json.text(args, "revision")
        );
        case "load_folder_variables" -> FolderVariables.load(e.store, Json.text(args, "path"));
        case "effective_folder_variables" -> FolderVariables.effective(
          e.store,
          Json.text(args, "path")
        );
        case "save_folder_variables" -> {
          FolderVariables.save(e.store, Json.text(args, "path"), args.path("values"), false);
          yield Json.M.nullNode();
        }
        case "delete_folder_variables" -> {
          FolderVariables.save(e.store, Json.text(args, "path"), Json.arr(), true);
          yield Json.M.nullNode();
        }
        case "private_import_credential" -> {
          e.privateImport.setCredential(Json.text(args, "value"));
          yield Json.M.nullNode();
        }
        case "private_import_prepare" -> e.privateImport.prepare(args.path("source"));
        case "private_import_decline" -> {
          e.privateImport.decline();
          yield Json.M.nullNode();
        }
        case "workflow_library_list" -> WorkflowLibrary.list(e.store);
        case "workflow_library_load" -> WorkflowLibrary.load(
          e.store,
          Json.text(args, "id"),
          Json.text(args, "revision")
        );
        case "workflow_library_save" -> WorkflowLibrary.save(
          e.store,
          Json.text(args, "id"),
          Json.text(args, "revision"),
          args.path("scenario")
        );
        case "workflow_library_delete" -> WorkflowLibrary.delete(
          e.store,
          Json.text(args, "id"),
          Json.text(args, "revision")
        );
        case "workflow_validate" -> WorkflowScenario.bind(
          args.path("scenario"),
          args.path("workspace")
        );
        case "workflow_save" -> WorkflowScenario.save(e.store, args.path("scenario"));
        case "workflow_load" -> WorkflowScenario.load(e.store);
        case "workflow_prepare" -> e.workflow.prepare(
          args.path("scenario"),
          args.path("workspace")
        );
        case "workflow_start" -> e.workflow.start(
          Json.text(args, "ticket"),
          args.path("scenario"),
          args.path("workspace")
        );
        case "workflow_poll" -> e.workflow.snapshot();
        case "workflow_cancel" -> {
          e.workflow.cancel();
          yield Json.M.nullNode();
        }
        case "save_runner_plan" -> RunnerPlan.save(e.store, args.path("plan"));
        case "load_runner_plan" -> RunnerPlan.load(e.store);
        case "delete_runner_plan" -> {
          RunnerPlan.delete(e.store);
          yield Json.M.nullNode();
        }
        case "save_runner_selection" -> RunnerSelection.save(e.store, args.path("selection"));
        case "load_runner_selection" -> RunnerSelection.load(e.store);
        case "delete_runner_selection" -> {
          RunnerSelection.delete(e.store);
          yield Json.M.nullNode();
        }
        case "save_contract_association" -> ContractRecords.save(e.store, args);
        case "load_contract_association" -> ContractRecords.load(
          e.store,
          Json.text(args, "requestId")
        );
        case "delete_contract_association" -> {
          ContractRecords.delete(e.store, Json.text(args, "requestId"));
          yield Json.M.nullNode();
        }
        case "review_openapi_change_risks" -> OpenApiRisk.compare(
          Json.text(args, "before"),
          Json.text(args, "after")
        );
        case "diff_openapi_specs" -> OpenApiDiff.compare(
          Json.text(args, "before"),
          Json.text(args, "after")
        );
        case "openapi_operations" -> OpenApiContract.operations(Json.text(args, "text"));
        case "check_openapi_security" -> OpenApiSecurity.check(
          Json.text(args, "text"),
          Json.text(args, "path"),
          Json.text(args, "method"),
          args.path("request")
        );
        case "check_openapi_path" -> OpenApiPath.check(
          Json.text(args, "text"),
          Json.text(args, "path"),
          Json.text(args, "method"),
          args.path("request")
        );
        case "check_openapi_request" -> OpenApiRequest.check(
          Json.text(args, "text"),
          Json.text(args, "path"),
          Json.text(args, "method"),
          args.path("request")
        );
        case "check_openapi_headers" -> OpenApiHeaders.check(
          Json.text(args, "text"),
          Json.text(args, "path"),
          Json.text(args, "method"),
          e.run(Json.text(args, "id")).snapshot()
        );
        case "check_openapi_response" -> OpenApiContract.check(
          Json.text(args, "text"),
          Json.text(args, "path"),
          Json.text(args, "method"),
          e.run(Json.text(args, "id")).snapshot()
        );
        case "compare_retained_responses" -> ResponseCompare.compare(e, args);
        case "query_response" -> {
          JsonNode run = e.run(Json.text(args, "id")).snapshot();
          Json.require(
            !Set.of("running", "connecting").contains(Json.text(run, "state")),
            "Wait for a completed response"
          );
          yield ResponseQuery.inspect(
            Json.text(run, "body"),
            Json.text(args, "kind"),
            Json.text(args, "expression")
          );
        }
        case "poll_run" -> e.run(Json.text(args, "id")).snapshot();
        case "cancel_run" -> {
          e.run(Json.text(args, "id")).cancel("Cancelled by user");
          yield Json.M.nullNode();
        }
        case "clear_session" -> {
          e.workflow.cancel();
          Json.require(!e.tokenBusy.get(), "Wait for OAuth exchange before clearing session");
          Json.require(
            !e.mcp.busy.get() && !e.benchmark.busy.get(),
            "Wait for active MCP/benchmark call before clearing session"
          );
          e.mcp.clear();
          e.clear();
          yield Json.M.nullNode();
        }
        case "save_conversation_record" -> ConversationRecords.save(e.store, args.path("record"));
        case "list_conversation_records" -> ConversationRecords.list(e.store);
        case "read_conversation_record" -> ConversationRecords.read(e.store, Json.text(args, "id"));
        case "delete_conversation_record" -> {
          ConversationRecords.delete(e.store, Json.text(args, "id"));
          yield Json.M.nullNode();
        }
        case "poll_ai_stream" -> Json.obj()
          .put("streaming", e.assistant.streaming)
          .put("preview", e.assistant.streamPreview)
          .put("busy", e.assistant.busy.get());
        case "poll_model_review" -> e.assistant.review();
        case "approve_model_review" -> {
          e.assistant.approve(Json.text(args, "id"), args.path("approved").asBoolean());
          yield Json.M.nullNode();
        }
        case "cancel_agent" -> {
          e.assistant.cancel();
          yield Json.M.nullNode();
        }
        case "set_secret" -> {
          String key = Json.text(args, "key"),
            value = Json.text(args, "value");
          Json.require(key.length() <= 500 && value.length() <= 65536, "Secret too large");
          if (key.equals("clientcert:password")) {
            e.clientCertificates.password(value);
            yield Json.M.nullNode();
          }
          if (
            !(
              args.path("preserveIfEmpty").asBoolean() &&
              value.isEmpty() &&
              e.secrets.containsKey(key)
            )
          ) {
            e.secrets.put(key, value);
            if (key.endsWith(":auth")) {
              e.secrets.remove(key + "Expires");
              e.secrets.remove(key + "KeychainBinding");
            }
          }
          yield Json.M.nullNode();
        }
        case "runtime_status" -> Json.obj()
          .put("backend", "java")
          .put("javaVersion", System.getProperty("java.version"))
          .put("activeRequests", e.runs.values().stream().filter(Engine.Run::active).count())
          .put("assistantBusy", e.assistant.busy.get())
          .put("oauthBusy", e.tokenBusy.get())
          .put("secretsBusy", secretBusy);
        default -> throw new IllegalArgumentException("Unknown command");
      };
    }
    if (
      name.equals("save_encrypted_secrets") ||
      name.equals("unlock_encrypted_secrets") ||
      name.equals("keychain_auth")
    ) {
      try {
        if (name.equals("keychain_auth")) {
          Json.require(
            args.path("approved").asBoolean(),
            "Confirm this explicit OS-keychain action first"
          );
          OsKeychain.binding(args.path("request"));
          Json.require(
            Set.of("save", "load", "delete").contains(Json.text(args, "action")),
            "Unknown keychain action"
          );
          try (OsKeychain.Backend backend = OsKeychain.nativeBackend()) {
            return OsKeychain.perform(
              backend,
              e.store.root,
              e.secrets,
              args.path("request"),
              Json.text(args, "action")
            );
          } catch (Exception | LinkageError error) {
            throw new IllegalArgumentException(
              "OS-keychain operation did not complete. Check the OS unlock/permission prompt, credential size and keychain service. No plaintext file fallback or retry was used."
            );
          }
        }
        if (name.equals("save_encrypted_secrets")) return EncryptedSecrets.save(
          e.store,
          secretSnapshot,
          Json.text(args, "password")
        );
        Map<String, String> unlocked = EncryptedSecrets.load(e.store, Json.text(args, "password"));
        synchronized (this) {
          Json.require(
            engine == e && !e.closed && session.equals(token),
            "Project session ended during credential work"
          );
          e.secrets.putAll(unlocked);
        }
        return Json.obj()
          .put("count", unlocked.size())
          .put(
            "message",
            "Encrypted snapshot unlocked into this project session. Values are not returned to the interface."
          );
      } finally {
        synchronized (this) {
          secretBusy = false;
        }
      }
    }
    if (name.equals("inspect_graphql_schema")) return args.path("validate").asBoolean()
      ? GraphqlSchema.validate(Json.text(args, "text"))
      : GraphqlSchema.inspect(Json.text(args, "text"));
    if (name.equals("mqtt_sub_receive")) return e.subscription.receive(args);
    if (name.equals("pkce_complete")) return e.pkce.complete(args);
    if (name.equals("device_oauth_start")) return e.device.start(args);
    if (name.equals("device_oauth_poll")) return e.device.poll(args);
    if (name.equals("socketio_send")) return e.socketio.send(args);
    if (name.equals("grpc_reflect_send")) return e.grpc.reflection.send(args);
    if (name.equals("grpc_send")) return e.grpc.send(args);
    if (name.equals("mqtt_send")) return e.mqtt.send(args);
    if (name.equals("benchmark_run")) return e.benchmark.run(args);
    if (name.equals("mcp_send")) return e.mcp.send(args);
    if (name.equals("send_message")) {
      e.send(Json.text(args, "id"), Json.text(args, "message"));
      return Json.M.nullNode();
    }
    if (name.equals("oauth_client_credentials")) return OAuth.acquire(e, args);
    if (name.equals("private_import_fetch")) return privateDownload.fetch();
    if (name.equals("fetch_import")) return RemoteImport.fetch(
      Json.text(args, "url"),
      args.path("approved").asBoolean()
    );
    if (name.equals("ai_workbench_send")) return e.assistant.workbench(args.path("input"));
    return name.equals("ask_agent")
      ? e.assistant.ask(args.path("input"), true)
      : e.assistant.models(
          Json.text(args, "provider"),
          Json.text(args, "baseUrl"),
          args.path("allowRemote").asBoolean()
        );
  }

  synchronized boolean idle(String token) {
    Json.require(session != null && session.equals(token), "Stale project session");
    return (
      !engine.privateImport.busy.get() &&
      !engine.workflow.busy.get() &&
      engine.runs.values().stream().noneMatch(Engine.Run::active) &&
      !engine.assistant.busy.get() &&
      !engine.tokenBusy.get() &&
      !engine.mcp.busy.get() &&
      !engine.benchmark.busy.get() &&
      !engine.subscription.busy.get() &&
      !engine.mqtt.busy.get() &&
      !engine.grpc.busy.get() &&
      !engine.socketio.busy.get() &&
      !secretBusy
    );
  }

  public synchronized void close() {
    accounts.clear();
    if (engine != null) engine.close();
  }
}
