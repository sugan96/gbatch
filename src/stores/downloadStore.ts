import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  DownloadItem,
  DownloadSettings,
  DownloadStatus,
  DownloadSource,
} from "@/types/downloads";

interface NewDownloadItem {
  source: DownloadSource;
  destinationPath: string;
}

interface DownloadStore {
  // Queue state
  queue: DownloadItem[];
  activeDownloadIds: string[];
  globalPaused: boolean;

  // Settings
  settings: DownloadSettings;

  // Actions - Queue management
  addToQueue: (items: NewDownloadItem[]) => string[];
  removeFromQueue: (id: string) => void;
  clearQueue: () => void;

  // Actions - Progress updates
  updateProgress: (id: string, progress: Partial<DownloadItem>) => void;
  setStatus: (id: string, status: DownloadStatus, error?: string) => void;

  // Actions - Item controls
  pauseItem: (id: string) => void;
  resumeItem: (id: string) => void;
  cancelItem: (id: string) => void;
  retryItem: (id: string) => void;

  // Actions - Queue reordering
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  moveToTop: (id: string) => void;
  moveToBottom: (id: string) => void;

  // Actions - Bulk operations
  clearCompleted: () => void;
  clearFailed: () => void;
  cancelAll: () => void;
  retryAllFailed: () => void;

  // Actions - Global controls
  pauseAll: () => void;
  resumeAll: () => void;

  // Actions - Settings
  updateSettings: (settings: Partial<DownloadSettings>) => void;

  // Selectors
  getNextQueuedItem: () => DownloadItem | undefined;
  canStartDownload: () => boolean;
  getActiveDownloads: () => DownloadItem[];
  getQueuedDownloads: () => DownloadItem[];
  getCompletedDownloads: () => DownloadItem[];
  getFailedDownloads: () => DownloadItem[];
  getItemById: (id: string) => DownloadItem | undefined;
}

const DEFAULT_SETTINGS: DownloadSettings = {
  defaultDownloadPath: "",
  maxConcurrentDownloads: 2,
  skipExisting: true,
  verifyAfterDownload: false,
  bandwidthLimit: null,
  retryCount: 3,
  retryDelay: 5,
};

