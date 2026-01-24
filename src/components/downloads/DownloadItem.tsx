import { DownloadItem as DownloadItemType, DownloadStatus } from "@/types/downloads";
import { Button } from "@/components/ui/button";
import { openFolder } from "@/rclone";
import {
  Folder,
  File,
  Pause,
  Play,
  X,
  RotateCcw,
  FolderOpen,
  Trash2,
} from "lucide-react";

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
    <div className="p-4 border rounded-xl bg-card hover:border-muted-foreground/20 transition-colors">
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-muted/50 flex items-center justify-center shrink-0">
              {item.source.isDir ? (
                <Folder className="w-4 h-4 text-primary" />
              ) : (
                <File className="w-4 h-4 text-muted-foreground" />
              )}
            </div>
            <div className="min-w-0">
              <span className="font-medium truncate block">{fileName}</span>
              <span className="text-xs text-muted-foreground truncate block">
                {item.source.remotePath}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-0.5 shrink-0">
          {item.status === "downloading" && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onPause(item.id)}
              title="Pause"
            >
              <Pause className="w-3.5 h-3.5" />
            </Button>
          )}
          {item.status === "paused" && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onResume(item.id)}
              title="Resume"
            >
              <Play className="w-3.5 h-3.5" />
            </Button>
          )}
          {isActive && item.status !== "verifying" && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onCancel(item.id)}
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
          {(item.status === "failed" || item.status === "cancelled") && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onRetry(item.id)}
              title="Retry"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
          )}
          {item.status === "completed" && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={handleOpenFolder}
              title="Open folder"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </Button>
          )}
          {!isActive && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onRemove(item.id)}
              title="Remove"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Progress bar for active downloads */}
      {(item.status === "downloading" || item.status === "paused" || item.status === "verifying") && (
        <div className="mt-3">
          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
            {item.totalBytes > 0 ? (
              // Determinate progress bar when we know the total
              <div
                className={`h-full transition-all duration-300 ease-out rounded-full ${
                  item.status === "verifying" ? "bg-purple-500" : "bg-primary"
                }`}
                style={{ width: `${item.percentage}%` }}
              />
            ) : (
              // Indeterminate progress bar for folders with unknown size
              <div
                className={`h-full w-1/3 rounded-full ${
                  item.status === "verifying" ? "bg-purple-500" : "bg-primary"
                } ${item.status === "downloading" ? "animate-pulse" : ""}`}
                style={{
                  animation: item.status === "downloading" ? "indeterminate 1.5s infinite ease-in-out" : "none",
                }}
              />
            )}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground mt-1.5 tabular-nums">
            <span>
              {formatBytes(item.bytesTransferred)}
              {item.totalBytes > 0 && ` / ${formatBytes(item.totalBytes)}`}
              {item.percentage > 0 && (
                <span className="text-foreground font-medium ml-1">
                  {item.percentage.toFixed(0)}%
                </span>
              )}
              {item.filesTransferred > 0 && ` • ${item.filesTransferred} files`}
            </span>
            {item.status === "downloading" && (
              <span className="font-medium text-foreground">
                {formatSpeed(item.speedBytesPerSec)}
                {item.eta && <span className="text-muted-foreground font-normal"> • {item.eta}</span>}
              </span>
            )}
            {item.status === "verifying" && <span className="text-purple-500 font-medium">Verifying...</span>}
          </div>
        </div>
      )}

      {/* Error message */}
      {item.status === "failed" && item.error && (
        <div className="mt-3 text-xs text-destructive bg-destructive/10 p-2.5 rounded-lg">
          {item.error}
        </div>
      )}

      {/* Footer with status and destination */}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-muted/50">
        <StatusBadge status={item.status} />
        <span className="text-xs text-muted-foreground truncate max-w-[200px]" title={item.destinationPath}>
          → {item.destinationPath.split("/").pop()}
        </span>
      </div>
    </div>
  );
};
