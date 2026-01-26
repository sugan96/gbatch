use futures_util::StreamExt;
use lazy_static::lazy_static;
use log::{error, info};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Instant;
use tauri::Emitter;
use thiserror::Error;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::RwLock;

const RCLONE_VERSION: &str = "v1.69.0";

#[derive(Error, Debug)]
pub enum RcloneError {
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Zip extraction error: {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("App data directory not found")]
    AppDataNotFound,
    #[error("Unsupported platform: {0}")]
    UnsupportedPlatform(String),
    #[error("Rclone not installed")]
    RcloneNotInstalled,
    #[error("Rclone execution failed: {0}")]
    ExecutionFailed(String),
}

impl Serialize for RcloneError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RcloneStatus {
    pub installed: bool,
    pub path: Option<String>,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadProgress {
    pub downloaded: u64,
    pub total: Option<u64>,
    pub percentage: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RcloneOutput {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveFile {
    #[serde(rename = "Path")]
    pub path: String,
    #[serde(rename = "Name")]
    pub name: String,
    #[serde(rename = "Size")]
    pub size: i64,
    #[serde(rename = "MimeType")]
    pub mime_type: String,
    #[serde(rename = "ModTime")]
    pub mod_time: String,
    #[serde(rename = "IsDir")]
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteInfo {
    pub name: String,
    pub remote_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedDrive {
    pub id: String,
    pub name: String,
}

// ============================================================================
// Download Feature Types
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadRequest {
    pub id: String,
    pub source_remote: String,
    pub source_path: String,
    pub destination_path: String,
    pub is_dir: bool,
    pub drive_type: String,
    pub shared_drive_id: Option<String>,
    pub total_size: u64, // Known size from file listing
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadSettings {
    pub skip_existing: bool,
    pub verify_after_download: bool,
    pub bandwidth_limit: Option<String>,
    pub retry_count: u32,
    pub retry_delay: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferProgress {
    pub id: String,
    pub bytes_transferred: u64,
    pub total_bytes: u64,
    pub speed_bytes_per_sec: u64,
    pub eta: Option<String>,
    pub percentage: f64,
    pub files_transferred: u32,
    pub total_files: u32,
    pub current_file: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferComplete {
    pub id: String,
    pub success: bool,
    pub error: Option<String>,
    pub bytes_transferred: u64,
    pub files_transferred: u32,
    pub duration_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerifyResult {
    pub id: String,
    pub success: bool,
    pub matched: u32,
    pub mismatched: u32,
    pub missing: u32,
    pub errors: Vec<String>,
}

// Process state for managing downloads
struct DownloadProcess {
    #[allow(dead_code)]
    id: String,
    child: Child,
    paused: bool,
}

type DownloadProcessMap = Arc<RwLock<HashMap<String, DownloadProcess>>>;

lazy_static! {
    static ref DOWNLOAD_PROCESSES: DownloadProcessMap = Arc::new(RwLock::new(HashMap::new()));
}

fn get_rclone_dir() -> Result<PathBuf, RcloneError> {
    let data_dir = dirs::data_local_dir().ok_or(RcloneError::AppDataNotFound)?;
    Ok(data_dir.join("com.sugan.gbatch").join("rclone"))
}

fn get_rclone_binary_path() -> Result<PathBuf, RcloneError> {
    let rclone_dir = get_rclone_dir()?;
    let binary_name = if cfg!(windows) {
        "rclone.exe"
    } else {
        "rclone"
    };
    Ok(rclone_dir.join(binary_name))
}

fn get_download_url() -> Result<String, RcloneError> {
    let (os, arch, ext) = if cfg!(target_os = "macos") {
        if cfg!(target_arch = "aarch64") {
            ("osx", "arm64", "zip")
        } else {
            ("osx", "amd64", "zip")
        }
    } else if cfg!(target_os = "windows") {
        if cfg!(target_arch = "aarch64") {
            ("windows", "arm64", "zip")
        } else {
            ("windows", "amd64", "zip")
        }
    } else if cfg!(target_os = "linux") {
        if cfg!(target_arch = "aarch64") {
            ("linux", "arm64", "zip")
        } else {
            ("linux", "amd64", "zip")
        }
    } else {
        return Err(RcloneError::UnsupportedPlatform(
            std::env::consts::OS.to_string(),
        ));
    };

    Ok(format!(
        "https://downloads.rclone.org/{}/rclone-{}-{}-{}.{}",
        RCLONE_VERSION, RCLONE_VERSION, os, arch, ext
    ))
}

#[tauri::command]
async fn check_rclone() -> Result<RcloneStatus, RcloneError> {
    let binary_path = get_rclone_binary_path()?;

    if !binary_path.exists() {
        return Ok(RcloneStatus {
            installed: false,
            path: None,
            version: None,
        });
    }

    // Get version
    let output = Command::new(&binary_path)
        .arg("version")
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    let version = if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout);
        stdout
            .lines()
            .next()
            .map(|line| line.trim().to_string())
    } else {
        None
    };

    Ok(RcloneStatus {
        installed: true,
        path: Some(binary_path.to_string_lossy().to_string()),
        version,
    })
}

#[tauri::command]
async fn download_rclone(app: tauri::AppHandle) -> Result<RcloneStatus, RcloneError> {
    let rclone_dir = get_rclone_dir()?;
    let binary_path = get_rclone_binary_path()?;

    // Create directory if it doesn't exist
    tokio::fs::create_dir_all(&rclone_dir).await?;

    let url = get_download_url()?;
    let client = reqwest::Client::new();
    let response = client.get(&url).send().await?;

    let total_size = response.content_length();
    let mut downloaded: u64 = 0;

    // Download to temp file
    let temp_path = rclone_dir.join("rclone_download.zip");
    let mut file = std::fs::File::create(&temp_path)?;

    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        file.write_all(&chunk)?;
        downloaded += chunk.len() as u64;

        let progress = DownloadProgress {
            downloaded,
            total: total_size,
            percentage: total_size.map(|t| (downloaded as f64 / t as f64) * 100.0),
        };
        let _ = app.emit("rclone-download-progress", &progress);
    }

    // Extract the zip file
    let file = std::fs::File::open(&temp_path)?;
    let mut archive = zip::ZipArchive::new(file)?;

    // Find the rclone binary in the archive
    let binary_name = if cfg!(windows) {
        "rclone.exe"
    } else {
        "rclone"
    };

    for i in 0..archive.len() {
        let mut file = archive.by_index(i)?;
        let name = file.name().to_string();

        // The archive contains a directory like "rclone-v1.69.0-osx-arm64/rclone"
        if name.ends_with(binary_name) && !name.ends_with('/') {
            let mut outfile = std::fs::File::create(&binary_path)?;
            std::io::copy(&mut file, &mut outfile)?;

            // Make executable on Unix
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut perms = outfile.metadata()?.permissions();
                perms.set_mode(0o755);
                std::fs::set_permissions(&binary_path, perms)?;
            }

            break;
        }
    }

    // Clean up temp file
    let _ = tokio::fs::remove_file(&temp_path).await;

    // Verify installation
    check_rclone().await
}

#[tauri::command]
async fn run_rclone(args: Vec<String>) -> Result<RcloneOutput, RcloneError> {
    let binary_path = get_rclone_binary_path()?;

    if !binary_path.exists() {
        return Err(RcloneError::RcloneNotInstalled);
    }

    let output = Command::new(&binary_path)
        .args(&args)
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    Ok(RcloneOutput {
        success: output.status.success(),
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        exit_code: output.status.code(),
    })
}

#[tauri::command]
async fn run_rclone_streaming(
    app: tauri::AppHandle,
    args: Vec<String>,
    event_id: String,
) -> Result<RcloneOutput, RcloneError> {
    let binary_path = get_rclone_binary_path()?;

    if !binary_path.exists() {
        return Err(RcloneError::RcloneNotInstalled);
    }

    let mut child = Command::new(&binary_path)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    let stdout = child.stdout.take().expect("Failed to capture stdout");
    let stderr = child.stderr.take().expect("Failed to capture stderr");

    let mut stdout_reader = BufReader::new(stdout).lines();
    let mut stderr_reader = BufReader::new(stderr).lines();

    let mut stdout_output = String::new();
    let mut stderr_output = String::new();

    let stdout_event = format!("rclone-stdout-{}", event_id);
    let stderr_event = format!("rclone-stderr-{}", event_id);

    // Read stdout and stderr concurrently
    loop {
        tokio::select! {
            line = stdout_reader.next_line() => {
                match line {
                    Ok(Some(line)) => {
                        stdout_output.push_str(&line);
                        stdout_output.push('\n');
                        let _ = app.emit(&stdout_event, &line);
                    }
                    Ok(None) => break,
                    Err(e) => {
                        stderr_output.push_str(&format!("Error reading stdout: {}\n", e));
                        break;
                    }
                }
            }
            line = stderr_reader.next_line() => {
                match line {
                    Ok(Some(line)) => {
                        stderr_output.push_str(&line);
                        stderr_output.push('\n');
                        let _ = app.emit(&stderr_event, &line);
                    }
                    Ok(None) => {}
                    Err(e) => {
                        stderr_output.push_str(&format!("Error reading stderr: {}\n", e));
                    }
                }
            }
        }
    }

    // Drain remaining stderr
    while let Ok(Some(line)) = stderr_reader.next_line().await {
        stderr_output.push_str(&line);
        stderr_output.push('\n');
        let _ = app.emit(&stderr_event, &line);
    }

    let status = child
        .wait()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    Ok(RcloneOutput {
        success: status.success(),
        stdout: stdout_output,
        stderr: stderr_output,
        exit_code: status.code(),
    })
}

#[tauri::command]
fn get_rclone_path() -> Result<String, RcloneError> {
    let path = get_rclone_binary_path()?;
    Ok(path.to_string_lossy().to_string())
}

fn ensure_rclone_exists() -> Result<PathBuf, RcloneError> {
    let binary_path = get_rclone_binary_path()?;
    if !binary_path.exists() {
        return Err(RcloneError::RcloneNotInstalled);
    }
    Ok(binary_path)
}

/// List all configured remotes
#[tauri::command]
async fn list_remotes() -> Result<Vec<String>, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let output = Command::new(&binary_path)
        .args(["listremotes"])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !output.status.success() {
        return Err(RcloneError::ExecutionFailed(
            String::from_utf8_lossy(&output.stderr).to_string(),
        ));
    }

    let remotes = String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(|s| s.trim_end_matches(':').to_string())
        .filter(|s| !s.is_empty())
        .collect();

    Ok(remotes)
}

/// Kill any rclone processes using the OAuth callback port (53682)
/// This prevents "address already in use" errors from stale auth sessions
async fn kill_stale_rclone_auth_processes() {
    const OAUTH_PORT: u16 = 53682;

    #[cfg(unix)]
    {
        // Use lsof to find processes using the OAuth port
        if let Ok(output) = Command::new("lsof")
            .args(["-t", "-i", &format!(":{}", OAUTH_PORT)])
            .output()
            .await
        {
            if output.status.success() {
                let pids = String::from_utf8_lossy(&output.stdout);
                for pid_str in pids.lines() {
                    if let Ok(pid) = pid_str.trim().parse::<i32>() {
                        info!("Killing stale rclone auth process on port {}: PID {}", OAUTH_PORT, pid);
                        let _ = Command::new("kill").arg(pid.to_string()).output().await;
                    }
                }
            }
        }
    }

    #[cfg(windows)]
    {
        // Use netstat to find processes and taskkill to terminate them
        if let Ok(output) = Command::new("netstat")
            .args(["-ano"])
            .output()
            .await
        {
            if output.status.success() {
                let output_str = String::from_utf8_lossy(&output.stdout);
                for line in output_str.lines() {
                    if line.contains(&format!(":{}", OAUTH_PORT)) && line.contains("LISTENING") {
                        if let Some(pid_str) = line.split_whitespace().last() {
                            if let Ok(pid) = pid_str.parse::<u32>() {
                                info!("Killing stale rclone auth process on port {}: PID {}", OAUTH_PORT, pid);
                                let _ = Command::new("taskkill")
                                    .args(["/F", "/PID", &pid.to_string()])
                                    .output()
                                    .await;
                            }
                        }
                    }
                }
            }
        }
    }

    // Give the OS a moment to release the port
    tokio::time::sleep(tokio::time::Duration::from_millis(100)).await;
}

/// Embedded OAuth success page template
const OAUTH_TEMPLATE: &str = include_str!("../resources/oauth-success.html");

/// Get or create the OAuth template file path
fn get_oauth_template_path() -> Result<PathBuf, RcloneError> {
    let rclone_dir = get_rclone_dir()?;
    let template_path = rclone_dir.join("oauth-template.html");

    // Write the template if it doesn't exist or update it
    if let Err(e) = std::fs::write(&template_path, OAUTH_TEMPLATE) {
        error!("Failed to write OAuth template: {}", e);
        return Err(RcloneError::Io(e));
    }

    Ok(template_path)
}

/// Create a Google Drive remote with browser-based OAuth
#[tauri::command]
async fn create_gdrive_remote(remote_name: String) -> Result<RemoteInfo, RcloneError> {
    // Kill any stale rclone processes that might be holding the OAuth port
    kill_stale_rclone_auth_processes().await;

    let binary_path = ensure_rclone_exists()?;
    let template_path = get_oauth_template_path()?;

    info!("Starting OAuth flow with custom template: {:?}", template_path);

    // Step 1: Run rclone authorize with custom template to get the token
    let auth_output = Command::new(&binary_path)
        .args([
            "authorize",
            "drive",
            "--template",
            template_path.to_str().unwrap_or(""),
        ])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !auth_output.status.success() {
        return Err(RcloneError::ExecutionFailed(
            String::from_utf8_lossy(&auth_output.stderr).to_string(),
        ));
    }

    // Parse the token from stdout - rclone outputs it as a JSON blob between markers
    let stdout = String::from_utf8_lossy(&auth_output.stdout);
    let token = extract_token_from_output(&stdout).ok_or_else(|| {
        RcloneError::ExecutionFailed("Failed to extract token from authorization output".to_string())
    })?;

    info!("Successfully obtained OAuth token, creating remote config");

    // Step 2: Create the remote with the obtained token
    let create_output = Command::new(&binary_path)
        .args([
            "config",
            "create",
            &remote_name,
            "drive",
            &format!("token={}", token),
        ])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !create_output.status.success() {
        return Err(RcloneError::ExecutionFailed(
            String::from_utf8_lossy(&create_output.stderr).to_string(),
        ));
    }

    // Verify connection by listing root
    let verify = Command::new(&binary_path)
        .args(["lsjson", &format!("{}:", remote_name), "--max-depth", "1"])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !verify.status.success() {
        return Err(RcloneError::ExecutionFailed(
            "Failed to verify remote connection".to_string(),
        ));
    }

    Ok(RemoteInfo {
        name: remote_name,
        remote_type: Some("drive".to_string()),
    })
}

/// Extract the OAuth token JSON from rclone authorize output
fn extract_token_from_output(output: &str) -> Option<String> {
    // rclone outputs the token between these markers:
    // Paste the following into your remote machine --->
    // {"access_token":"...","token_type":"Bearer","refresh_token":"...","expiry":"..."}
    // <---End paste

    let start_marker = "Paste the following into your remote machine --->";
    let end_marker = "<---End paste";

    if let Some(start_idx) = output.find(start_marker) {
        let after_start = &output[start_idx + start_marker.len()..];
        if let Some(end_idx) = after_start.find(end_marker) {
            let token_part = after_start[..end_idx].trim();
            // The token is a JSON object, validate it starts with {
            if token_part.starts_with('{') && token_part.ends_with('}') {
                return Some(token_part.to_string());
            }
        }
    }

    None
}

/// List files in a remote path
#[tauri::command]
async fn list_files(remote: String, path: String) -> Result<Vec<DriveFile>, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let remote_path = match path.is_empty() {
        true => format!("{}:", remote),
        false => format!("{}:{}", remote, path),
    };

    let output = Command::new(&binary_path)
        .args(["lsjson", &remote_path])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !output.status.success() {
        return Err(RcloneError::ExecutionFailed(
            String::from_utf8_lossy(&output.stderr).to_string(),
        ));
    }

    serde_json::from_slice(&output.stdout)
        .map_err(|e| RcloneError::ExecutionFailed(format!("Failed to parse file list: {}", e)))
}

/// Delete a configured remote
#[tauri::command]
async fn delete_remote(remote_name: String) -> Result<(), RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let output = Command::new(&binary_path)
        .args(["config", "delete", &remote_name])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !output.status.success() {
        return Err(RcloneError::ExecutionFailed(
            String::from_utf8_lossy(&output.stderr).to_string(),
        ));
    }

    Ok(())
}

/// List shared drives (Team Drives) for a remote
#[tauri::command]
async fn list_shared_drives(remote: String) -> Result<Vec<SharedDrive>, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    info!("Listing shared drives for remote: {}", remote);

    let output = Command::new(&binary_path)
        .args(["backend", "drives", &format!("{}:", remote)])
        .output()
        .await
        .map_err(|e| {
            error!("Failed to execute rclone: {}", e);
            RcloneError::ExecutionFailed(e.to_string())
        })?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    info!("rclone stdout: {}", stdout);
    info!("rclone stderr: {}", stderr);
    info!("rclone exit status: {:?}", output.status);

    if !output.status.success() {
        error!("rclone command failed: {}", stderr);
        return Err(RcloneError::ExecutionFailed(stderr.to_string()));
    }

    serde_json::from_slice(&output.stdout).map_err(|e| {
        error!("Failed to parse JSON: {}. Raw output: {}", e, stdout);
        RcloneError::ExecutionFailed(format!("Failed to parse shared drives: {}", e))
    })
}

/// List files in a shared drive (Team Drive)
#[tauri::command]
async fn list_shared_drive_files(
    remote: String,
    drive_id: String,
    path: String,
) -> Result<Vec<DriveFile>, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let remote_path = match path.is_empty() {
        true => format!("{}:", remote),
        false => format!("{}:{}", remote, path),
    };