export const useDownloadStore = create<DownloadStore>()(
  persist(
    (set, get) => ({
      // Initial state
      queue: [],
      activeDownloadIds: [],
      globalPaused: false,
      settings: DEFAULT_SETTINGS,

      // Add items to queue
      addToQueue: (items) => {
        const newIds: string[] = [];
        const newItems: DownloadItem[] = items.map((item) => {
          const id = crypto.randomUUID();
          newIds.push(id);
          return {
            id,
            source: item.source,
            destinationPath: item.destinationPath,
            status: "queued" as DownloadStatus,
            bytesTransferred: 0,
            totalBytes: item.source.size,
            speedBytesPerSec: 0,
            eta: null,
            percentage: 0,
            filesTransferred: 0,
            totalFiles: item.source.isDir ? 0 : 1,
            currentFile: null,
            createdAt: Date.now(),
            startedAt: null,
            completedAt: null,
            error: null,
            retryCount: 0,
          };
        });
        set((state) => ({ queue: [...state.queue, ...newItems] }));
        return newIds;
      },

      // Remove item from queue
      removeFromQueue: (id) => {
        set((state) => ({
          queue: state.queue.filter((item) => item.id !== id),
          activeDownloadIds: state.activeDownloadIds.filter((aid) => aid !== id),
        }));
      },

      // Clear entire queue
      clearQueue: () => {
        set({ queue: [], activeDownloadIds: [] });
      },

      // Update progress for an item
      updateProgress: (id, progress) => {
        set((state) => ({
          queue: state.queue.map((item) =>
            item.id === id ? { ...item, ...progress } : item
          ),
        }));
      },

      // Set status for an item
      setStatus: (id, status, error) => {
        set((state) => {
          const newActiveIds = [...state.activeDownloadIds];

          // Add to active if downloading
          if (status === "downloading" && !newActiveIds.includes(id)) {
            newActiveIds.push(id);
          }
          // Remove from active if no longer downloading
          if (status !== "downloading" && status !== "paused") {
            const idx = newActiveIds.indexOf(id);
            if (idx !== -1) newActiveIds.splice(idx, 1);
          }

          return {
            activeDownloadIds: newActiveIds,
            queue: state.queue.map((item) =>
              item.id === id
                ? {
                    ...item,
                    status,
                    error: error ?? (status === "failed" ? item.error : null),
                    startedAt:
                      status === "downloading" && !item.startedAt
                        ? Date.now()
                        : item.startedAt,
                    completedAt:
                      status === "completed" ||
                      status === "failed" ||
                      status === "cancelled"
                        ? Date.now()
                        : null,
                  }
                : item
            ),
          };
        });
      },

      // Pause an item
      pauseItem: (id) => {
        set((state) => ({
          queue: state.queue.map((item) =>
            item.id === id && item.status === "downloading"
              ? { ...item, status: "paused" as DownloadStatus }
              : item
          ),
        }));
      },

      // Resume an item
      resumeItem: (id) => {
        set((state) => ({
          queue: state.queue.map((item) =>
            item.id === id && item.status === "paused"
              ? { ...item, status: "downloading" as DownloadStatus }
              : item
          ),
        }));
      },

      // Cancel an item
      cancelItem: (id) => {
        set((state) => ({
          activeDownloadIds: state.activeDownloadIds.filter((aid) => aid !== id),
          queue: state.queue.map((item) =>
            item.id === id &&
            (item.status === "downloading" ||
              item.status === "queued" ||
              item.status === "paused")
              ? {
                  ...item,
                  status: "cancelled" as DownloadStatus,
                  completedAt: Date.now(),
                }
              : item
          ),
        }));
      },

      // Retry a failed item
      retryItem: (id) => {
        set((state) => ({
          queue: state.queue.map((item) =>
            item.id === id &&
            (item.status === "failed" || item.status === "cancelled")
              ? {
                  ...item,
                  status: "queued" as DownloadStatus,
                  error: null,
                  retryCount: item.retryCount + 1,
                  bytesTransferred: 0,
                  percentage: 0,
                  speedBytesPerSec: 0,
                  eta: null,
                  startedAt: null,
                  completedAt: null,
                }
              : item
          ),
        }));
      },

      // Reorder queue
      reorderQueue: (fromIndex, toIndex) => {
        set((state) => {
          const newQueue = [...state.queue];
          const [removed] = newQueue.splice(fromIndex, 1);
          newQueue.splice(toIndex, 0, removed);
          return { queue: newQueue };
        });
      },

      // Move item to top of queue
      moveToTop: (id) => {
        set((state) => {
          const idx = state.queue.findIndex((item) => item.id === id);
          if (idx <= 0) return state;
          const newQueue = [...state.queue];
          const [removed] = newQueue.splice(idx, 1);
          newQueue.unshift(removed);
          return { queue: newQueue };
        });
      },

      // Move item to bottom of queue
      moveToBottom: (id) => {
        set((state) => {
          const idx = state.queue.findIndex((item) => item.id === id);
          if (idx === -1 || idx === state.queue.length - 1) return state;
          const newQueue = [...state.queue];
          const [removed] = newQueue.splice(idx, 1);
          newQueue.push(removed);
          return { queue: newQueue };
        });
      },

      // Clear completed items
      clearCompleted: () => {
        set((state) => ({
          queue: state.queue.filter((item) => item.status !== "completed"),
        }));
      },

      // Clear failed items
      clearFailed: () => {
        set((state) => ({
          queue: state.queue.filter(
            (item) => item.status !== "failed" && item.status !== "cancelled"
          ),
        }));
      },

      // Cancel all active downloads
      cancelAll: () => {
        set((state) => ({
          activeDownloadIds: [],
          queue: state.queue.map((item) =>
            item.status === "downloading" ||
            item.status === "queued" ||
            item.status === "paused"
              ? {
                  ...item,
                  status: "cancelled" as DownloadStatus,
                  completedAt: Date.now(),
                }
              : item
          ),
        }));
      },

      // Retry all failed items
      retryAllFailed: () => {
        set((state) => ({
          queue: state.queue.map((item) =>
            item.status === "failed" || item.status === "cancelled"
              ? {
                  ...item,
                  status: "queued" as DownloadStatus,
                  error: null,
                  retryCount: item.retryCount + 1,
                  bytesTransferred: 0,
                  percentage: 0,
                  speedBytesPerSec: 0,
                  eta: null,
                  startedAt: null,
                  completedAt: null,
                }
              : item
          ),
        }));
      },

      // Pause all downloads
      pauseAll: () => {
        set((state) => ({
          globalPaused: true,
          queue: state.queue.map((item) =>
            item.status === "downloading"
              ? { ...item, status: "paused" as DownloadStatus }
              : item
          ),
        }));
      },

      // Resume all downloads
      resumeAll: () => {
        set((state) => ({
          globalPaused: false,
          queue: state.queue.map((item) =>
            item.status === "paused"
              ? { ...item, status: "queued" as DownloadStatus }
              : item
          ),
        }));
      },

      // Update settings
      updateSettings: (newSettings) => {
        set((state) => ({
          settings: { ...state.settings, ...newSettings },
        }));
      },

      // Get next queued item
      getNextQueuedItem: () => {
        const { queue, globalPaused } = get();
        if (globalPaused) return undefined;
        return queue.find((item) => item.status === "queued");
      },

      // Check if we can start a new download
      canStartDownload: () => {
        const { activeDownloadIds, settings, globalPaused } = get();
        return (
          !globalPaused &&
          activeDownloadIds.length < settings.maxConcurrentDownloads
        );
      },

      // Get active downloads
      getActiveDownloads: () => {
        return get().queue.filter(
          (item) => item.status === "downloading" || item.status === "paused"
        );
      },

      // Get queued downloads
      getQueuedDownloads: () => {
        return get().queue.filter((item) => item.status === "queued");
      },

      // Get completed downloads
      getCompletedDownloads: () => {
        return get().queue.filter((item) => item.status === "completed");
      },

      // Get failed downloads
      getFailedDownloads: () => {
        return get().queue.filter(
          (item) => item.status === "failed" || item.status === "cancelled"
        );
      },

      // Get item by ID
      getItemById: (id) => {
        return get().queue.find((item) => item.id === id);
      },
    }),
    {
      name: "gbatch-downloads",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        queue: state.queue,
        settings: state.settings,
        globalPaused: state.globalPaused,
      }),
    }
  )
);
