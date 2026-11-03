//! Local test/dev gateway. Never bundled with the desktop app. Loopback, explicit origin and random token only.
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::post,
    Json, Router,
};
use intend_core::*;
use serde_json::{json, Value};
use std::sync::Arc;
struct App {
    engine: Runtime,
    token: String,
}
async fn command(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Result<Json<Value>, (StatusCode, String)> {
    if headers.get("origin").and_then(|v| v.to_str().ok()) != Some("http://127.0.0.1:1420") {
        return Err((StatusCode::FORBIDDEN, "Origin rejected".into()));
    }
    if headers.get("authorization").and_then(|v| v.to_str().ok())
        != Some(&format!("Bearer {}", app.token))
    {
        return Err((StatusCode::UNAUTHORIZED, "Token rejected".into()));
    }
    let args = body.get("args").cloned().unwrap_or(json!({}));
    let result = app
        .engine
        .dispatch(
            body.get("command").and_then(Value::as_str).unwrap_or(""),
            args,
            body.get("sessionToken").and_then(Value::as_str),
        )
        .await;
    result.map(Json).map_err(|e| (StatusCode::BAD_REQUEST, e))
}
#[tokio::main]
async fn main() {
    let token = std::env::var("INTEND_DEV_TOKEN")
        .expect("Set INTEND_DEV_TOKEN to a random development-only token");
    if token.len() < 24 {
        panic!("Use at least 24 random characters")
    }
    let root = std::env::var("INTEND_DEV_DATA").expect(
        "Set an isolated INTEND_DEV_DATA directory; development never defaults to your real data",
    );
    let state = Arc::new(App {
        engine: Runtime::new(root.into()),
        token,
    });
    let cors = tower_http::cors::CorsLayer::new()
        .allow_origin(
            "http://127.0.0.1:1420"
                .parse::<axum::http::HeaderValue>()
                .unwrap(),
        )
        .allow_methods([axum::http::Method::POST])
        .allow_headers([
            axum::http::header::AUTHORIZATION,
            axum::http::header::CONTENT_TYPE,
        ]);
    let router = Router::new()
        .route("/command", post(command))
        .layer(axum::extract::DefaultBodyLimit::max(24 * 1024 * 1024))
        .layer(cors)
        .with_state(state);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:4319")
        .await
        .unwrap();
    axum::serve(listener, router).await.unwrap();
}
