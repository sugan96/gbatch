import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SharedDrive } from "@/rclone";
import {
  useMyDriveFiles,
  useSharedWithMeFiles,
  useSharedDriveFiles,
  useSharedDrives,
  useInvalidateCurrentView,
} from "@/hooks/useDriveQueries";
import { useSelection } from "@/hooks/useSelection";
import { useDownloadStore } from "@/stores/downloadStore";
import { DriveType } from "@/types/downloads";
import {
  Folder,
  File,
  HardDrive,
  Users,
  FolderClosed,
  RefreshCw,
  ChevronRight,
  CornerUpLeft,
  Download,
  X,
  LogOut,
} from "lucide-react";

interface FileBrowserProps {
  remoteName: string;
  onDisconnect: () => void;
}

type DriveView = "my-drive" | "shared-with-me" | "shared-drives";

interface ViewState {
  path: string;
  selectedSharedDrive: SharedDrive | null;
}

const formatBytes = (bytes: number): string => {
  if (bytes === 0) return "—";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

const formatDate = (isoDate: string): string => {
  const date = new Date(isoDate);
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

export const FileBrowser = ({ remoteName, onDisconnect }: FileBrowserProps) => {
  const [activeView, setActiveView] = useState<DriveView>("my-drive");

  // Per-view navigation state preservation
  const [viewStates, setViewStates] = useState<Record<DriveView, ViewState>>({
    "my-drive": { path: "", selectedSharedDrive: null },
    "shared-with-me": { path: "", selectedSharedDrive: null },
    "shared-drives": { path: "", selectedSharedDrive: null },
  });

  const currentViewState = viewStates[activeView];
  const currentPath = currentViewState.path;
  const selectedSharedDrive = currentViewState.selectedSharedDrive;

  const updateViewState = (updates: Partial<ViewState>) => {
    setViewStates((prev) => ({
      ...prev,
      [activeView]: { ...prev[activeView], ...updates },
    }));
  };

  // Query hooks
  const myDriveQuery = useMyDriveFiles(
    remoteName,
    activeView === "my-drive" ? currentPath : ""
  );
  const sharedWithMeQuery = useSharedWithMeFiles(
    remoteName,
    activeView === "shared-with-me" ? currentPath : ""
  );
  const sharedDriveFilesQuery = useSharedDriveFiles(
    remoteName,
    activeView === "shared-drives" ? selectedSharedDrive?.id ?? null : null,
    activeView === "shared-drives" ? currentPath : ""
  );
  const sharedDrivesQuery = useSharedDrives(remoteName);

  const invalidate = useInvalidateCurrentView();

  // Selection state
  const selection = useSelection();
  const { addToQueue, settings } = useDownloadStore();

  // Clear selection when changing views or paths
  useEffect(() => {
    selection.clearSelection();
  }, [activeView, currentPath, selectedSharedDrive]);

  // Handle download of selected files
  const handleDownload = () => {
    const selectedFiles = selection.getSelectedFiles();
    if (selectedFiles.length === 0) return;

    const downloadPath = settings.defaultDownloadPath || "";
    if (!downloadPath) {
      alert("Please set a default download path in Settings first.");
      return;
    }

    addToQueue(
      selectedFiles.map((file) => ({
        source: {
          remoteName,
          remotePath: currentPath ? `${currentPath}/${file.Name}` : file.Name,
          isDir: file.IsDir,
          size: file.Size,
          driveType: activeView as DriveType,
          sharedDriveId: selectedSharedDrive?.id,
        },
        destinationPath: `${downloadPath}/${file.Name}`,
      }))
    );

    selection.clearSelection();
  };

  // Get current query based on active view
  const getCurrentQuery = () => {
    if (activeView === "my-drive") return myDriveQuery;
    if (activeView === "shared-with-me") return sharedWithMeQuery;
    if (activeView === "shared-drives" && selectedSharedDrive)
      return sharedDriveFilesQuery;
    return null;
  };

  const currentQuery = getCurrentQuery();
  const files = currentQuery?.data ?? [];
  const isLoading = currentQuery?.isLoading ?? false;
  const error = currentQuery?.error ? String(currentQuery.error) : null;

  const handleRefresh = () => {
    if (activeView === "my-drive") {
      invalidate.invalidateMyDrive(remoteName, currentPath);
    } else if (activeView === "shared-with-me") {
      invalidate.invalidateSharedWithMe(remoteName, currentPath);
    } else if (activeView === "shared-drives") {
      if (selectedSharedDrive) {
        invalidate.invalidateSharedDriveFiles(
          remoteName,
          selectedSharedDrive.id,
          currentPath
        );
      } else {
        invalidate.invalidateSharedDrives(remoteName);
      }
    }
  };

  const navigateToFolder = (folderName: string) => {
    const newPath = currentPath ? `${currentPath}/${folderName}` : folderName;
    updateViewState({ path: newPath });
  };

  const navigateUp = () => {
    const parentPath = currentPath.split("/").slice(0, -1).join("/");
    updateViewState({ path: parentPath });
  };

  const navigateToRoot = () => {
    updateViewState({ path: "" });
  };

  const navigateToPath = (targetPath: string) => {
    updateViewState({ path: targetPath });
  };

  const selectSharedDrive = (drive: SharedDrive) => {
    updateViewState({ selectedSharedDrive: drive, path: "" });
  };

  const backToSharedDrivesList = () => {
    updateViewState({ selectedSharedDrive: null, path: "" });
  };

  const pathSegments = currentPath ? currentPath.split("/") : [];

  const getViewLabel = () => {
    switch (activeView) {
      case "my-drive":
        return "My Drive";
      case "shared-with-me":
        return "Shared with me";
      case "shared-drives":
        return "Shared Drives";
    }
  };

  const isLoadingSharedDrives = sharedDrivesQuery.isLoading;
  const sharedDrives = sharedDrivesQuery.data ?? [];

  return (
    <div className="flex h-full max-h-full w-full max-w-5xl border rounded-xl overflow-hidden bg-card shadow-sm">
      {/* Sidebar */}
      <div className="w-52 shrink-0 border-r bg-muted/20 flex flex-col">
        <div className="p-4 border-b">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <HardDrive className="w-4 h-4 text-primary" />
            </div>
            <h2 className="font-semibold text-sm">Google Drive</h2>
          </div>
        </div>
        <nav className="flex-1 p-2 space-y-0.5">
          <button
            onClick={() => setActiveView("my-drive")}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeView === "my-drive"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            <FolderClosed className="w-4 h-4" />
            My Drive
          </button>
          <button
            onClick={() => setActiveView("shared-with-me")}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeView === "shared-with-me"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="w-4 h-4" />
            Shared with me
          </button>
          <button
            onClick={() => setActiveView("shared-drives")}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeView === "shared-drives"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            <HardDrive className="w-4 h-4" />
            Shared Drives
          </button>
        </nav>
        <div className="p-3 border-t">
          <Button variant="ghost" size="sm" onClick={onDisconnect} className="w-full justify-start text-muted-foreground hover:text-foreground">
            <LogOut className="w-4 h-4 mr-2" />
            Disconnect
          </Button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col">
        {/* Breadcrumb & Toolbar */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b bg-muted/10">
          <div className="flex items-center gap-1 min-w-0 flex-1 text-sm">
            {activeView === "shared-drives" && selectedSharedDrive ? (
              <>
                <Button variant="ghost" size="xs" onClick={backToSharedDrivesList} className="font-medium text-muted-foreground hover:text-foreground">
                  Shared Drives
                </Button>
                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50" />
                <Button variant="ghost" size="xs" onClick={navigateToRoot} className="font-medium">
                  {selectedSharedDrive.name}
                </Button>
                {pathSegments.map((segment, index) => (
                  <span key={index} className="flex items-center gap-1">
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50" />
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        const targetPath = pathSegments.slice(0, index + 1).join("/");
                        navigateToPath(targetPath);
                      }}
                      className="font-medium max-w-[150px] truncate"
                    >
                      {segment}
                    </Button>
                  </span>
                ))}
              </>
            ) : activeView === "shared-drives" ? (
              <span className="font-semibold px-2">Shared Drives</span>
            ) : (
              <>
                <Button variant="ghost" size="xs" onClick={navigateToRoot} className="font-medium">
                  {getViewLabel()}
                </Button>
                {pathSegments.map((segment, index) => (
                  <span key={index} className="flex items-center gap-1">
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50" />
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        const targetPath = pathSegments.slice(0, index + 1).join("/");
                        navigateToPath(targetPath);
                      }}
                      className="font-medium max-w-[150px] truncate"
                    >
                      {segment}
                    </Button>
                  </span>
                ))}
              </>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isLoading || isLoadingSharedDrives}
            className="shrink-0"
            title="Refresh"
          >
            <RefreshCw
              className={`w-4 h-4 ${isLoading || isLoadingSharedDrives ? "animate-spin" : ""}`}
            />
          </Button>
        </div>

        {error && (
          <div className="p-3 text-sm text-destructive bg-destructive/10 flex items-center gap-2">
            {error}
            <Button variant="link" size="sm" onClick={handleRefresh}>
              Retry
            </Button>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-auto">
          {activeView === "shared-drives" && !selectedSharedDrive ? (
            // Shared drives list
            isLoadingSharedDrives ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4">
                    <Skeleton className="h-10 w-10 rounded" />
                    <Skeleton className="h-4 flex-1 max-w-xs" />
                  </div>
                ))}
              </div>
            ) : sharedDrives.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3">
                <HardDrive className="w-12 h-12 opacity-30" />
                <p className="text-sm">No shared drives available</p>
              </div>
            ) : (
              <div className="p-4 grid gap-2">
                {sharedDrives.map((drive) => (
                  <button
                    key={drive.id}
                    onClick={() => selectSharedDrive(drive)}
                    className="flex items-center gap-3 p-3 rounded-lg border hover:bg-muted/50 hover:border-primary/30 transition-all text-left group"
                  >
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                      <HardDrive className="w-5 h-5 text-primary" />
                    </div>
                    <span className="font-medium">{drive.name}</span>
                  </button>
                ))}
              </div>
            )
          ) : isLoading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-5 w-5" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-24" />
                </div>
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={selection.isAllSelected(files)}
                      onCheckedChange={() => selection.toggleAll(files)}
                      aria-label="Select all"
                    />
                  </TableHead>
                  <TableHead className="w-10"></TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="w-24 text-right">Size</TableHead>
                  <TableHead className="w-32 text-right">Modified</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {currentPath && (
                  <TableRow
                    className="cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={navigateUp}
                  >
                    <TableCell></TableCell>
                    <TableCell>
                      <CornerUpLeft className="w-4 h-4 text-muted-foreground" />
                    </TableCell>
                    <TableCell className="text-muted-foreground">..</TableCell>
                    <TableCell></TableCell>
                    <TableCell></TableCell>
                  </TableRow>
                )}
                {files.map((file) => (
                  <TableRow
                    key={file.Path || file.Name}
                    className={`${file.IsDir ? "cursor-pointer" : ""} ${
                      selection.isSelected(file) ? "bg-primary/5" : ""
                    } hover:bg-muted/50 transition-colors`}
                    onClick={() => file.IsDir && navigateToFolder(file.Name)}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selection.isSelected(file)}
                        onCheckedChange={() => selection.toggleSelection(file)}
                        aria-label={`Select ${file.Name}`}
                      />
                    </TableCell>
                    <TableCell>
                      {file.IsDir ? (
                        <Folder className="w-4 h-4 text-primary" />
                      ) : (
                        <File className="w-4 h-4 text-muted-foreground" />
                      )}
                    </TableCell>
                    <TableCell className="font-medium">{file.Name}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">
                      {formatBytes(file.Size)}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">
                      {formatDate(file.ModTime)}
                    </TableCell>
                  </TableRow>
                ))}
                {files.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12">
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <Folder className="w-10 h-10 opacity-30" />
                        <p className="text-sm">
                          {activeView === "shared-with-me"
                            ? "No files shared with you"
                            : "This folder is empty"}
                        </p>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Selection action bar */}
        {selection.selectedCount > 0 && (
          <div className="border-t bg-primary/5 p-3 flex items-center justify-between">
            <span className="text-sm font-medium">
              {selection.selectedCount} item{selection.selectedCount !== 1 ? "s" : ""} selected
              {selection.totalSelectedSize > 0 && (
                <span className="text-muted-foreground font-normal ml-2">
                  ({formatBytes(selection.totalSelectedSize)})
                </span>
              )}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={selection.clearSelection}>
                <X className="w-4 h-4 mr-1" />
                Cancel
              </Button>
              <Button size="sm" onClick={handleDownload}>
                <Download className="w-4 h-4 mr-1" />
                Download
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};