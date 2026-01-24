import { useState, useEffect } from "react";
import { useDownloadStore } from "@/stores/downloadStore";
import { getDefaultDownloadPath } from "@/rclone";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Settings,
  FolderOpen,
  Layers,
  FileCheck,
  Gauge,
  RotateCcw,
  RotateCw,
} from "lucide-react";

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
    <div className="flex flex-col h-full w-full max-w-2xl bg-card border rounded-xl shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-4 border-b bg-muted/10">
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
          <Settings className="w-4.5 h-4.5 text-primary" />
        </div>
        <h2 className="text-lg font-semibold">Settings</h2>
      </div>

      <div className="flex-1 overflow-auto p-5 space-y-4">
        {/* Download Location */}
        <Card className="border-muted/50">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-primary" />
              <CardTitle className="text-base">Download Location</CardTitle>
            </div>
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
                className="flex-1 px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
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
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Concurrent Downloads */}
        <Card className="border-muted/50">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              <CardTitle className="text-base">Concurrent Downloads</CardTitle>
            </div>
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
                className="flex-1 h-2 appearance-none bg-muted rounded-full cursor-pointer accent-primary"
              />
              <span className="w-10 h-10 flex items-center justify-center text-lg font-semibold bg-primary/10 text-primary rounded-lg">
                {maxConcurrent}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              Higher values download faster but use more bandwidth
            </p>
          </CardContent>
        </Card>

        {/* File Handling */}
        <Card className="border-muted/50">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-primary" />
              <CardTitle className="text-base">File Handling</CardTitle>
            </div>
            <CardDescription>
              How to handle existing files and verification
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-start gap-3 cursor-pointer p-3 rounded-lg hover:bg-muted/50 transition-colors -mx-3">
              <Checkbox
                checked={skipExisting}
                onCheckedChange={(checked) => setSkipExisting(checked as boolean)}
                className="mt-0.5"
              />
              <div>
                <p className="font-medium text-sm">Skip existing files</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Don't download files that already exist in the destination
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer p-3 rounded-lg hover:bg-muted/50 transition-colors -mx-3">
              <Checkbox
                checked={verifyDownload}
                onCheckedChange={(checked) => setVerifyDownload(checked as boolean)}
                className="mt-0.5"
              />
              <div>
                <p className="font-medium text-sm">Verify downloads</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Check file integrity after download using checksums (slower but safer)
                </p>
              </div>
            </label>
          </CardContent>
        </Card>

        {/* Bandwidth Limit */}
        <Card className="border-muted/50">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4 text-primary" />
              <CardTitle className="text-base">Bandwidth Limit</CardTitle>
            </div>
            <CardDescription>
              Limit download speed (leave empty for unlimited)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3 items-center">
              <input
                type="text"
                value={bandwidthLimit}
                onChange={(e) => setBandwidthLimit(e.target.value)}
                className="w-28 px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-center font-medium"
                placeholder="Unlimited"
              />
              <span className="text-sm text-muted-foreground">
                e.g., <code className="bg-muted px-1.5 py-0.5 rounded">10M</code> for 10 MB/s
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Retry Settings */}
        <Card className="border-muted/50">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <RotateCw className="w-4 h-4 text-primary" />
              <CardTitle className="text-base">Retry Settings</CardTitle>
            </div>
            <CardDescription>
              How to handle failed downloads
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium block mb-1.5">Retry attempts</label>
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={retryCount}
                  onChange={(e) => setRetryCount(parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1.5">Retry delay (sec)</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={retryDelay}
                  onChange={(e) => setRetryDelay(parseInt(e.target.value) || 1)}
                  className="w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Failed downloads will be automatically retried up to <strong>{retryCount}</strong> times with a <strong>{retryDelay}</strong> second delay
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};