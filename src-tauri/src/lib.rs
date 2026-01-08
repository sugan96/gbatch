use futures_util::StreamExt;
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
            get_rclone_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