    let output = Command::new(&binary_path)
        .args([
            "lsjson",
            &remote_path,
            &format!("--drive-team-drive={}", drive_id),
        ])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !output.status.success() {
        return Err(RcloneError::ExecutionFailed(
            String::from_utf8_lossy(&output.stderr).to_string(),
        ));
    }

    serde_json::from_slice(&output.stdout)
        .map_err(|e| RcloneError::ExecutionFailed(format!("Failed to parse file list: {}", e)))
}

/// List files shared with the user
#[tauri::command]
async fn list_shared_with_me(remote: String, path: String) -> Result<Vec<DriveFile>, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let remote_path = match path.is_empty() {
        true => format!("{}:", remote),
        false => format!("{}:{}", remote, path),
    };

    info!("Listing shared with me: {}", remote_path);

    let output = Command::new(&binary_path)
        .args(["lsjson", &remote_path, "--drive-shared-with-me"])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    info!("Shared with me stdout: {}", stdout);
    info!("Shared with me stderr: {}", stderr);

    if !output.status.success() {
        return Err(RcloneError::ExecutionFailed(stderr.to_string()));
    }

    serde_json::from_slice(&output.stdout)
        .map_err(|e| RcloneError::ExecutionFailed(format!("Failed to parse file list: {}", e)))
}

