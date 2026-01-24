import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  listFiles,
  listSharedDrives,
  listSharedDriveFiles,
  listSharedWithMe,
  DriveFile,
  SharedDrive,
} from "@/rclone";

interface FileBrowserProps {
  remoteName: string;
  onDisconnect: () => void;
}

type DriveView = "my-drive" | "shared-with-me" | "shared-drives";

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
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [currentPath, setCurrentPath] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<DriveView>("my-drive");
  const [sharedDrives, setSharedDrives] = useState<SharedDrive[]>([]);
  const [selectedSharedDrive, setSelectedSharedDrive] = useState<SharedDrive | null>(null);
  const [isLoadingSharedDrives, setIsLoadingSharedDrives] = useState(false);

  const loadFiles = async (path: string) => {
    setIsLoading(true);
    setError(null);

    try {
      let result: DriveFile[];

      if (activeView === "shared-with-me") {
        result = await listSharedWithMe(remoteName, path);
      } else if (selectedSharedDrive) {
        result = await listSharedDriveFiles(remoteName, selectedSharedDrive.id, path);
      } else {
        result = await listFiles(remoteName, path);
      }

      const sorted = [...result].sort((a, b) => {
        if (a.IsDir !== b.IsDir) return a.IsDir ? -1 : 1;
        return a.Name.localeCompare(b.Name);
      });
      setFiles(sorted);
      setCurrentPath(path);
    } catch (err) {
      setError(String(err));
    } finally {
      setIsLoading(false);
    }
  };

  const loadSharedDrives = async () => {
    setIsLoadingSharedDrives(true);
    setError(null);

    try {
      const drives = await listSharedDrives(remoteName);
      setSharedDrives(drives);
    } catch (err) {
      setError(String(err));
    } finally {
      setIsLoadingSharedDrives(false);
    }
  };

  useEffect(() => {
    setSelectedSharedDrive(null);
    setCurrentPath("");
    setFiles([]);

    if (activeView === "my-drive" || activeView === "shared-with-me") {
      loadFiles("");
    } else {
      loadSharedDrives();
    }
  }, [activeView, remoteName]);

  useEffect(() => {
    if (selectedSharedDrive) {
      loadFiles("");
    }
  }, [selectedSharedDrive]);

  const navigateToFolder = (folderName: string) => {
    const newPath = currentPath ? `${currentPath}/${folderName}` : folderName;
    loadFiles(newPath);
  };

  const navigateUp = () => {
    const parentPath = currentPath.split("/").slice(0, -1).join("/");
    loadFiles(parentPath);
  };

  const navigateToRoot = () => {
    loadFiles("");
  };

  const selectSharedDrive = (drive: SharedDrive) => {
    setSelectedSharedDrive(drive);
    setCurrentPath("");
  };

  const backToSharedDrivesList = () => {
    setSelectedSharedDrive(null);
    setFiles([]);
    setCurrentPath("");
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

  return (
    <div className="flex h-full max-h-full w-full max-w-5xl border rounded-lg overflow-hidden">
      {/* Sidebar */}
      <div className="w-48 shrink-0 border-r bg-muted/30 flex flex-col">
        <div className="p-3 border-b">
          <h2 className="font-semibold text-sm">Google Drive</h2>
        </div>
        <nav className="flex-1 p-2 space-y-1">
          <button
            onClick={() => setActiveView("my-drive")}
            className={`w-full text-left px-3 py-2 rounded text-sm transition-colors ${
              activeView === "my-drive"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted"
            }`}
          >
            My Drive
          </button>
          <button
            onClick={() => setActiveView("shared-with-me")}
            className={`w-full text-left px-3 py-2 rounded text-sm transition-colors ${
              activeView === "shared-with-me"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted"
            }`}
          >
            Shared with me
          </button>
          <button
            onClick={() => setActiveView("shared-drives")}
            className={`w-full text-left px-3 py-2 rounded text-sm transition-colors ${
              activeView === "shared-drives"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted"
            }`}
          >
            Shared Drives
          </button>
        </nav>
        <div className="p-2 border-t">
          <Button variant="outline" size="sm" onClick={onDisconnect} className="w-full">
            Disconnect
          </Button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 p-3 border-b text-sm">
          {activeView === "shared-drives" && selectedSharedDrive ? (
            <>
              <Button variant="ghost" size="sm" onClick={backToSharedDrivesList} className="font-medium cursor-pointer">
                Shared Drives
              </Button>
              <span className="text-muted-foreground">/</span>
              <Button variant="ghost" size="sm" onClick={navigateToRoot} className="font-medium cursor-pointer">
                {selectedSharedDrive.name}
              </Button>
              {pathSegments.map((segment, index) => (
                <span key={index} className="flex items-center gap-2">
                  <span className="text-muted-foreground">/</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const targetPath = pathSegments.slice(0, index + 1).join("/");
                      loadFiles(targetPath);
                    }}
                    className="font-medium cursor-pointer"
                  >
                    {segment}
                  </Button>
                </span>
              ))}
            </>
          ) : activeView === "shared-drives" ? (
            <span className="font-medium px-3">Shared Drives</span>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={navigateToRoot} className="font-medium cursor-pointer">
                {getViewLabel()}
              </Button>
              {pathSegments.map((segment, index) => (
                <span key={index} className="flex items-center gap-2">
                  <span className="text-muted-foreground">/</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const targetPath = pathSegments.slice(0, index + 1).join("/");
                      loadFiles(targetPath);
                    }}
                    className="font-medium cursor-pointer"
                  >
                    {segment}
                  </Button>
                </span>
              ))}
            </>
          )}
        </div>

        {error && (
          <div className="p-3 text-sm text-destructive bg-destructive/10 flex items-center gap-2">
            {error}
            <Button variant="link" size="sm" onClick={() => loadFiles(currentPath)}>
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
              <div className="flex items-center justify-center h-full text-muted-foreground">
                No shared drives available
              </div>
            ) : (
              <div className="p-4 grid gap-2">
                {sharedDrives.map((drive) => (
                  <button
                    key={drive.id}
                    onClick={() => selectSharedDrive(drive)}
                    className="flex items-center gap-3 p-3 rounded-lg border hover:bg-muted/50 transition-colors text-left"
                  >
                    <span className="text-2xl">🗂️</span>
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
                  <TableHead className="w-12"></TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="w-24 text-right">Size</TableHead>
                  <TableHead className="w-32 text-right">Modified</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {currentPath && (
                  <TableRow
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={navigateUp}
                  >
                    <TableCell className="text-lg">↩</TableCell>
                    <TableCell className="text-muted-foreground">..</TableCell>
                    <TableCell></TableCell>
                    <TableCell></TableCell>
                  </TableRow>
                )}
                {files.map((file) => (
                  <TableRow
                    key={file.Path || file.Name}
                    className={file.IsDir ? "cursor-pointer hover:bg-muted/50" : ""}
                    onClick={() => file.IsDir && navigateToFolder(file.Name)}
                  >
                    <TableCell className="text-lg">
                      {file.IsDir ? "📁" : "📄"}
                    </TableCell>
                    <TableCell className="font-medium">{file.Name}</TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatBytes(file.Size)}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatDate(file.ModTime)}
                    </TableCell>
                  </TableRow>
                ))}
                {files.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                      {activeView === "shared-with-me"
                        ? "No files shared with you"
                        : "This folder is empty"}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </div>
      </div>
    </div>
  );
};
