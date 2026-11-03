use super::*;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};
fn request(url: String) -> Request {
    Request {
        id: "one".into(),
        name: "Fixture".into(),
        collection: "Fixtures".into(),
        environment_id: String::new(),
        protocol: "http".into(),
        method: "GET".into(),
        url,
        headers: vec![],
        params: vec![],
        body: String::new(),
        variables: "{}".into(),
        auth: Auth {
            kind: "none".into(),
            ..Default::default()
        },
        assertions: vec![],
        captures: vec![],
        upload: None,
        notes: String::new(),
    }
}
fn env() -> Environment {
    Environment {
        id: "local".into(),
        name: "Local".into(),
        values: vec![],
    }
}
async fn fixture(
    body: &str,
    content_type: &str,
    status: u16,
) -> (String, tokio::task::JoinHandle<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    let body = body.to_string();
    let content_type = content_type.to_string();
    let job = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut bytes = vec![];
        let mut buf = [0u8; 8192];
        loop {
            let n = socket.read(&mut buf).await.unwrap();
            bytes.extend_from_slice(&buf[..n]);
            if n == 0 {
                break;
            }
            if let Some(index) = bytes.windows(4).position(|s| s == b"\r\n\r\n") {
                let header = String::from_utf8_lossy(&bytes[..index]);
                let length = header
                    .lines()
                    .find_map(|line| {
                        line.to_lowercase()
                            .strip_prefix("content-length:")
                            .and_then(|v| v.trim().parse::<usize>().ok())
                    })
                    .unwrap_or(0);
                if bytes.len() >= index + 4 + length {
                    break;
                }
            }
        }
        let response=format!("HTTP/1.1 {} Test\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",status,content_type,body.len(),body);
        socket.write_all(response.as_bytes()).await.unwrap();
        String::from_utf8_lossy(&bytes).into_owned()
    });
    (address, job)
}
async fn completed(engine: &Engine, id: &str) -> Run {
    for _ in 0..200 {
        let r = engine.poll(id).await.unwrap();
        if r.state != "running" && r.state != "connecting" {
            return r;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("run did not settle")
}
#[tokio::test]
async fn real_http_headers_body_and_assertions() {
    let (url, job) = fixture("{\"ok\":true}", "application/json", 200).await;
    let tmp = tempfile::tempdir().unwrap();
    let engine = Engine::new(tmp.path().into());
    let mut r = request(url);
    r.method = "POST".into();
    r.body = "{\"name\":\"INTEND\"}".into();
    r.assertions = vec![
        Assertion {
            target: "status".into(),
            operator: "equals".into(),
            expected: "200".into(),
        },
        Assertion {
            target: "/ok".into(),
            operator: "equals".into(),
            expected: "true".into(),
        },
    ];
    let id = engine.start(r, env()).await.unwrap();
    let run = completed(&engine, &id).await;
    assert_eq!(run.state, "complete");
    assert_eq!(run.status, 200);
    assert!(run.tests.iter().all(|t| t["passed"] == true));
    let sent = job.await.unwrap();
    assert!(sent
        .to_lowercase()
        .contains("content-type: application/json"));
    assert!(sent.contains("INTEND"));
    assert!(run.headers.iter().any(|p| p.key == "content-type"));
}
#[tokio::test]
async fn graphql_posts_valid_variables() {
    let (url, job) = fixture("{\"data\":{\"hello\":\"world\"}}", "application/json", 200).await;
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let mut r = request(url);
    r.protocol = "graphql".into();
    r.body = "query { hello }".into();
    r.variables = "{\"id\":1}".into();
    let id = e.start(r, env()).await.unwrap();
    assert_eq!(completed(&e, &id).await.status, 200);
    let sent = job.await.unwrap();
    assert!(sent.starts_with("POST"));
    assert!(sent.contains("query { hello }"));
    assert!(sent.contains("\"variables\":{\"id\":1}"));
}
#[tokio::test]
async fn sse_received_and_wrong_type_rejected() {
    for valid in [true, false] {
        let (url, job) = fixture(
            "data: hello\n\n",
            if valid {
                "text/event-stream"
            } else {
                "text/plain"
            },
            200,
        )
        .await;
        let tmp = tempfile::tempdir().unwrap();
        let e = Engine::new(tmp.path().into());
        let mut r = request(url);
        r.protocol = "sse".into();
        let id = e.start(r, env()).await.unwrap();
        let run = completed(&e, &id).await;
        assert_eq!(run.state, if valid { "complete" } else { "error" });
        if valid {
            assert!(run.events.join("").contains("data: hello"));
        }
        job.await.unwrap();
    }
}
#[tokio::test]
async fn no_write_retry_and_no_redirect_follow() {
    for status in [503, 302] {
        let (url, job) = fixture("not repeated", "text/plain", status).await;
        let tmp = tempfile::tempdir().unwrap();
        let e = Engine::new(tmp.path().into());
        let mut r = request(url);
        r.method = "POST".into();
        let id = e.start(r, env()).await.unwrap();
        assert_eq!(completed(&e, &id).await.status, status);
        job.await.unwrap();
    }
}
#[tokio::test]
async fn cancellation_while_waiting_for_server() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let job = tokio::spawn(async move {
        let (_s, _) = listener.accept().await.unwrap();
        tokio::time::sleep(Duration::from_secs(3)).await;
    });
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let id = e.start(request(url), env()).await.unwrap();
    tokio::time::sleep(Duration::from_millis(50)).await;
    e.cancel(&id).await.unwrap();
    assert_eq!(completed(&e, &id).await.state, "cancelled");
    job.abort();
}
#[tokio::test]
async fn workspace_restart_backup_and_secret_exclusion() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let mut w = Workspace::default();
    let mut r = request("http://localhost".into());
    r.auth.secret = "sensitive-one".into();
    r.headers.push(Pair {
        key: "Authorization".into(),
        value: "sensitive-two".into(),
        enabled: true,
        secret: false,
    });
    w.requests.push(r);
    w.environments[0].values.push(Pair {
        key: "TOKEN".into(),
        value: "sensitive-three".into(),
        enabled: true,
        secret: false,
    });
    e.save(w.clone()).await.unwrap();
    let stored = std::fs::read_to_string(tmp.path().join("workspace-v3.json")).unwrap();
    assert!(!stored.contains("sensitive-"));
    let restarted = Engine::new(tmp.path().into());
    assert_eq!(restarted.load().await.unwrap().requests.len(), 1);
    w.name = "Updated".into();
    e.save(w).await.unwrap();
    assert!(tmp.path().join("workspace-v3.previous.json").exists());
}
#[tokio::test]
async fn websocket_real_echo_and_disconnect() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}", listener.local_addr().unwrap());
    let job = tokio::spawn(async move {
        let (socket, _) = listener.accept().await.unwrap();
        let mut ws = tokio_tungstenite::accept_async(socket).await.unwrap();
        let message = ws.next().await.unwrap().unwrap();
        assert_eq!(message.to_text().unwrap(), "hello");
        ws.send(tokio_tungstenite::tungstenite::Message::Text(
            "echo:hello".into(),
        ))
        .await
        .unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;
    });
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let mut r = request(url);
    r.protocol = "websocket".into();
    let id = e.start(r, env()).await.unwrap();
    for _ in 0..100 {
        if e.poll(&id).await.unwrap().status == 101 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    e.send(&id, "hello".into()).await.unwrap();
    for _ in 0..100 {
        if e.poll(&id)
            .await
            .unwrap()
            .events
            .iter()
            .any(|x| x == "echo:hello")
        {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(e
        .poll(&id)
        .await
        .unwrap()
        .events
        .iter()
        .any(|x| x == "echo:hello"));
    e.cancel(&id).await.unwrap();
    assert_eq!(completed(&e, &id).await.state, "cancelled");
    job.abort();
}
#[test]
fn redacted_context_never_contains_auth_or_query_values() {
    let mut r = request("https://user:pass@example.com/path?x=private".into());
    r.auth.secret = "auth-private".into();
    r.body = "{\"password\":\"body-private\",\"name\":\"public\"}".into();
    let data = request_context(&r, true).to_string();
    for value in ["user:pass", "x=private", "auth-private", "body-private"] {
        assert!(!data.contains(value));
    }
    assert!(data.contains("public"));
}
#[test]
fn endpoints_and_interpolation_reject_unsafe_inputs() {
    assert!(valid_url("file:///etc/passwd", false).is_err());
    assert!(valid_url("http://user:password@localhost", false).is_err());
    assert!(interpolate("{{MISSING}}", &HashMap::new()).is_err());
}
#[tokio::test]
async fn legacy_import_does_not_mutate_originals() {
    let tmp = tempfile::tempdir().unwrap();
    let source = r#"[{"name":"Old request","method":"GET","url":"http://localhost","body":"","auth":"BEARER_TOKEN","env":"DEV","params":{}}]"#;
    std::fs::write(tmp.path().join("saved-requests.json"), source).unwrap();
    let e = Engine::new(tmp.path().into());
    let preview = e.legacy_preview().await.unwrap();
    assert_eq!(preview["requests"].as_array().unwrap().len(), 1);
    assert_eq!(
        std::fs::read_to_string(tmp.path().join("saved-requests.json")).unwrap(),
        source
    );
    assert!(!tmp.path().join("workspace-v3.json").exists());
}
#[tokio::test]
async fn agent_tool_loop_inspects_redacted_data_and_prepares_only() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let job = tokio::spawn(async move {
        let mut requests = vec![];
        for turn in 0..2 {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut bytes = vec![];
            let mut buf = [0u8; 8192];
            loop {
                let n = socket.read(&mut buf).await.unwrap();
                bytes.extend_from_slice(&buf[..n]);
                if n == 0 {
                    break;
                }
                if let Some(index) = bytes.windows(4).position(|s| s == b"\r\n\r\n") {
                    let header = String::from_utf8_lossy(&bytes[..index]);
                    let len = header
                        .lines()
                        .find_map(|line| {
                            line.to_lowercase()
                                .strip_prefix("content-length:")
                                .and_then(|v| v.trim().parse::<usize>().ok())
                        })
                        .unwrap_or(0);
                    if bytes.len() >= index + 4 + len {
                        break;
                    }
                }
            }
            requests.push(String::from_utf8_lossy(&bytes).into_owned());
            let msg = if turn == 0 {
                json!({"role":"assistant","content":null,"tool_calls":[{"id":"inspect","type":"function","function":{"name":"inspect_request","arguments":"{}"}},{"id":"lint","type":"function","function":{"name":"lint_request","arguments":"{}"}},{"id":"patch","type":"function","function":{"name":"propose_request_patch","arguments":"{\"method\":\"POST\",\"notes\":\"Review content type\"}"}}]})
            } else {
                json!({"role":"assistant","content":"Fixture-only: inspect the proposed change. No request executed."})
            };
            let body = json!({"choices":[{"message":msg}]}).to_string();
            socket.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",body.len(),body).as_bytes()).await.unwrap();
        }
        requests
    });
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let mut r = request("https://api.example.com/path?token=hidden-query".into());
    r.auth.secret = "hidden-auth".into();
    r.body = "{\"password\":\"hidden-body\",\"name\":\"public\"}".into();
    let output = e
        .agent(AgentInput {
            base_url: base,
            model: "fixture-not-a-real-model".into(),
            prompt: "Inspect and propose".into(),
            request: r.clone(),
            response: None,
            include_body: true,
            include_response: false,
            allow_remote: false,
        })
        .await
        .unwrap();
    assert_eq!(output.model_calls, 2);
    assert_eq!(output.steps.len(), 3);
    assert_eq!(output.proposal.unwrap()["method"], "POST");
    assert_eq!(r.method, "GET");
    assert!(e.active.lock().await.is_empty());
    assert!(!tmp.path().join("workspace-v3.json").exists());
    let sent = job.await.unwrap().join("\n");
    for secret in ["hidden-query", "hidden-auth", "hidden-body"] {
        assert!(!sent.contains(secret));
    }
    assert!(sent.contains("public"));
}
#[tokio::test]
async fn agent_remote_disclosure_requires_approval_before_connect() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let input = AgentInput {
        base_url: "https://api.example.com/v1".into(),
        model: "model".into(),
        prompt: "Explain".into(),
        request: request("http://localhost".into()),
        response: None,
        include_body: false,
        include_response: false,
        allow_remote: false,
    };
    assert!(e
        .agent(input)
        .await
        .unwrap_err()
        .contains("explicit disclosure"));
}
#[tokio::test]
async fn captures_chain_without_disk_persistence() {
    let (url, job) = fixture("{\"id\":\"captured-id\"}", "application/json", 200).await;
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let mut r = request(url);
    r.captures.push(Pair {
        key: "PROJECT_ID".into(),
        value: "/id".into(),
        enabled: true,
        secret: false,
    });
    let id = e.start(r, env()).await.unwrap();
    assert_eq!(completed(&e, &id).await.state, "complete");
    job.await.unwrap();
    let (url, job) = fixture("ok", "text/plain", 200).await;
    let id = e
        .start(request(format!("{}/{{{{PROJECT_ID}}}}", url)), env())
        .await
        .unwrap();
    assert_eq!(completed(&e, &id).await.status, 200);
    assert!(job.await.unwrap().contains("GET /captured-id"));
    assert!(!tmp.path().join("workspace-v3.json").exists());
}
#[tokio::test]
async fn multipart_sends_reviewed_bytes_not_local_paths() {
    use base64::Engine as _;
    let (url, job) = fixture("ok", "text/plain", 200).await;
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let mut r = request(url);
    r.method = "POST".into();
    r.body = "{\"label\":\"fixture\"}".into();
    r.upload = Some(Upload {
        name: "fixture.txt".into(),
        mime: "text/plain".into(),
        data: base64::engine::general_purpose::STANDARD.encode(b"reviewed file bytes"),
    });
    let id = e.start(r, env()).await.unwrap();
    assert_eq!(completed(&e, &id).await.status, 200);
    let sent = job.await.unwrap();
    assert!(sent.contains("multipart/form-data; boundary="));
    assert!(sent.contains("reviewed file bytes"));
    assert!(sent.contains("fixture.txt"));
}
#[tokio::test]
async fn malformed_and_corrupt_workspace_do_not_get_overwritten() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    std::fs::write(tmp.path().join("workspace-v3.json"), "{invalid").unwrap();
    assert!(e.load().await.is_err());
    assert_eq!(
        std::fs::read_to_string(tmp.path().join("workspace-v3.json")).unwrap(),
        "{invalid"
    );
    let mut w = Workspace::default();
    w.version = 99;
    assert!(e.save(w).await.is_err());
    assert_eq!(
        std::fs::read_to_string(tmp.path().join("workspace-v3.json")).unwrap(),
        "{invalid"
    );
}
#[tokio::test]
async fn agent_cancellation_stops_inflight_provider_call() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let connected = Arc::new(Notify::new());
    let signal = connected.clone();
    let server = tokio::spawn(async move {
        let (_socket, _) = listener.accept().await.unwrap();
        signal.notify_one();
        tokio::time::sleep(Duration::from_secs(10)).await;
    });
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let worker = e.clone();
    let job = tokio::spawn(async move {
        worker
            .agent(AgentInput {
                base_url: base,
                model: "fixture".into(),
                prompt: "Explain".into(),
                request: request("http://localhost".into()),
                response: None,
                include_body: false,
                include_response: false,
                allow_remote: false,
            })
            .await
    });
    connected.notified().await;
    e.cancel_agent();
    let result = tokio::time::timeout(Duration::from_secs(1), job)
        .await
        .unwrap()
        .unwrap();
    assert!(result.unwrap_err().contains("cancelled"));
    server.abort();
}
#[tokio::test]
async fn oversized_response_stops_at_preview_limit() {
    let body = "x".repeat(PREVIEW + 1);
    let (url, job) = fixture(&body, "text/plain", 200).await;
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let id = e.start(request(url), env()).await.unwrap();
    let run = completed(&e, &id).await;
    assert_eq!(run.state, "error");
    assert!(run.error.contains("preview limit"));
    let _ = job.await;
}
#[test]
fn templated_url_secrets_fail_closed_in_agent_context() {
    for url in [
        "{{BASE_URL}}/path?token=actual-secret",
        "https://{{HOST}}/path?secret=actual-secret",
        "not a URL?x=actual-secret",
    ] {
        let r = request(url.into());
        assert!(!request_context(&r, false)
            .to_string()
            .contains("actual-secret"));
    }
}
#[tokio::test]
async fn duplicate_active_request_is_rejected() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let r = request(url);
    let id = e.start(r.clone(), env()).await.unwrap();
    assert!(e
        .start(r, env())
        .await
        .unwrap_err()
        .contains("already has an active"));
    e.cancel(&id).await.unwrap();
    assert_eq!(completed(&e, &id).await.state, "cancelled");
}
#[tokio::test]
async fn disabled_environment_variables_are_not_resolved() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let mut environment = env();
    environment.values.push(Pair {
        key: "HOST".into(),
        value: "http://127.0.0.1:1".into(),
        enabled: false,
        secret: false,
    });
    let id = e
        .start(request("{{HOST}}/private".into()), environment)
        .await
        .unwrap();
    let run = completed(&e, &id).await;
    assert_eq!(run.state, "error");
    assert!(run.error.contains("Unresolved variable"));
}
#[tokio::test]
async fn oversized_save_leaves_primary_and_backup_unchanged() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    e.save(Workspace::default()).await.unwrap();
    let before = std::fs::read(tmp.path().join("workspace-v3.json")).unwrap();
    let mut w = Workspace::default();
    for i in 0..12 {
        let mut r = request("http://localhost".into());
        r.id = i.to_string();
        r.body = "x".repeat(PREVIEW - 100);
        w.requests.push(r);
    }
    assert!(e.save(w).await.unwrap_err().contains("20 MB"));
    assert_eq!(
        std::fs::read(tmp.path().join("workspace-v3.json")).unwrap(),
        before
    );
    assert!(!tmp.path().join("workspace-v3.previous.json").exists());
}
#[tokio::test]
async fn missing_primary_with_backup_blocks_save() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    std::fs::write(
        tmp.path().join("workspace-v3.previous.json"),
        serde_json::to_string(&Workspace::default()).unwrap(),
    )
    .unwrap();
    assert!(e
        .save(Workspace::default())
        .await
        .unwrap_err()
        .contains("backup exists"));
    assert!(!tmp.path().join("workspace-v3.json").exists());
}
#[tokio::test]
async fn history_only_legacy_preview_has_unique_complete_environment_mapping() {
    let tmp = tempfile::tempdir().unwrap();
    std::fs::write(
        tmp.path().join("history.json"),
        r#"[{"method":"GET","url":"{{BASE_URL}}/history","body":"","timestamp":"old"}]"#,
    )
    .unwrap();
    let e = Engine::new(tmp.path().into());
    let preview = e.legacy_preview().await.unwrap();
    let selected = preview["requests"][0]["environment_id"]
        .as_str()
        .or(preview["requests"][0]["environmentId"].as_str())
        .unwrap();
    assert!(preview["environments"]
        .as_array()
        .unwrap()
        .iter()
        .any(|env| env["id"] == selected));
    let next = e.legacy_preview().await.unwrap();
    assert_ne!(
        preview["environments"][0]["id"],
        next["environments"][0]["id"]
    );
}
#[tokio::test]
async fn projects_are_separate_and_ids_cannot_escape_root() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    let first = e
        .create_project("Payments".into(), "Sandbox".into())
        .await
        .unwrap();
    let second = e
        .create_project("Catalog".into(), "Product APIs".into())
        .await
        .unwrap();
    let a = e.project_engine(&first.id).unwrap();
    let b = e.project_engine(&second.id).unwrap();
    let mut w = a.load().await.unwrap();
    w.requests.push(request("http://localhost/payments".into()));
    a.save(w).await.unwrap();
    assert_eq!(a.load().await.unwrap().requests.len(), 1);
    assert!(b.load().await.unwrap().requests.is_empty());
    assert!(e.project_engine("../../escape").is_err());
    assert_eq!(e.list_projects().await.unwrap().len(), 3);
    e.rename_project(first.id.clone(), "Payments v2".into(), "Renamed".into())
        .await
        .unwrap();
    assert_eq!(
        e.project_engine(&first.id)
            .unwrap()
            .load()
            .await
            .unwrap()
            .name,
        "Payments v2"
    );
}
#[tokio::test]
async fn switching_session_clears_captures_and_auth() {
    let tmp = tempfile::tempdir().unwrap();
    let e = Engine::new(tmp.path().into());
    e.set_secret("capture:ID".into(), "old-project".into())
        .await
        .unwrap();
    e.set_secret("ai:provider".into(), "provider-key".into())
        .await
        .unwrap();
    e.clear_session().await;
    assert!(e.secrets.lock().await.is_empty());
}