// ============================================================================
// Download Feature Commands
// ============================================================================

/// Parse size string like "1.234 GiB" to bytes using bytesize crate
fn parse_rclone_size(value: &str, unit: &str) -> u64 {
    // bytesize expects formats like "1.5GiB" or "100MB" (no space)
    let size_str = format!("{}{}", value, unit);
    size_str
        .parse::<bytesize::ByteSize>()
        .map(|b| b.as_u64())
        .unwrap_or(0)
}

/// Format ETA seconds into human-readable string
fn format_eta(seconds: u64) -> String {
    if seconds < 60 {
        format!("{}s", seconds)
    } else if seconds < 3600 {
        format!("{}m{}s", seconds / 60, seconds % 60)
    } else {
        let hours = seconds / 3600;
        let mins = (seconds % 3600) / 60;
        format!("{}h{}m", hours, mins)
    }
}

/// Get the size of a remote path (file or folder)
#[tauri::command]
async fn get_remote_size(
    remote_name: String,
    remote_path: String,
    shared_drive_id: Option<String>,
    drive_type: String,
) -> Result<u64, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let source = if remote_path.is_empty() {
        format!("{}:", remote_name)
    } else {
        format!("{}:{}", remote_name, remote_path)
    };

    let mut args = vec![
        "size".to_string(),
        source,
        "--json".to_string(),
    ];

    // Shared drive support
    if let Some(ref drive_id) = shared_drive_id {
        args.push(format!("--drive-team-drive={}", drive_id));
    }

    // Shared with me support
    if drive_type == "shared-with-me" {
        args.push("--drive-shared-with-me".to_string());
    }

    info!("Getting remote size: {:?}", args);

    let output = Command::new(&binary_path)
        .args(&args)
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        error!("Failed to get size: {}", stderr);
        return Err(RcloneError::ExecutionFailed(stderr.to_string()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);

    // Parse JSON response: {"count":123,"bytes":456789}
    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&stdout) {
        if let Some(bytes) = json.get("bytes").and_then(|v| v.as_u64()) {
            info!("Remote size: {} bytes", bytes);
            return Ok(bytes);
        }
    }

    Ok(0)
}

