import { useEffect, useState } from "react";
import { checkRclone, downloadRclone, DownloadProgress, listRemotes, deleteRemote, RemoteInfo } from "./rclone";
import { ConnectDrive } from "./components/ConnectDrive";
import { FileBrowser } from "./components/FileBrowser";
import { DownloadsView } from "./components/DownloadsView";
import { SettingsView } from "./components/SettingsView";
import { Button } from "./components/ui/button";
import { Toaster } from "./components/ui/sonner";
import { useDownloadProcessor } from "./hooks/useDownloadProcessor";
import { useDownloadStore } from "./stores/downloadStore";
import { FolderOpen, Download, Settings, Loader2, AlertCircle } from "lucide-react";

type AppState = "initializing" | "downloading" | "connect" | "browsing" | "error";
type MainView = "browser" | "downloads" | "settings";

const App = () => {
  const [appState, setAppState] = useState<AppState>("initializing");
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectedRemote, setConnectedRemote] = useState<string | null>(null);
  const [mainView, setMainView] = useState<MainView>("browser");

  // Initialize download processor at app level
  useDownloadProcessor();

  // Get active download count for badge
  const activeDownloadCount = useDownloadStore((state) =>
    state.queue.filter(
      (item) =>
        item.status === "downloading" ||
        item.status === "queued" ||
        item.status === "paused" ||
        item.status === "verifying"
    ).length
  );

  useEffect(() => {
    initializeApp();
  }, []);

  const initializeApp = async () => {
    setAppState("initializing");
    setError(null);

    try {
      const status = await checkRclone();

      if (!status.installed) {
        setAppState("downloading");
        const newStatus = await downloadRclone((progress) => {
          setDownloadProgress(progress);
        });

        if (!newStatus.installed) {
          setError("Installation failed");
          setAppState("error");
          return;
        }
      }

      const remotes = await listRemotes();
      const gdriveRemote = remotes.find((r) => r.startsWith("gdrive"));

      if (gdriveRemote) {
        setConnectedRemote(gdriveRemote);
        setAppState("browsing");
      } else {
        setAppState("connect");
      }
    } catch (err) {
      setError(String(err));
      setAppState("error");
    }
  };

  const handleConnected = (remote: RemoteInfo) => {
    setConnectedRemote(remote.name);
    setAppState("browsing");
  };

  const handleDisconnect = async () => {
    if (!connectedRemote) return;

    try {
      await deleteRemote(connectedRemote);
      setConnectedRemote(null);
      setAppState("connect");
    } catch (err) {
      setError(String(err));
    }
  };

  if (appState === "initializing") {
    return (
      <main className="flex items-center justify-center min-h-screen p-8 bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
            </div>
          </div>
          <div className="text-center">
            <p className="text-lg font-semibold">Preparing</p>
            <p className="text-sm text-muted-foreground">Setting up your workspace...</p>
          </div>
        </div>
      </main>
    );
  }

  if (appState === "downloading") {
    const percentage = downloadProgress?.percentage ?? 0;
    const circumference = 2 * Math.PI * 42;
    const offset = circumference - (percentage / 100) * circumference;

    return (
      <main className="flex items-center justify-center min-h-screen p-8 bg-background">
        <div className="flex flex-col items-center gap-6">
          <div className="relative w-28 h-28">
            <svg viewBox="0 0 100 100" className="-rotate-90 w-full h-full">
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                className="text-muted/30"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                strokeLinecap="round"
                className="text-primary transition-all duration-200 ease-out"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-2xl font-bold tabular-nums">
              {Math.round(percentage)}%
            </span>
          </div>
          <div className="text-center">
            <p className="text-lg font-semibold">Installing Components</p>
            <p className="text-sm text-muted-foreground">This will only take a moment...</p>
          </div>
        </div>
      </main>
    );
  }

  if (appState === "error") {
    return (
      <main className="flex items-center justify-center min-h-screen p-8 bg-background">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-destructive/10 flex items-center justify-center">
            <AlertCircle className="w-8 h-8 text-destructive" />
          </div>
          <div>
            <p className="text-xl font-semibold">Something went wrong</p>
            <p className="text-sm text-muted-foreground mt-2">{error}</p>
          </div>
          <Button onClick={initializeApp} className="mt-2">
            Try Again
          </Button>
        </div>
      </main>
    );
  }

  if (appState === "connect") {
    return (
      <main className="flex items-center justify-center min-h-screen p-8">
        <ConnectDrive onConnected={handleConnected} />
      </main>
    );
  }

  if (appState === "browsing" && connectedRemote) {
    return (
      <>
        <Toaster richColors closeButton />
        <main className="flex h-screen bg-background">
          {/* App Navigation Sidebar */}
          <nav className="w-16 border-r bg-muted/20 flex flex-col items-center py-4 gap-1">
            <div className="flex flex-col gap-1">
              <Button
                variant={mainView === "browser" ? "secondary" : "ghost"}
                size="icon"
                onClick={() => setMainView("browser")}
                title="File Browser"
                className="w-10 h-10"
              >
                <FolderOpen className="w-5 h-5" />
              </Button>

              <div className="relative">
                <Button
                  variant={mainView === "downloads" ? "secondary" : "ghost"}
                  size="icon"
                  onClick={() => setMainView("downloads")}
                  title="Downloads"
                  className="w-10 h-10"
                >
                  <Download className="w-5 h-5" />
                </Button>
                {activeDownloadCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center font-semibold shadow-sm">
                    {activeDownloadCount > 99 ? "99+" : activeDownloadCount}
                  </span>
                )}
              </div>

              <Button
                variant={mainView === "settings" ? "secondary" : "ghost"}
                size="icon"
                onClick={() => setMainView("settings")}
                title="Settings"
                className="w-10 h-10"
              >
                <Settings className="w-5 h-5" />
              </Button>
            </div>
          </nav>

          {/* Main Content Area */}
          <div className="flex-1 flex items-center justify-center p-6">
            {mainView === "browser" && (
              <FileBrowser remoteName={connectedRemote} onDisconnect={handleDisconnect} />
            )}
            {mainView === "downloads" && <DownloadsView />}
            {mainView === "settings" && <SettingsView />}
          </div>
        </main>
      </>
    );
  }

  return null;
};

export default App;