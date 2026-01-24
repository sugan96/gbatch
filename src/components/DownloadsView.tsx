import { useDownloadStore } from "@/stores/downloadStore";
import { useDownloadProcessor } from "@/hooks/useDownloadProcessor";
import { DownloadItemComponent } from "@/components/downloads/DownloadItem";
import { Button } from "@/components/ui/button";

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
    <div className="flex flex-col h-full">
      {/* Header with global controls */}
      <div className="flex items-center justify-between p-4 border-b">
        <h2 className="text-lg font-semibold">Downloads</h2>
        <div className="flex gap-2">
          {hasActive && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={globalPaused ? handleResumeAll : handlePauseAll}
              >
                {globalPaused ? "Resume All" : "Pause All"}
              </Button>
              <Button variant="outline" size="sm" onClick={handleCancelAll}>
                Cancel All
              </Button>
            </>
          )}
          {hasFailed && (
            <Button variant="outline" size="sm" onClick={retryAllFailed}>
              Retry Failed
            </Button>
          )}
          {hasCompleted && (
            <Button variant="ghost" size="sm" onClick={clearCompleted}>
              Clear Completed
            </Button>
          )}
          {hasFailed && (
            <Button variant="ghost" size="sm" onClick={clearFailed}>
              Clear Failed
            </Button>
          )}
        </div>
      </div>

      {/* Queue sections */}
      <div className="flex-1 overflow-auto p-4 space-y-6">
        {/* Active downloads */}
        {hasActive && (
          <section>
            <h3 className="text-sm font-medium mb-3 text-muted-foreground">
              Active ({activeDownloads.length})
            </h3>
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
            <h3 className="text-sm font-medium mb-3 text-muted-foreground">
              Completed ({completedDownloads.length})
            </h3>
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
            <h3 className="text-sm font-medium mb-3 text-muted-foreground">
              Failed ({failedDownloads.length})
            </h3>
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
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <svg
              className="w-16 h-16 mb-4 opacity-50"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
              />
            </svg>
            <p className="text-lg font-medium">No downloads yet</p>
            <p className="text-sm mt-1">
              Select files in the browser and click Download to start
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
