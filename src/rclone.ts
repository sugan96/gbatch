import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";

export interface RcloneStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
}

export interface DownloadProgress {
  downloaded: number;
  total: number | null;
  percentage: number | null;
}

export interface RcloneOutput {
  success: boolean;
  stdout: string;
  stderr: string;
  exit_code: number | null;
}

/**
 * Check if rclone is installed in the app data directory
 */
export async function checkRclone(): Promise<RcloneStatus> {
  return invoke<RcloneStatus>("check_rclone");
}

/**
 * Download and install rclone for the current platform
 * @param onProgress - Optional callback for download progress
 * @returns The rclone status after installation
 */
export async function downloadRclone(
  onProgress?: (progress: DownloadProgress) => void
): Promise<RcloneStatus> {
  let unlisten: UnlistenFn | undefined;

  if (onProgress) {
    unlisten = await listen<DownloadProgress>(
      "rclone-download-progress",
      (event) => {
        onProgress(event.payload);
      }
    );
  }

  try {
    return await invoke<RcloneStatus>("download_rclone");
  } finally {
    if (unlisten) {
      unlisten();
    }
  }
}

/**
 * Run an rclone command and wait for completion
 * @param args - Command arguments (e.g., ["listremotes"], ["copy", "source:", "dest:"])
 */
export async function runRclone(args: string[]): Promise<RcloneOutput> {
  return invoke<RcloneOutput>("run_rclone", { args });
}

/**
 * Run an rclone command with streaming output
 * @param args - Command arguments
 * @param onStdout - Callback for stdout lines
 * @param onStderr - Callback for stderr lines
 */
export async function runRcloneStreaming(
  args: string[],
  onStdout?: (line: string) => void,
  onStderr?: (line: string) => void
): Promise<RcloneOutput> {
  const eventId = crypto.randomUUID();
  const unlisteners: UnlistenFn[] = [];

  if (onStdout) {
    const unlisten = await listen<string>(`rclone-stdout-${eventId}`, (event) => {
      onStdout(event.payload);
    });
    unlisteners.push(unlisten);
  }

  if (onStderr) {
    const unlisten = await listen<string>(`rclone-stderr-${eventId}`, (event) => {
      onStderr(event.payload);
    });
    unlisteners.push(unlisten);
  }

  try {
    return await invoke<RcloneOutput>("run_rclone_streaming", {
      args,
      eventId,
    });
  } finally {
    unlisteners.forEach((unlisten) => unlisten());
  }
}

/**
 * Get the path where rclone binary is/will be stored
 */
export async function getRclonePath(): Promise<string> {
  return invoke<string>("get_rclone_path");
}

/**
 * Ensure rclone is installed, downloading if necessary
 * @param onProgress - Optional callback for download progress
 */
export async function ensureRclone(
  onProgress?: (progress: DownloadProgress) => void
): Promise<RcloneStatus> {
  const status = await checkRclone();
  if (status.installed) {
    return status;
  }
  return downloadRclone(onProgress);
}
