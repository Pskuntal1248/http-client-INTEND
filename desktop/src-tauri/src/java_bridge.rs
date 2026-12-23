//! Shell transport only. Java owns workspace, network, session and assistant behavior.
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tokio::sync::oneshot;
type Reply = Result<Value, String>;
struct Process {
    child: Child,
    input: ChildStdin,
}
pub struct JavaBridge {
    healthy: Arc<AtomicBool>,
    process: Mutex<Option<Process>>,
    pending: Arc<Mutex<HashMap<u64, oneshot::Sender<Reply>>>>,
    next: AtomicU64,
    jar: PathBuf,
    java: PathBuf,
    root: PathBuf,
}
impl JavaBridge {
    pub fn new(jar: PathBuf, java: PathBuf, root: PathBuf) -> Self {
        Self {
            healthy: Arc::new(AtomicBool::new(true)),
            process: Mutex::new(None),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next: AtomicU64::new(1),
            jar,
            java,
            root,
        }
    }
    fn ensure(&self) -> Result<(), String> {
        if !self.healthy.load(Ordering::SeqCst) {
            return Err("Java runtime transport disconnected. Restart INTEND; no command was retried. Session secrets were not recovered.".into());
        }
        let mut process = self
            .process
            .lock()
            .map_err(|_| "Runtime lock unavailable")?;
        if let Some(p) = process.as_mut() {
            if p.child
                .try_wait()
                .map_err(|_| "Could not inspect Java runtime")?
                .is_none()
            {
                return Ok(());
            }
            return Err("Java runtime stopped. Restart INTEND before continuing; session state was not recovered.".into());
        }
        if !self.jar.is_file() {
            return Err("Java runtime is missing. Build it with npm run backend:build before starting INTEND.".into());
        }
        let mut child=Command::new(&self.java).arg("-jar").arg(&self.jar).env("INTEND_DATA",&self.root).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit()).spawn().map_err(|_|"Java 17+ runtime could not start. Install JDK 17 and set JAVA_HOME, or use a packaged build with its bundled runtime.".to_string())?;
        let input = child.stdin.take().ok_or("Runtime input unavailable")?;
        let output = child.stdout.take().ok_or("Runtime output unavailable")?;
        let pending = self.pending.clone();
        let healthy = self.healthy.clone();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(output);
            loop {
                let mut frame = Vec::new();
                match reader
                    .by_ref()
                    .take(32 * 1024 * 1024 + 1)
                    .read_until(b'\n', &mut frame)
                {
                    Ok(0) => break,
                    Ok(_) => {}
                    Err(_) => break,
                }
                if frame.len() > 32 * 1024 * 1024 || frame.last() != Some(&b'\n') {
                    break;
                }
                let Ok(value) = serde_json::from_slice::<Value>(&frame) else {
                    break;
                };
                let Some(id) = value["id"].as_u64() else {
                    break;
                };
                if let Ok(mut map) = pending.lock() {
                    if let Some(tx) = map.remove(&id) {
                        let reply = if value["ok"] == true {
                            Ok(value["value"].clone())
                        } else {
                            Err(value["error"]
                                .as_str()
                                .unwrap_or("Java command failed")
                                .to_string())
                        };
                        let _ = tx.send(reply);
                    }
                }
            }
            healthy.store(false, Ordering::SeqCst);
            if let Ok(mut map) = pending.lock() {
                for (_, tx) in map.drain() {
                    let _ = tx.send(Err(
                        "Java runtime disconnected. Restart INTEND; no command was retried.".into(),
                    ));
                }
            }
        });
        *process = Some(Process { child, input });
        Ok(())
    }
    pub async fn dispatch(&self, name: &str, args: Value, session_token: Option<&str>) -> Reply {
        self.ensure()?;
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();
        self.pending
            .lock()
            .map_err(|_| "Command lock unavailable")?
            .insert(id, tx);
        let mut bytes = serde_json::to_vec(
            &json!({"id":id,"command":name,"args":args,"sessionToken":session_token}),
        )
        .map_err(|_| "Command encoding failed")?;
        if bytes.len() > 24 * 1024 * 1024 {
            self.pending
                .lock()
                .map_err(|_| "Command lock unavailable")?
                .remove(&id);
            return Err("Command exceeds 24 MB".into());
        }
        bytes.push(b'\n');
        if !self.healthy.load(Ordering::SeqCst) {
            self.pending
                .lock()
                .map_err(|_| "Command lock unavailable")?
                .remove(&id);
            return Err(
                "Java runtime transport disconnected. Restart INTEND; no command was retried."
                    .into(),
            );
        }
        let sent = self
            .process
            .lock()
            .map_err(|_| "Runtime lock unavailable")?
            .as_mut()
            .ok_or("Runtime unavailable")?
            .input
            .write_all(&bytes);
        if sent.is_err() {
            self.pending
                .lock()
                .map_err(|_| "Command lock unavailable")?
                .remove(&id);
            return Err("Java runtime write failed. Command was not retried.".into());
        }
        match tokio::time::timeout(std::time::Duration::from_secs(240), rx).await {
            Ok(Ok(reply)) => reply,
            _ => {
                self.pending
                    .lock()
                    .map_err(|_| "Command lock unavailable")?
                    .remove(&id);
                Err("Java command did not return. It may have taken effect; inspect state before retrying.".into())
            }
        }
    }
}
impl Drop for JavaBridge {
    fn drop(&mut self) {
        if let Ok(mut process) = self.process.lock() {
            if let Some(p) = process.as_mut() {
                let _ = p.child.kill();
                let _ = p.child.wait();
            }
        }
    }
}
