import { DownloadItem as DownloadItemType, DownloadStatus } from "@/types/downloads";
import { Button } from "@/components/ui/button";
import { openFolder } from "@/rclone";

const formatBytes = (bytes: number): string => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

const formatSpeed = (bytesPerSec: number): string => {
  return `${formatBytes(bytesPerSec)}/s`;
};

interface StatusBadgeProps {
  status: DownloadStatus;
}

const StatusBadge = ({ status }: StatusBadgeProps) => {
  const colors: Record<DownloadStatus, string> = {
    queued: "bg-muted text-muted-foreground",
    downloading: "bg-blue-500/20 text-blue-600 dark:text-blue-400",
    paused: "bg-yellow-500/20 text-yellow-600 dark:text-yellow-400",
    completed: "bg-green-500/20 text-green-600 dark:text-green-400",
    failed: "bg-red-500/20 text-red-600 dark:text-red-400",
    verifying: "bg-purple-500/20 text-purple-600 dark:text-purple-400",
    cancelled: "bg-muted text-muted-foreground",
  };

  const labels: Record<DownloadStatus, string> = {
    queued: "Queued",
    downloading: "Downloading",
    paused: "Paused",
    completed: "Completed",
    failed: "Failed",
    verifying: "Verifying",
    cancelled: "Cancelled",
  };

  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${colors[status]}`}>
      {labels[status]}
    </span>
  );
};

interface DownloadItemProps {
  item: DownloadItemType;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}

export const DownloadItemComponent = ({
  item,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
}: DownloadItemProps) => {
  const fileName = item.source.remotePath.split("/").pop() || item.source.remotePath;

  const handleOpenFolder = async () => {
    try {
      // Open the destination folder
      const folderPath = item.destinationPath.split("/").slice(0, -1).join("/");
      await openFolder(folderPath || item.destinationPath);
    } catch (error) {
      console.error("Failed to open folder:", error);
    }
  };

  const isActive =
    item.status === "downloading" ||
    item.status === "paused" ||
    item.status === "queued" ||
    item.status === "verifying";

  return (
    <div className="p-3 border rounded-lg bg-card">
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-lg shrink-0">
              {item.source.isDir ? "📁" : "📄"}
            </span>
            <span className="font-medium truncate">{fileName}</span>
          </div>
          <div className="text-xs text-muted-foreground mt-1 truncate">
            {item.source.remotePath}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {item.status === "downloading" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onPause(item.id)}
              title="Pause"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
              </svg>
            </Button>
          )}
          {item.status === "paused" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onResume(item.id)}
              title="Resume"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            </Button>
          )}
          {isActive && item.status !== "verifying" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onCancel(item.id)}
              title="Cancel"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </Button>
          )}
          {(item.status === "failed" || item.status === "cancelled") && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onRetry(item.id)}
              title="Retry"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
            </Button>
          )}
          {item.status === "completed" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={handleOpenFolder}
              title="Open folder"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                />
              </svg>
            </Button>
          )}
          {!isActive && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onRemove(item.id)}
              title="Remove"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            </Button>
          )}
        </div>
      </div>

      {/* Progress bar for active downloads */}
      {(item.status === "downloading" || item.status === "paused" || item.status === "verifying") && (
        <div className="mt-3">
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            {item.totalBytes > 0 ? (
              // Determinate progress bar when we know the total
              <div
                className={`h-full transition-all duration-300 ${
                  item.status === "verifying" ? "bg-purple-500" : "bg-primary"
                }`}
                style={{ width: `${item.percentage}%` }}
              />
            ) : (
              // Indeterminate progress bar for folders with unknown size
              <div
                className={`h-full w-1/3 ${
                  item.status === "verifying" ? "bg-purple-500" : "bg-primary"
                } ${item.status === "downloading" ? "animate-pulse" : ""}`}
                style={{
                  animation: item.status === "downloading" ? "indeterminate 1.5s infinite ease-in-out" : "none",
                }}
              />
            )}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground mt-1">
            <span>
              {formatBytes(item.bytesTransferred)}
              {item.totalBytes > 0 && ` / ${formatBytes(item.totalBytes)}`}
              {item.percentage > 0 && ` (${item.percentage.toFixed(0)}%)`}
              {item.filesTransferred > 0 && ` • ${item.filesTransferred} files`}
            </span>
            {item.status === "downloading" && (
              <span>
                {formatSpeed(item.speedBytesPerSec)}
                {item.eta && ` • ETA: ${item.eta}`}
              </span>
            )}
            {item.status === "verifying" && <span>Verifying...</span>}
          </div>
        </div>
      )}

      {/* Error message */}
      {item.status === "failed" && item.error && (
        <div className="mt-2 text-xs text-red-600 dark:text-red-400 bg-red-500/10 p-2 rounded">
          {item.error}
        </div>
      )}

      {/* Footer with status and destination */}
      <div className="flex items-center justify-between mt-2">
        <StatusBadge status={item.status} />
        <span className="text-xs text-muted-foreground truncate max-w-[200px]" title={item.destinationPath}>
          → {item.destinationPath.split("/").pop()}
        </span>
      </div>
    </div>
  );
};
