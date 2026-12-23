mod java_bridge;
mod updates;
use java_bridge::JavaBridge;
use tauri::{Manager, State};
#[tauri::command]
async fn dispatch(
    app: tauri::AppHandle,
    updates: State<'_, updates::Updates>,
    runtime: State<'_, JavaBridge>,
    name: String,
    args: serde_json::Value,
    session_token: Option<String>,
) -> Result<serde_json::Value, String> {
    if name == "check_update" {
        runtime
            .dispatch(
                "runtime_status",
                serde_json::json!({}),
                session_token.as_deref(),
            )
            .await?;
        return updates::check(&app, &updates).await;
    }
    if name == "install_update" {
        let ticket = runtime
            .dispatch(
                "begin_update",
                serde_json::json!({}),
                session_token.as_deref(),
            )
            .await?;
        let result = updates::install(
            &updates,
            args.get("version")
                .and_then(serde_json::Value::as_str)
                .unwrap_or(""),
        )
        .await;
        let _ = runtime
            .dispatch(
                "end_update",
                serde_json::json!({"updateTicket":ticket["updateTicket"]}),
                session_token.as_deref(),
            )
            .await;
        return result;
    }
    runtime
        .dispatch(&name, args, session_token.as_deref())
        .await
}
fn main() {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .expect("Home directory unavailable");
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Updates::default())
        .setup(move |app| {
            let (jar, java) = if cfg!(debug_assertions) {
                let jar = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .join("../java-backend/target/intend-runtime.jar");
                let java = std::env::var_os("JAVA_HOME")
                    .map(|p| {
                        std::path::PathBuf::from(p)
                            .join("bin")
                            .join(if cfg!(windows) { "java.exe" } else { "java" })
                    })
                    .unwrap_or_else(|| "java".into());
                (jar, java)
            } else {
                let resources = app.path().resource_dir()?.join("java");
                (
                    resources.join("intend-runtime.jar"),
                    resources.join("runtime/bin").join(if cfg!(windows) {
                        "java.exe"
                    } else {
                        "java"
                    }),
                )
            };
            app.manage(JavaBridge::new(
                jar,
                java,
                std::path::PathBuf::from(&home).join(".intend"),
            ));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![dispatch])
        .run(tauri::generate_context!())
        .expect("INTEND desktop failed to start");
}