/// Start a download operation
#[tauri::command]
async fn start_download(
    app: tauri::AppHandle,
    request: DownloadRequest,
    settings: DownloadSettings,
) -> Result<(), RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    // Build source path
    let source = if request.source_path.is_empty() {
        format!("{}:", request.source_remote)
    } else {
        format!("{}:{}", request.source_remote, request.source_path)
    };

    // Build rclone command arguments
    // Using --use-json-log for structured JSON output that's easy to parse
    let mut args = vec![
        "copy".to_string(),
        source.clone(),
        request.destination_path.clone(),
        "--progress".to_string(),
        "--stats".to_string(),
        "1s".to_string(),
        "--use-json-log".to_string(),
        "-v".to_string(),
    ];

    // Add settings-based flags
    if settings.skip_existing {
        args.push("--ignore-existing".to_string());
    }
    if settings.verify_after_download {
        args.push("--checksum".to_string());
    }
    if let Some(ref bw_limit) = settings.bandwidth_limit {
        args.push(format!("--bwlimit={}", bw_limit));
    }
    args.push(format!("--retries={}", settings.retry_count));
    args.push(format!("--retries-sleep={}s", settings.retry_delay));

    // Shared drive support
    if let Some(ref drive_id) = request.shared_drive_id {
        args.push(format!("--drive-team-drive={}", drive_id));
    }

    // Shared with me support
    if request.drive_type == "shared-with-me" {
        args.push("--drive-shared-with-me".to_string());
    }

    info!("Starting download: {:?}", args);

    // Spawn process
    let mut child = Command::new(&binary_path)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    let stderr = child.stderr.take().expect("Failed to capture stderr");
    let id = request.id.clone();

    // Store process for management
    {
        let mut processes = DOWNLOAD_PROCESSES.write().await;
        processes.insert(
            id.clone(),
            DownloadProcess {
                id: id.clone(),
                child,
                paused: false,
            },
        );
    }

    let start_time = Instant::now();

    // Spawn task to parse and emit progress
    let app_handle = app.clone();
    let download_id = id.clone();
    tokio::spawn(async move {
        let mut reader = BufReader::new(stderr).lines();

        // Use the known total size from the request
        let known_total_size = request.total_size;

        let mut last_progress = TransferProgress {
            id: download_id.clone(),
            bytes_transferred: 0,
            total_bytes: known_total_size,
            speed_bytes_per_sec: 0,
            eta: None,
            percentage: 0.0,
            files_transferred: 0,
            total_files: 0,
            current_file: None,
        };

        let mut accumulated_bytes: u64 = 0;
        let mut files_completed: u32 = 0;
        let mut last_emit_time = Instant::now();

        // Smoothed speed calculation using EMA (Exponential Moving Average)
        let mut smoothed_speed: f64 = 0.0;
        let ema_alpha: f64 = 0.3; // Smoothing factor (0.1-0.3 for stable values)
        let mut last_bytes_for_speed: u64 = 0;
        let mut speed_calc_time = Instant::now();

        let mut download_cancelled = false;
        let mut error_message: Option<String> = None;

        while let Ok(Some(line)) = reader.next_line().await {
            // Try to parse as JSON (from --use-json-log)
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&line) {
                let msg = json.get("msg").and_then(|v| v.as_str()).unwrap_or("");
                let level = json.get("level").and_then(|v| v.as_str()).unwrap_or("");

                // Capture error messages
                if level == "error" {
                    if let Some(err) = json.get("msg").and_then(|v| v.as_str()) {
                        error_message = Some(err.to_string());
                    }
                }

                // Check for stats object in the JSON (nested under "stats" key)
                if let Some(stats) = json.get("stats") {
                    if let Some(bytes) = stats.get("bytes").and_then(|v| v.as_u64()) {
                        last_progress.bytes_transferred = bytes;
                    }
                    if let Some(total) = stats.get("totalBytes").and_then(|v| v.as_u64()) {
                        last_progress.total_bytes = total;
                    }
                    if let Some(speed) = stats.get("speed").and_then(|v| v.as_f64()) {
                        last_progress.speed_bytes_per_sec = speed as u64;
                    }
                    if let Some(eta) = stats.get("eta").and_then(|v| v.as_f64()) {
                        if eta > 0.0 {
                            last_progress.eta = Some(format_eta(eta as u64));
                        }
                    }
                    if let Some(transfers) = stats.get("transfers").and_then(|v| v.as_u64()) {
                        last_progress.files_transferred = transfers as u32;
                    }
                    if let Some(total_transfers) = stats.get("totalTransfers").and_then(|v| v.as_u64()) {
                        last_progress.total_files = total_transfers as u32;
                    }

                    if last_progress.total_bytes > 0 {
                        last_progress.percentage = (last_progress.bytes_transferred as f64 / last_progress.total_bytes as f64) * 100.0;
                    }

                    info!("Stats [{}]: {} / {} bytes ({}%), {} files",
                        download_id,
                        last_progress.bytes_transferred,
                        last_progress.total_bytes,
                        last_progress.percentage,
                        last_progress.files_transferred
                    );
                    let _ = app_handle.emit(&format!("download-progress-{}", download_id), &last_progress);
                }
                // Handle individual file copy completion messages
                else if msg.starts_with("Copied") {
                    // Track individual file completions
                    if let Some(size) = json.get("size").and_then(|v| v.as_u64()) {
                        accumulated_bytes += size;
                        files_completed += 1;

                        last_progress.bytes_transferred = accumulated_bytes;
                        last_progress.files_transferred = files_completed;

                        // Calculate percentage if we have total size
                        if last_progress.total_bytes > 0 {
                            last_progress.percentage = (accumulated_bytes as f64 / last_progress.total_bytes as f64) * 100.0;
                        }

                        // Calculate speed using EMA (Exponential Moving Average) for smoothing
                        let elapsed = speed_calc_time.elapsed();
                        if elapsed.as_millis() >= 500 { // Update speed every 500ms minimum
                            let bytes_diff = accumulated_bytes.saturating_sub(last_bytes_for_speed);
                            let instant_speed = bytes_diff as f64 / elapsed.as_secs_f64();

                            // Apply EMA smoothing
                            if smoothed_speed == 0.0 {
                                smoothed_speed = instant_speed;
                            } else {
                                smoothed_speed = ema_alpha * instant_speed + (1.0 - ema_alpha) * smoothed_speed;
                            }

                            last_progress.speed_bytes_per_sec = smoothed_speed as u64;
                            last_bytes_for_speed = accumulated_bytes;
                            speed_calc_time = Instant::now();
                        }

                        // Calculate ETA using smoothed speed
                        if smoothed_speed > 100.0 && last_progress.total_bytes > accumulated_bytes {
                            let remaining_bytes = last_progress.total_bytes - accumulated_bytes;
                            let eta_secs = (remaining_bytes as f64 / smoothed_speed) as u64;
                            last_progress.eta = Some(format_eta(eta_secs));
                        }

                        if let Some(object) = json.get("object").and_then(|v| v.as_str()) {
                            last_progress.current_file = Some(object.to_string());
                        }

                        // Emit progress updates at most every 250ms to avoid UI flooding
                        if last_emit_time.elapsed().as_millis() >= 250 {
                            info!("File copied [{}]: {} / {} bytes ({}%), {} files, {} B/s",
                                download_id, accumulated_bytes, last_progress.total_bytes,
                                last_progress.percentage as u32, files_completed, last_progress.speed_bytes_per_sec);
                            let _ = app_handle.emit(&format!("download-progress-{}", download_id), &last_progress);
                            last_emit_time = Instant::now();
                        }
                    }
                }
                // Handle skipped files (--ignore-existing) - count their size towards progress
                else if msg == "Skipped" || msg.contains("Unchanged skipping") || msg.starts_with("Local file exists") {
                    if let Some(size) = json.get("size").and_then(|v| v.as_u64()) {
                        accumulated_bytes += size;
                        files_completed += 1;

                        last_progress.bytes_transferred = accumulated_bytes;
                        last_progress.files_transferred = files_completed;

                        if last_progress.total_bytes > 0 {
                            last_progress.percentage = (accumulated_bytes as f64 / last_progress.total_bytes as f64) * 100.0;
                        }

                        if let Some(object) = json.get("object").and_then(|v| v.as_str()) {
                            last_progress.current_file = Some(format!("[skipped] {}", object));
                        }

                        info!("File skipped [{}]: {} / {} bytes ({}%), {} files",
                            download_id, accumulated_bytes, last_progress.total_bytes,
                            last_progress.percentage as u32, files_completed);
                        let _ = app_handle.emit(&format!("download-progress-{}", download_id), &last_progress);
                    }
                }
                // Handle "Transferring" message which shows current file
                else if msg == "Transferring" {
                    if let Some(object) = json.get("object").and_then(|v| v.as_str()) {
                        last_progress.current_file = Some(object.to_string());
                    }
                }
            }
        }

        // Wait for process to complete and get exit status
        let mut processes = DOWNLOAD_PROCESSES.write().await;
        let (success, exit_error) = if let Some(mut process) = processes.remove(&download_id) {
            match process.child.wait().await {
                Ok(status) => (status.success(), None),
                Err(e) => (false, Some(e.to_string())),
            }
        } else {
            // Process was already removed (cancelled)
            download_cancelled = true;
            (false, Some("Download was cancelled".to_string()))
        };

        let duration = start_time.elapsed().as_secs();

        // Emit final progress update at 100% if download was successful
        if success && last_progress.total_bytes > 0 {
            last_progress.bytes_transferred = last_progress.total_bytes;
            last_progress.percentage = 100.0;
            last_progress.eta = None;
            last_progress.speed_bytes_per_sec = 0;
            info!("Download complete [{}]: 100%", download_id);
            let _ = app_handle.emit(&format!("download-progress-{}", download_id), &last_progress);
        }

        // Always emit completion event
        let final_error = if download_cancelled {
            Some("Download was cancelled".to_string())
        } else {
            exit_error.or(error_message)
        };

        let complete = TransferComplete {
            id: download_id.clone(),
            success: success && !download_cancelled,
            error: final_error,
            bytes_transferred: last_progress.bytes_transferred,
            files_transferred: last_progress.files_transferred,
            duration_secs: duration,
        };

        info!("Emitting download-complete event for {}: success={}", download_id, complete.success);
        let _ = app_handle.emit(&format!("download-complete-{}", download_id), &complete);
    });

    Ok(())
}

