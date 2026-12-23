#[path = "../src/java_bridge.rs"]
mod java_bridge;
use java_bridge::JavaBridge;
use serde_json::json;
#[tokio::test]
async fn java_child_roundtrip_and_session_guard() {
    let jar = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../java-backend/target/intend-runtime.jar");
    let java = std::env::var_os("JAVA_HOME")
        .map(|p| std::path::PathBuf::from(p).join("bin/java"))
        .unwrap_or_else(|| "java".into());
    let root = tempfile::tempdir().unwrap();
    let b = JavaBridge::new(jar, java, root.path().into());
    let opened = b.dispatch("load_workspace", json!({}), None).await.unwrap();
    let token = opened["sessionToken"].as_str().unwrap();
    assert_eq!(opened["workspace"]["version"], 1);
    let status = b
        .dispatch("runtime_status", json!({}), Some(token))
        .await
        .unwrap();
    assert_eq!(status["backend"], "java");
    assert!(b
        .dispatch(
            "set_secret",
            json!({"key":"x","value":"fixture"}),
            Some("old")
        )
        .await
        .is_err());
    b.dispatch(
        "save_workspace",
        json!({"workspace":opened["workspace"]}),
        Some(token),
    )
    .await
    .unwrap();
    assert!(root.path().join("workspace-v3.json").exists());
}
#[tokio::test]
async fn escaped_import_response_rejects_without_wedging_bridge() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let peer = std::thread::spawn(move || {
        let (mut socket, _) = listener.accept().unwrap();
        let mut buffer = [0u8; 2048];
        let _ = socket.read(&mut buffer);
        let body = vec![1u8; 6 * 1024 * 1024];
        write!(
            socket,
            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        )
        .unwrap();
        socket.write_all(&body).unwrap();
    });
    let jar = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../java-backend/target/intend-runtime.jar");
    let java = std::env::var_os("JAVA_HOME")
        .map(|p| std::path::PathBuf::from(p).join("bin/java"))
        .unwrap_or_else(|| "java".into());
    let root = tempfile::tempdir().unwrap();
    let b = JavaBridge::new(jar, java, root.path().into());
    let opened = b.dispatch("load_workspace", json!({}), None).await.unwrap();
    let token = opened["sessionToken"].as_str().unwrap();
    let failure = b
        .dispatch(
            "fetch_import",
            json!({"url":format!("http://127.0.0.1:{port}/"),"approved":true}),
            Some(token),
        )
        .await
        .unwrap_err();
    assert!(failure.contains("30 MB"));
    let status = b
        .dispatch("runtime_status", json!({}), Some(token))
        .await
        .unwrap();
    assert_eq!(status["backend"], "java");
    peer.join().unwrap();
}
#[cfg(unix)]
#[tokio::test]
async fn malformed_transport_marks_future_commands_disconnected() {
    use std::os::unix::fs::PermissionsExt;
    let root = tempfile::tempdir().unwrap();
    let jar = root.path().join("exists.jar");
    std::fs::write(&jar, "").unwrap();
    let fake = root.path().join("fake-java");
    std::fs::write(
        &fake,
        "#!/bin/sh\nread line\nprintf 'bad-frame\\n'\nexec sleep 10\n",
    )
    .unwrap();
    std::fs::set_permissions(&fake, std::fs::Permissions::from_mode(0o700)).unwrap();
    let b = JavaBridge::new(jar, fake, root.path().into());
    let first = tokio::time::timeout(
        std::time::Duration::from_secs(2),
        b.dispatch("load_workspace", json!({}), None),
    )
    .await
    .unwrap()
    .unwrap_err();
    assert!(first.contains("disconnected"));
    let next = tokio::time::timeout(
        std::time::Duration::from_secs(2),
        b.dispatch("runtime_status", json!({}), None),
    )
    .await
    .unwrap()
    .unwrap_err();
    assert!(next.contains("transport disconnected"));
}
