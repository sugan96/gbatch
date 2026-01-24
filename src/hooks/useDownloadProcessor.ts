import { useEffect, useRef, useCallback } from "react";
import { listen } from "@tauri-apps/api/event";
import { toast } from "sonner";
import {
  startDownload,
  cancelDownload,
  pauseDownload,
  resumeDownload,
  verifyDownload,
  getRemoteSize,
} from "@/rclone";
import { useDownloadStore } from "@/stores/downloadStore";
import {
  DownloadProgressEvent,
  DownloadCompleteEvent,
  DownloadRequest,
  DownloadSettingsPayload,
} from "@/types/downloads";

/**
 * Hook that processes the download queue
 * Should be mounted at the app level to manage downloads globally
 */
export const useDownloadProcessor = () => {
  const processingIds = useRef<Set<string>>(new Set());
  const unlisteners = useRef<Map<string, () => void>>(new Map());

  const {
    queue,
    settings,
    getNextQueuedItem,
    canStartDownload,
    setStatus,
    updateProgress,
  } = useDownloadStore();

  // Process a single download item
  const processDownload = useCallback(
    async (itemId: string) => {
      const item = useDownloadStore.getState().getItemById(itemId);
      if (!item) return;

      processingIds.current.add(itemId);
      setStatus(itemId, "downloading");

      // If folder or size is unknown, fetch the total size first
      let totalSize = item.totalBytes || item.source.size || 0;
      if (totalSize === 0) {
        console.log(`[Download] Fetching size for ${itemId}...`);
        try {
          totalSize = await getRemoteSize(
            item.source.remoteName,
            item.source.remotePath,
            item.source.sharedDriveId ?? null,
            item.source.driveType
          );
          console.log(`[Download] Size for ${itemId}: ${totalSize} bytes`);
          // Update the store with the total size
          updateProgress(itemId, { totalBytes: totalSize });
        } catch (e) {
          console.warn(`[Download] Failed to get size for ${itemId}:`, e);
          // Continue anyway, we'll show indeterminate progress
        }
      }

      // Build request payload
      const request: DownloadRequest = {
        id: itemId,
        source_remote: item.source.remoteName,
        source_path: item.source.remotePath,
        destination_path: item.destinationPath,
        is_dir: item.source.isDir,
        drive_type: item.source.driveType,
        shared_drive_id: item.source.sharedDriveId ?? null,
        total_size: totalSize,
      };

      // Build settings payload
      const settingsPayload: DownloadSettingsPayload = {
        skip_existing: settings.skipExisting,
        verify_after_download: settings.verifyAfterDownload,
        bandwidth_limit: settings.bandwidthLimit,
        retry_count: settings.retryCount,
        retry_delay: settings.retryDelay,
      };

      try {
        console.log(`[Download] Setting up listeners for ${itemId}`);

        // Subscribe to progress events
        const progressUnlisten = await listen<DownloadProgressEvent>(
          `download-progress-${itemId}`,
          (event) => {
            const payload = event.payload;
            // Log every 10% or at 100%
            if (payload.percentage >= 100 || Math.floor(payload.percentage) % 10 === 0) {
              console.log(`[Download] Progress for ${itemId}: ${payload.percentage.toFixed(1)}% (${payload.bytes_transferred}/${payload.total_bytes} bytes)`);
            }
            updateProgress(itemId, {
              bytesTransferred: payload.bytes_transferred,
              totalBytes: payload.total_bytes,
              speedBytesPerSec: payload.speed_bytes_per_sec,
              eta: payload.eta,
              percentage: payload.percentage,
              filesTransferred: payload.files_transferred,
              totalFiles: payload.total_files,
              currentFile: payload.current_file,
            });
          }
        );

        // Subscribe to completion event
        const completeUnlisten = await listen<DownloadCompleteEvent>(
          `download-complete-${itemId}`,
          async (event) => {
            console.log(`[Download] ========================================`);
            console.log(`[Download] Complete event received for ${itemId}`);
            console.log(`[Download] Event payload:`, JSON.stringify(event.payload, null, 2));
            console.log(`[Download] Success: ${event.payload.success}`);
            console.log(`[Download] ========================================`);

            // Cleanup listeners first
            try {
              progressUnlisten();
              completeUnlisten();
            } catch (cleanupError) {
              console.warn(`[Download] Error during listener cleanup:`, cleanupError);
            }
            unlisteners.current.delete(itemId);
            processingIds.current.delete(itemId);

            // Refresh item from store to get latest data
            const currentItem = useDownloadStore.getState().getItemById(itemId);
            const currentSettings = useDownloadStore.getState().settings;

            // Get filename for toast notification
            const fileName = (currentItem?.source.remotePath ?? item.source.remotePath).split("/").pop() || "Download";

            if (event.payload.success) {
              // Optionally verify download - use settings from store for consistency
              // Also verify if skipExisting is enabled to validate pre-existing files
              const shouldVerify = currentSettings.verifyAfterDownload || currentSettings.skipExisting;

              if (shouldVerify) {
                console.log(`[Download] Starting verification for ${itemId}`);
                setStatus(itemId, "verifying");
                try {
                  const verifyResult = await verifyDownload(
                    itemId,
                    currentItem?.source.remoteName ?? item.source.remoteName,
                    currentItem?.source.remotePath ?? item.source.remotePath,
                    currentItem?.destinationPath ?? item.destinationPath,
                    currentItem?.source.sharedDriveId ?? item.source.sharedDriveId ?? null,
                    currentItem?.source.driveType ?? item.source.driveType
                  );
                  console.log(`[Download] Verification result for ${itemId}:`, verifyResult);
                  if (verifyResult.success) {
                    console.log(`[Download] Setting status to completed for ${itemId}`);
                    setStatus(itemId, "completed");
                    toast.success(`Download complete: ${fileName}`, {
                      description: `Verified ${verifyResult.matched} files`,
                    });
                  } else {
                    console.log(`[Download] Setting status to failed (verification) for ${itemId}`);
                    const errorMsg = `Verification failed: ${verifyResult.mismatched} mismatched, ${verifyResult.missing} missing`;
                    setStatus(itemId, "failed", errorMsg);
                    toast.error(`Download verification failed: ${fileName}`, {
                      description: errorMsg,
                    });
                  }
                } catch (e) {
                  console.error(`[Download] Verification error for ${itemId}:`, e);
                  setStatus(itemId, "failed", `Verification error: ${e}`);
                  toast.error(`Verification error: ${fileName}`, {
                    description: String(e),
                  });
                }
              } else {
                console.log(`[Download] Setting status to completed for ${itemId} (no verification)`);
                setStatus(itemId, "completed");
                toast.success(`Download complete: ${fileName}`);
              }
            } else {
              console.log(`[Download] Setting status to failed for ${itemId}: ${event.payload.error}`);
              const errorMsg = event.payload.error || "Download failed";
              setStatus(itemId, "failed", errorMsg);
              toast.error(`Download failed: ${fileName}`, {
                description: errorMsg,
              });
            }
          }
        );

        // Store cleanup function
        unlisteners.current.set(itemId, () => {
          progressUnlisten();
          completeUnlisten();
        });

        // Start the download
        console.log(`[Download] Starting download for ${itemId}`, request);
        await startDownload(request, settingsPayload);
        console.log(`[Download] Download started for ${itemId}`);
      } catch (error) {
        console.error(`[Download] Error starting download for ${itemId}:`, error);
        processingIds.current.delete(itemId);
        setStatus(itemId, "failed", String(error));

        // Cleanup any listeners
        const cleanup = unlisteners.current.get(itemId);
        if (cleanup) {
          cleanup();
          unlisteners.current.delete(itemId);
        }
      }
    },
    [settings, setStatus, updateProgress]
  );

  // Process queue when conditions change
  useEffect(() => {
    const processQueue = () => {
      while (canStartDownload()) {
        const nextItem = getNextQueuedItem();
        if (!nextItem) break;
        if (processingIds.current.has(nextItem.id)) break;

        processDownload(nextItem.id);
      }
    };

    processQueue();
  }, [queue, settings.maxConcurrentDownloads, canStartDownload, getNextQueuedItem, processDownload]);

  // Handle pause
  const handlePause = useCallback(async (id: string) => {
    try {
      await pauseDownload(id);
      useDownloadStore.getState().pauseItem(id);
    } catch (error) {
      console.error("Failed to pause download:", error);
    }
  }, []);

  // Handle resume
  const handleResume = useCallback(async (id: string) => {
    console.log(`[Download] Attempting to resume: ${id}`);
    try {
      await resumeDownload(id);
      console.log(`[Download] Resume command sent for: ${id}`);
      useDownloadStore.getState().resumeItem(id);
    } catch (error) {
      console.error(`[Download] Failed to resume download ${id}:`, error);
    }
  }, []);

  // Handle cancel
  const handleCancel = useCallback(async (id: string) => {
    try {
      await cancelDownload(id);

      // Cleanup listeners
      const cleanup = unlisteners.current.get(id);
      if (cleanup) {
        cleanup();
        unlisteners.current.delete(id);
      }
      processingIds.current.delete(id);

      useDownloadStore.getState().cancelItem(id);
    } catch (error) {
      console.error("Failed to cancel download:", error);
    }
  }, []);

  // Handle cancel all
  const handleCancelAll = useCallback(async () => {
    const activeIds = Array.from(processingIds.current);
    for (const id of activeIds) {
      await handleCancel(id);
    }
    useDownloadStore.getState().cancelAll();
  }, [handleCancel]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      unlisteners.current.forEach((cleanup) => cleanup());
      unlisteners.current.clear();
    };
  }, []);

  return {
    handlePause,
    handleResume,
    handleCancel,
    handleCancelAll,
  };
};
