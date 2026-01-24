import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listFiles,
  listSharedDrives,
  listSharedDriveFiles,
  listSharedWithMe,
  DriveFile,
} from "@/rclone";

const sortFiles = (files: DriveFile[]): DriveFile[] => {
  return [...files].sort((a, b) => {
    if (a.IsDir !== b.IsDir) return a.IsDir ? -1 : 1;
    return a.Name.localeCompare(b.Name);
  });
};

export const useMyDriveFiles = (remote: string, path: string) => {
  return useQuery({
    queryKey: ["my-drive", remote, path],
    queryFn: async () => {
      const files = await listFiles(remote, path);
      return sortFiles(files);
    },
  });
};

export const useSharedWithMeFiles = (remote: string, path: string) => {
  return useQuery({
    queryKey: ["shared-with-me", remote, path],
    queryFn: async () => {
      const files = await listSharedWithMe(remote, path);
      return sortFiles(files);
    },
  });
};

export const useSharedDriveFiles = (
  remote: string,
  driveId: string | null,
  path: string
) => {
  return useQuery({
    queryKey: ["shared-drive-files", remote, driveId, path],
    queryFn: async () => {
      if (!driveId) return [];
      const files = await listSharedDriveFiles(remote, driveId, path);
      return sortFiles(files);
    },
    enabled: !!driveId,
  });
};

export const useSharedDrives = (remote: string) => {
  return useQuery({
    queryKey: ["shared-drives", remote],
    queryFn: () => listSharedDrives(remote),
  });
};

export const useInvalidateCurrentView = () => {
  const queryClient = useQueryClient();

  return {
    invalidateMyDrive: (remote: string, path: string) => {
      queryClient.invalidateQueries({
        queryKey: ["my-drive", remote, path],
      });
    },
    invalidateSharedWithMe: (remote: string, path: string) => {
      queryClient.invalidateQueries({
        queryKey: ["shared-with-me", remote, path],
      });
    },
    invalidateSharedDriveFiles: (
      remote: string,
      driveId: string,
      path: string
    ) => {
      queryClient.invalidateQueries({
        queryKey: ["shared-drive-files", remote, driveId, path],
      });
    },
    invalidateSharedDrives: (remote: string) => {
      queryClient.invalidateQueries({
        queryKey: ["shared-drives", remote],
      });
    },
  };
};