/// Cancel a download
#[tauri::command]
async fn cancel_download(id: String) -> Result<(), RcloneError> {
    let mut processes = DOWNLOAD_PROCESSES.write().await;
    if let Some(mut process) = processes.remove(&id) {
        let _ = process.child.kill().await;
        info!("Cancelled download: {}", id);
    }
    Ok(())
}

/// Pause a download (Unix only - sends SIGSTOP)
#[tauri::command]
async fn pause_download(id: String) -> Result<(), RcloneError> {
    #[cfg(unix)]
    {
        use nix::sys::signal::{kill, Signal};
        use nix::unistd::Pid;

        let mut processes = DOWNLOAD_PROCESSES.write().await;
        if let Some(process) = processes.get_mut(&id) {
            if let Some(pid) = process.child.id() {
                let _ = kill(Pid::from_raw(pid as i32), Signal::SIGSTOP);
                process.paused = true;
                info!("Paused download: {}", id);
            }
        }
    }

    #[cfg(not(unix))]
    {
        warn!("Pause not supported on this platform");
    }

    Ok(())
}

/// Resume a paused download (Unix only - sends SIGCONT)
#[tauri::command]
async fn resume_download(id: String) -> Result<(), RcloneError> {
    info!("Attempting to resume download: {}", id);

    #[cfg(unix)]
    {
        use nix::sys::signal::{kill, Signal};
        use nix::unistd::Pid;

        let mut processes = DOWNLOAD_PROCESSES.write().await;
        if let Some(process) = processes.get_mut(&id) {
            if let Some(pid) = process.child.id() {
                match kill(Pid::from_raw(pid as i32), Signal::SIGCONT) {
                    Ok(_) => {
                        process.paused = false;
                        info!("Resumed download: {} (pid: {})", id, pid);
                    }
                    Err(e) => {
                        error!("Failed to resume download {}: {}", id, e);
                        return Err(RcloneError::ExecutionFailed(format!("Failed to resume: {}", e)));
                    }
                }
            } else {
                error!("No PID found for download: {}", id);
                return Err(RcloneError::ExecutionFailed("Process has no PID".to_string()));
            }
        } else {
            error!("Download process not found: {}", id);
            return Err(RcloneError::ExecutionFailed("Download process not found".to_string()));
        }
    }

    #[cfg(not(unix))]
    {
        error!("Resume not supported on this platform");
        return Err(RcloneError::ExecutionFailed("Resume not supported on this platform".to_string()));
    }

    Ok(())
}