#[tokio::test]
async fn runtime_rotates_sessions_and_rejects_stale_commands() {
    let dir = tempfile::tempdir().unwrap();
    let rt = Runtime::new(dir.path().into());
    let opened = rt
        .dispatch("load_workspace", json!({}), None)
        .await
        .unwrap();
    let old = opened["sessionToken"].as_str().unwrap();
    rt.dispatch(
        "set_secret",
        json!({"key":"capture:PRIVATE","value":"old-project"}),
        Some(old),
    )
    .await
    .unwrap();
    let project = rt
        .dispatch(
            "create_project",
            json!({"name":"B","description":"isolation"}),
            None,
        )
        .await
        .unwrap();
    let opened_b = rt
        .dispatch("load_workspace", json!({"projectId":project["id"]}), None)
        .await
        .unwrap();
    let new = opened_b["sessionToken"].as_str().unwrap();
    assert_ne!(old, new);
    for (name, args) in [
        (
            "set_secret",
            json!({"key":"capture:PRIVATE","value":"late"}),
        ),
        ("start_request", json!({})),
        ("save_workspace", json!({})),
        ("poll_run", json!({"id":"old"})),
        ("ask_agent", json!({})),
        ("clear_session", json!({})),
    ] {
        assert!(rt
            .dispatch(name, args, Some(old))
            .await
            .unwrap_err()
            .contains("Stale project session"));
    }
    let guard = rt.session.lock().await;
    let (_, engine) = guard.as_ref().unwrap();
    assert!(engine.secrets.lock().await.is_empty());
    assert!(engine.active.lock().await.is_empty());
}

