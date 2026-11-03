use intend_core::Runtime;
mod updates;
use tauri::State;
#[tauri::command]
async fn dispatch(
    app: tauri::AppHandle,
    updates: State<'_, updates::Updates>,
    runtime: State<'_, Runtime>,
    name: String,
    args: serde_json::Value,
    session_token: Option<String>,
) -> Result<serde_json::Value, String> {
    if name == "check_update" {
        runtime.validate_session(session_token.as_deref()).await?;
        return updates::check(&app, &updates).await;
    }
    if name == "install_update" {
        return runtime
            .with_idle_session(
                session_token.as_deref(),
                updates::install(
                    &updates,
                    args.get("version")
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or(""),
                ),
            )
            .await;
    }
    runtime
        .dispatch(&name, args, session_token.as_deref())
        .await
}
fn main() {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .expect("Home directory is unavailable");
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Updates::default())
        .manage(Runtime::new(std::path::PathBuf::from(home).join(".intend")))
        .invoke_handler(tauri::generate_handler![dispatch])
        .run(tauri::generate_context!())
        .expect("INTEND desktop failed to start");
}
