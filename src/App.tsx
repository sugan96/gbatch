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
      <main className="flex items-center justify-center min-h-screen p-8">
        <div className="flex flex-col items-center gap-6">
          <div className="w-12 h-12 border-3 border-muted border-t-primary rounded-full animate-spin" />
          <p className="text-lg font-medium text-muted-foreground">Preparing...</p>
        </div>
      </main>
    );
  }

  if (appState === "downloading") {
    const percentage = downloadProgress?.percentage ?? 0;
    const circumference = 2 * Math.PI * 45;
    const offset = circumference - (percentage / 100) * circumference;

    return (
      <main className="flex items-center justify-center min-h-screen p-8">
        <div className="flex flex-col items-center gap-6">
          <div className="relative w-32 h-32">
            <svg viewBox="0 0 100 100" className="-rotate-90 w-full h-full">
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                className="text-muted"
              />
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
                className="text-primary transition-all duration-100"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-2xl font-semibold">
              {Math.round(percentage)}%
            </span>
          </div>
          <p className="text-lg font-medium text-muted-foreground">Setting up...</p>
        </div>
      </main>
    );
  }

  if (appState === "error") {
    return (
      <main className="flex items-center justify-center min-h-screen p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-xl font-semibold">Something went wrong</p>
          <p className="text-sm text-muted-foreground max-w-xs">{error}</p>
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
        <Toaster />
        <main className="flex h-screen">
          {/* App Navigation Sidebar */}
          <div className="w-14 border-r bg-muted/30 flex flex-col items-center py-3 gap-2">
            <Button
              variant={mainView === "browser" ? "default" : "ghost"}
              size="icon"
              onClick={() => setMainView("browser")}
              title="File Browser"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                />
              </svg>
            </Button>

            <div className="relative">
              <Button
                variant={mainView === "downloads" ? "default" : "ghost"}
                size="icon"
                onClick={() => setMainView("downloads")}
                title="Downloads"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
              </Button>
              {activeDownloadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs w-5 h-5 rounded-full flex items-center justify-center font-medium">
                  {activeDownloadCount > 9 ? "9+" : activeDownloadCount}
                </span>
              )}
            </div>

            <Button
              variant={mainView === "settings" ? "default" : "ghost"}
              size="icon"
              onClick={() => setMainView("settings")}
              title="Settings"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            </Button>
          </div>

          {/* Main Content Area */}
          <div className="flex-1 flex items-center justify-center p-4">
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