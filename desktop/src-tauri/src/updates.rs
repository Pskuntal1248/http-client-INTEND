//! Native-only signed updater. Configuration is embedded at build time, never supplied by a webpage.
use serde_json::{json, Value};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;
pub struct Updates {
    pub pending: Mutex<Option<Update>>,
    pub busy: Mutex<()>,
}
impl Default for Updates {
    fn default() -> Self {
        Self {
            pending: Mutex::new(None),
            busy: Mutex::new(()),
        }
    }
}
fn configuration() -> Result<(String, url::Url), String> {
    intend_core::validate_update_configuration(
        option_env!("INTEND_UPDATE_PUBLIC_KEY"),
        option_env!("INTEND_UPDATE_ENDPOINT"),
    )
}
pub async fn check(app: &tauri::AppHandle, state: &Updates) -> Result<Value, String> {
    let _guard = state
        .busy
        .try_lock()
        .map_err(|_| "An update operation is already running")?;
    *state.pending.lock().await = None;
    let (key, endpoint) = match configuration() {
        Ok(config) => config,
        Err(reason) => return Ok(json!({"configured":false,"message":reason})),
    };
    let updater = app
        .updater_builder()
        .pubkey(key)
        .endpoints(vec![endpoint])
        .map_err(|e| e.to_string())?
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    let result = if let Some(ref update) = update {
        json!({"configured":true,"available":true,"version":update.version,"notes":update.body,"message":"Update found. The installer signature will be verified before installation."})
    } else {
        json!({"configured":true,"available":false,"message":"No newer compatible version found."})
    };
    *state.pending.lock().await = update;
    Ok(result)
}
pub async fn install(state: &Updates, version: &str) -> Result<Value, String> {
    let _guard = state
        .busy
        .try_lock()
        .map_err(|_| "An update operation is already running")?;
    let mut pending = state.pending.lock().await;
    if pending.as_ref().map(|u| u.version.as_str()) != Some(version) {
        return Err("Update selection changed. Check again before installing.".into());
    }
    let update = pending
        .take()
        .ok_or("Check for an update before installing")?;
    drop(pending);
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    Ok(
        json!({"installed":true,"message":"Verified update installed. Close and reopen INTEND to use the new version. Some platforms restart during installation."}),
    )
}
