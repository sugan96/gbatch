// Download item status
export type DownloadStatus =
  | "queued" // Waiting to start
  | "downloading" // Currently downloading
  | "paused" // User paused
  | "completed" // Successfully finished
  | "failed" // Error occurred
  | "verifying" // Running rclone check
  | "cancelled"; // User cancelled

// Drive view type (matches FileBrowser)
export type DriveType = "my-drive" | "shared-with-me" | "shared-drives";

// Source information for a download
export interface DownloadSource {
  remoteName: string; // e.g., "gdrive"
  remotePath: string; // e.g., "Documents/Project"
  isDir: boolean;
  size: number; // Total bytes (0 if folder, computed during download)
  driveType: DriveType;
  sharedDriveId?: string; // Only for shared drives
}

// Individual download item
export interface DownloadItem {
  id: string; // UUID
  source: DownloadSource;
  destinationPath: string; // Local path
  status: DownloadStatus;

  // Progress tracking
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSec: number;
  eta: string | null; // e.g., "5m30s"
  percentage: number;

  // File counts (for folders)
  filesTransferred: number;
  totalFiles: number;
  currentFile: string | null; // Currently transferring file

  // Metadata
  createdAt: number; // Unix timestamp ms
  startedAt: number | null;
  completedAt: number | null;

  // Error handling
  error: string | null;
  retryCount: number;
}

// Application settings for downloads
export interface DownloadSettings {
  defaultDownloadPath: string;
  maxConcurrentDownloads: number; // 1-5
  skipExisting: boolean;
  verifyAfterDownload: boolean;
  bandwidthLimit: string | null; // e.g., "10M" for 10MB/s, null for unlimited
  retryCount: number;
  retryDelay: number; // seconds
}

// Progress event from Tauri backend
export interface DownloadProgressEvent {
  id: string;
  bytes_transferred: number;
  total_bytes: number;
  speed_bytes_per_sec: number;
  eta: string | null;
  percentage: number;
  files_transferred: number;
  total_files: number;
  current_file: string | null;
}

// Download completion event from Tauri backend
export interface DownloadCompleteEvent {
  id: string;
  success: boolean;
  error: string | null;
  bytes_transferred: number;
  files_transferred: number;
  duration_secs: number;
}

// Verification result from rclone check
export interface VerifyResult {
  id: string;
  success: boolean;
  matched: number;
  mismatched: number;
  missing: number;
  errors: string[];
}

// Request payload for starting a download
export interface DownloadRequest {
  id: string;
  source_remote: string;
  source_path: string;
  destination_path: string;
  is_dir: boolean;
  drive_type: string;
  shared_drive_id: string | null;
  total_size: number; // Known size from file listing (0 if unknown)
}

// Settings payload for Tauri command
export interface DownloadSettingsPayload {
  skip_existing: boolean;
  verify_after_download: boolean;
  bandwidth_limit: string | null;
  retry_count: number;
  retry_delay: number;
}