/// Verify a download using rclone check
#[tauri::command]
async fn verify_download(
    id: String,
    source_remote: String,
    source_path: String,
    destination_path: String,
    shared_drive_id: Option<String>,
    drive_type: String,
) -> Result<VerifyResult, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let source = if source_path.is_empty() {
        format!("{}:", source_remote)
    } else {
        format!("{}:{}", source_remote, source_path)
    };

    let mut args = vec![
        "check".to_string(),
        source,
        destination_path,
        "--one-way".to_string(),
    ];

    if let Some(ref drive_id) = shared_drive_id {
        args.push(format!("--drive-team-drive={}", drive_id));
    }

    if drive_type == "shared-with-me" {
        args.push("--drive-shared-with-me".to_string());
    }

    info!("Verifying download: {:?}", args);

    let output = Command::new(&binary_path)
        .args(&args)
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    let stderr = String::from_utf8_lossy(&output.stderr);

    // Parse check output for statistics
    let matched_regex = Regex::new(r"(\d+)\s+matching").unwrap();
    let diff_regex = Regex::new(r"(\d+)\s+differences").unwrap();
    let missing_regex = Regex::new(r"(\d+)\s+missing").unwrap();

    let matched = matched_regex
        .captures(&stderr)
        .and_then(|c| c[1].parse().ok())
        .unwrap_or(0);
    let mismatched = diff_regex
        .captures(&stderr)
        .and_then(|c| c[1].parse().ok())
        .unwrap_or(0);
    let missing = missing_regex
        .captures(&stderr)
        .and_then(|c| c[1].parse().ok())
        .unwrap_or(0);

    let errors: Vec<String> = stderr
        .lines()
        .filter(|line| line.contains("ERROR"))
        .map(|s| s.to_string())
        .collect();

    Ok(VerifyResult {
        id,
        success: output.status.success() && mismatched == 0 && missing == 0,
        matched,
        mismatched,
        missing,
        errors,
    })
}

/// Get the default downloads directory
#[tauri::command]
fn get_default_download_path() -> Result<String, RcloneError> {
    dirs::download_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join("Downloads")))
        .map(|p| p.to_string_lossy().to_string())
        .ok_or(RcloneError::AppDataNotFound)
}

/// Open a folder in the system file manager
#[tauri::command]
fn open_folder(path: String) -> Result<(), RcloneError> {
    opener::open(&path).map_err(|e| RcloneError::ExecutionFailed(e.to_string()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Initialize logging
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info"))
        .format_timestamp_millis()
        .init();

    info!("Starting gbatch application");

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            check_rclone,
            download_rclone,
            run_rclone,
            run_rclone_streaming,
            get_rclone_path,
            list_remotes,
            create_gdrive_remote,
            list_files,
            delete_remote,
            list_shared_drives,
            list_shared_drive_files,
            list_shared_with_me,
            // Download feature commands
            get_remote_size,
            start_download,
            cancel_download,
            pause_download,
            resume_download,
            verify_download,
            get_default_download_path,
            open_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