#[tokio::test]
async fn rotated_runtime_cannot_receive_old_job_captures() {
    let dir = tempfile::tempdir().unwrap();
    let rt = Runtime::new(dir.path().into());
    rt.dispatch("load_workspace", json!({}), None)
        .await
        .unwrap();
    let old = {
        let guard = rt.session.lock().await;
        guard.as_ref().unwrap().1.clone()
    };
    rt.dispatch("load_workspace", json!({}), None)
        .await
        .unwrap();
    // Simulate an old cancelled job that was already about to publish a capture.
    old.secrets
        .lock()
        .await
        .insert("capture:LATE".into(), "private-A".into());
    let guard = rt.session.lock().await;
    let (_, current) = guard.as_ref().unwrap();
    assert!(!Arc::ptr_eq(&old.secrets, &current.secrets));
    assert!(current.secrets.lock().await.is_empty());
    assert!(!Arc::ptr_eq(&old.active, &current.active));
}

#[test]
fn update_configuration_is_disabled_without_key_and_requires_https() {
    use base64::Engine as _;
    assert!(validate_update_configuration(None, None).is_err());
    let key=base64::engine::general_purpose::STANDARD.encode("untrusted comment: test public key\nRWQabcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890\n");
    assert!(
        validate_update_configuration(Some(&key), Some("http://example.com/latest.json")).is_err()
    );
    assert!(validate_update_configuration(
        Some(&key),
        Some("https://user:pass@example.com/latest.json")
    )
    .is_err());
    assert!(validate_update_configuration(
        Some("placeholder"),
        Some("https://example.com/latest.json")
    )
    .is_err());
    assert!(
        validate_update_configuration(Some(&key), Some("https://example.com/latest.json")).is_ok()
    );
}

