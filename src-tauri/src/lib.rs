use futures_util::StreamExt;
use log::{error, info};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::PathBuf;
use std::process::Stdio;
use tauri::Emitter;
use thiserror::Error;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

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

/// Create a Google Drive remote with browser-based OAuth
#[tauri::command]
async fn create_gdrive_remote(remote_name: String) -> Result<RemoteInfo, RcloneError> {
    let binary_path = ensure_rclone_exists()?;

    let output = Command::new(&binary_path)
        .args(["config", "create", &remote_name, "drive"])
        .output()
        .await
        .map_err(|e| RcloneError::ExecutionFailed(e.to_string()))?;

    if !output.status.success() {
        return Err(RcloneError::ExecutionFailed(
            String::from_utf8_lossy(&output.stderr).to_string(),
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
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
            list_shared_with_me
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
