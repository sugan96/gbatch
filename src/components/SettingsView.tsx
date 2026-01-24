import { useState, useEffect } from "react";
import { useDownloadStore } from "@/stores/downloadStore";
import { getDefaultDownloadPath } from "@/rclone";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const SettingsView = () => {
  const { settings, updateSettings } = useDownloadStore();

  const [downloadPath, setDownloadPath] = useState(settings.defaultDownloadPath);
  const [maxConcurrent, setMaxConcurrent] = useState(settings.maxConcurrentDownloads);
  const [skipExisting, setSkipExisting] = useState(settings.skipExisting);
  const [verifyDownload, setVerifyDownload] = useState(settings.verifyAfterDownload);
  const [bandwidthLimit, setBandwidthLimit] = useState(settings.bandwidthLimit || "");
  const [retryCount, setRetryCount] = useState(settings.retryCount);
  const [retryDelay, setRetryDelay] = useState(settings.retryDelay);

  // Load default download path on mount
  useEffect(() => {
    if (!settings.defaultDownloadPath) {
      getDefaultDownloadPath().then((path) => {
        setDownloadPath(path);
        updateSettings({ defaultDownloadPath: path });
      });
    }
  }, []);

  const handleSave = () => {
    updateSettings({
      defaultDownloadPath: downloadPath,
      maxConcurrentDownloads: maxConcurrent,
      skipExisting,
      verifyAfterDownload: verifyDownload,
      bandwidthLimit: bandwidthLimit || null,
      retryCount,
      retryDelay,
    });
  };

  // Auto-save on change
  useEffect(() => {
    handleSave();
  }, [downloadPath, maxConcurrent, skipExisting, verifyDownload, bandwidthLimit, retryCount, retryDelay]);

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b">
        <h2 className="text-lg font-semibold">Settings</h2>
      </div>

      <div className="flex-1 overflow-auto p-4 space-y-4">
        {/* Download Location */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Download Location</CardTitle>
            <CardDescription>
              Default folder where downloaded files will be saved
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2">
              <input
                type="text"
                value={downloadPath}
                onChange={(e) => setDownloadPath(e.target.value)}
                className="flex-1 px-3 py-2 text-sm border rounded-md bg-background"
                placeholder="/path/to/downloads"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  const path = await getDefaultDownloadPath();
                  setDownloadPath(path);
                }}
              >
                Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Concurrent Downloads */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Concurrent Downloads</CardTitle>
            <CardDescription>
              Number of files to download simultaneously
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <input
                type="range"
                min="1"
                max="5"
                value={maxConcurrent}
                onChange={(e) => setMaxConcurrent(parseInt(e.target.value))}
                className="flex-1"
              />
              <span className="w-8 text-center font-medium">{maxConcurrent}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Higher values download faster but use more bandwidth
            </p>
          </CardContent>
        </Card>

        {/* File Handling */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">File Handling</CardTitle>
            <CardDescription>
              How to handle existing files and verification
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <Checkbox
                checked={skipExisting}
                onCheckedChange={(checked) => setSkipExisting(checked as boolean)}
                className="mt-0.5"
              />
              <div>
                <p className="font-medium text-sm">Skip existing files</p>
                <p className="text-xs text-muted-foreground">
                  Don't download files that already exist in the destination
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <Checkbox
                checked={verifyDownload}
                onCheckedChange={(checked) => setVerifyDownload(checked as boolean)}
                className="mt-0.5"
              />
              <div>
                <p className="font-medium text-sm">Verify downloads</p>
                <p className="text-xs text-muted-foreground">
                  Check file integrity after download using checksums (slower but safer)
                </p>
              </div>
            </label>
          </CardContent>
        </Card>

        {/* Bandwidth Limit */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Bandwidth Limit</CardTitle>
            <CardDescription>
              Limit download speed (leave empty for unlimited)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2 items-center">
              <input
                type="text"
                value={bandwidthLimit}
                onChange={(e) => setBandwidthLimit(e.target.value)}
                className="w-32 px-3 py-2 text-sm border rounded-md bg-background"
                placeholder="e.g., 10M"
              />
              <span className="text-sm text-muted-foreground">
                Examples: 10M (10 MB/s), 500K (500 KB/s)
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Retry Settings */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Retry Settings</CardTitle>
            <CardDescription>
              How to handle failed downloads
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium">Retry attempts</label>
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={retryCount}
                  onChange={(e) => setRetryCount(parseInt(e.target.value) || 0)}
                  className="w-full mt-1 px-3 py-2 text-sm border rounded-md bg-background"
                />
              </div>
              <div>
                <label className="text-sm font-medium">Retry delay (seconds)</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={retryDelay}
                  onChange={(e) => setRetryDelay(parseInt(e.target.value) || 1)}
                  className="w-full mt-1 px-3 py-2 text-sm border rounded-md bg-background"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Failed downloads will be automatically retried up to {retryCount} times with a {retryDelay} second delay
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};