import { useDownloadStore } from "@/stores/downloadStore";
import { useDownloadProcessor } from "@/hooks/useDownloadProcessor";
import { DownloadItemComponent } from "@/components/downloads/DownloadItem";
import { Button } from "@/components/ui/button";
import {
  Download,
  Pause,
  Play,
  XCircle,
  RotateCcw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Clock,
} from "lucide-react";

export const DownloadsView = () => {
  const { queue, globalPaused, clearCompleted, clearFailed, retryAllFailed } =
    useDownloadStore();

  const { handlePause, handleResume, handleCancel, handleCancelAll } =
    useDownloadProcessor();

  const handleRetry = (id: string) => {
    useDownloadStore.getState().retryItem(id);
  };

  const handleRemove = (id: string) => {
    useDownloadStore.getState().removeFromQueue(id);
  };

  const handlePauseAll = () => {
    useDownloadStore.getState().pauseAll();
  };

  const handleResumeAll = () => {
    useDownloadStore.getState().resumeAll();
  };

  // Categorize downloads
  const activeDownloads = queue.filter(
    (item) =>
      item.status === "downloading" ||
      item.status === "queued" ||
      item.status === "paused" ||
      item.status === "verifying"
  );
  const completedDownloads = queue.filter((item) => item.status === "completed");
  const failedDownloads = queue.filter(
    (item) => item.status === "failed" || item.status === "cancelled"
  );

  const hasActive = activeDownloads.length > 0;
  const hasCompleted = completedDownloads.length > 0;
  const hasFailed = failedDownloads.length > 0;
  const isEmpty = queue.length === 0;

  return (
    <div className="flex flex-col h-full w-full max-w-3xl bg-card border rounded-xl shadow-sm overflow-hidden">
      {/* Header with global controls */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-muted/10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <Download className="w-4.5 h-4.5 text-primary" />
          </div>
          <h2 className="text-lg font-semibold">Downloads</h2>
        </div>
        <div className="flex gap-2">
          {hasActive && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={globalPaused ? handleResumeAll : handlePauseAll}
              >
                {globalPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5 mr-1.5" />
                    Resume All
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 mr-1.5" />
                    Pause All
                  </>
                )}
              </Button>
              <Button variant="outline" size="sm" onClick={handleCancelAll}>
                <XCircle className="w-3.5 h-3.5 mr-1.5" />
                Cancel All
              </Button>
            </>
          )}
          {hasFailed && (
            <Button variant="outline" size="sm" onClick={retryAllFailed}>
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Retry Failed
            </Button>
          )}
          {hasCompleted && (
            <Button variant="ghost" size="sm" onClick={clearCompleted}>
              <Trash2 className="w-3.5 h-3.5 mr-1.5" />
              Clear Completed
            </Button>
          )}
          {hasFailed && (
            <Button variant="ghost" size="sm" onClick={clearFailed}>
              <Trash2 className="w-3.5 h-3.5 mr-1.5" />
              Clear Failed
            </Button>
          )}
        </div>
      </div>

      {/* Queue sections */}
      <div className="flex-1 overflow-auto p-5 space-y-6">
        {/* Active downloads */}
        {hasActive && (
          <section>
            <div className="flex items-center gap-2 mb-3">
              <Clock className="w-4 h-4 text-blue-500" />
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Active ({activeDownloads.length})
              </h3>
            </div>
            <div className="space-y-2">
              {activeDownloads.map((item) => (
                <DownloadItemComponent
                  key={item.id}
                  item={item}
                  onPause={handlePause}
                  onResume={handleResume}
                  onCancel={handleCancel}
                  onRetry={handleRetry}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </section>
        )}

        {/* Completed downloads */}
        {hasCompleted && (
          <section>
            <div className="flex items-center gap-2 mb-3">
              <CheckCircle2 className="w-4 h-4 text-green-500" />
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Completed ({completedDownloads.length})
              </h3>
            </div>
            <div className="space-y-2">
              {completedDownloads.map((item) => (
                <DownloadItemComponent
                  key={item.id}
                  item={item}
                  onPause={handlePause}
                  onResume={handleResume}
                  onCancel={handleCancel}
                  onRetry={handleRetry}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </section>
        )}

        {/* Failed downloads */}
        {hasFailed && (
          <section>
            <div className="flex items-center gap-2 mb-3">
              <AlertCircle className="w-4 h-4 text-red-500" />
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Failed ({failedDownloads.length})
              </h3>
            </div>
            <div className="space-y-2">
              {failedDownloads.map((item) => (
                <DownloadItemComponent
                  key={item.id}
                  item={item}
                  onPause={handlePause}
                  onResume={handleResume}
                  onCancel={handleCancel}
                  onRetry={handleRetry}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </section>
        )}

        {/* Empty state */}
        {isEmpty && (
          <div className="flex flex-col items-center justify-center h-full text-center py-12">
            <div className="w-20 h-20 rounded-2xl bg-muted/50 flex items-center justify-center mb-5">
              <Download className="w-10 h-10 text-muted-foreground/40" />
            </div>
            <p className="text-lg font-semibold text-foreground">No downloads yet</p>
            <p className="text-sm text-muted-foreground mt-1.5 max-w-xs">
              Select files in the browser and click Download to start
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