#[tokio::test]
async fn update_install_gate_requires_current_idle_session_and_freezes_commands() {
    let dir = tempfile::tempdir().unwrap();
    let rt = Arc::new(Runtime::new(dir.path().into()));
    let loaded = rt
        .dispatch("load_workspace", json!({}), None)
        .await
        .unwrap();
    let token = loaded["sessionToken"].as_str().unwrap().to_string();
    assert!(rt
        .with_idle_session(Some("stale"), async { Ok(()) })
        .await
        .is_err());
    let engine = {
        let guard = rt.session.lock().await;
        guard.as_ref().unwrap().1.clone()
    };
    let agent = engine.agent_lock.lock().await;
    assert!(rt
        .with_idle_session(Some(&token), async { Ok(()) })
        .await
        .unwrap_err()
        .contains("investigation"));
    drop(agent);
    let save = engine.save_lock.lock().await;
    assert!(rt
        .with_idle_session(Some(&token), async { Ok(()) })
        .await
        .unwrap_err()
        .contains("save"));
    drop(save);
    let (url, job) = fixture("ok", "text/plain", 200).await;
    let id = engine.start(request(url), env()).await.unwrap();
    assert!(rt
        .with_idle_session(Some(&token), async { Ok(()) })
        .await
        .unwrap_err()
        .contains("active"));
    let _ = completed(&engine, &id).await;
    job.await.unwrap();
    let frozen = rt.clone();
    let t = token.clone();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let (release, wait) = tokio::sync::oneshot::channel();
    let install = tokio::spawn(async move {
        frozen
            .with_idle_session(Some(&t), async {
                tx.send(()).unwrap();
                wait.await.unwrap();
                Ok(())
            })
            .await
    });
    rx.await.unwrap();
    let command = rt.clone();
    let t = token.clone();
    let pending = tokio::spawn(async move {
        command
            .dispatch("set_secret", json!({"key":"x","value":"y"}), Some(&t))
            .await
    });
    tokio::time::sleep(Duration::from_millis(30)).await;
    assert!(!pending.is_finished());
    release.send(()).unwrap();
    install.await.unwrap().unwrap();
    pending.await.unwrap().unwrap();
}
