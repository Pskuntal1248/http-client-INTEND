//! Native shell validation only. All business commands execute in the Java runtime.
pub fn validate_update_configuration(
    key: Option<&str>,
    endpoint: Option<&str>,
) -> Result<(String, url::Url), String> {
    let key=key.filter(|v|!v.trim().is_empty()).ok_or("Updates are not activated for this build. A publisher must configure a signing public key and release endpoint.")?;
    use base64::Engine as _;
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(key.trim())
        .map_err(|_| "Invalid updater public-key encoding")?;
    let text = std::str::from_utf8(&decoded).map_err(|_| "Invalid updater public key")?;
    if !text.starts_with("untrusted comment:")
        || text.lines().nth(1).map(|s| s.len() < 40).unwrap_or(true)
    {
        return Err("Invalid updater public key format".into());
    }
    let url = url::Url::parse(endpoint.ok_or("Missing release endpoint")?)
        .map_err(|_| "Invalid release endpoint")?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(
            "Updater endpoint must use HTTPS without credentials, query or fragment".into(),
        );
    }
    Ok((key.trim().into(), url))
}
