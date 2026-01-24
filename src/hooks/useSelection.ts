import { useState, useCallback, useMemo } from "react";
import { DriveFile } from "@/rclone";

/**
 * Hook for managing file selection state
 */
export const useSelection = () => {
  const [selectedItems, setSelectedItems] = useState<Map<string, DriveFile>>(
    new Map()
  );

  // Get unique key for a file
  const getFileKey = useCallback((file: DriveFile): string => {
    return file.Path || file.Name;
  }, []);

  // Toggle selection for a single file
  const toggleSelection = useCallback(
    (file: DriveFile) => {
      setSelectedItems((prev) => {
        const next = new Map(prev);
        const key = getFileKey(file);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.set(key, file);
        }
        return next;
      });
    },
    [getFileKey]
  );

  // Select a single file (replacing current selection)
  const selectOne = useCallback(
    (file: DriveFile) => {
      setSelectedItems(new Map([[getFileKey(file), file]]));
    },
    [getFileKey]
  );

  // Select all files
  const selectAll = useCallback(
    (files: DriveFile[]) => {
      setSelectedItems(new Map(files.map((f) => [getFileKey(f), f])));
    },
    [getFileKey]
  );

  // Clear selection
  const clearSelection = useCallback(() => {
    setSelectedItems(new Map());
  }, []);

  // Check if a file is selected
  const isSelected = useCallback(
    (file: DriveFile): boolean => {
      return selectedItems.has(getFileKey(file));
    },
    [selectedItems, getFileKey]
  );

  // Get selected files as array
  const getSelectedFiles = useCallback((): DriveFile[] => {
    return Array.from(selectedItems.values());
  }, [selectedItems]);

  // Get selected count
  const selectedCount = useMemo(() => selectedItems.size, [selectedItems]);

  // Check if all files are selected
  const isAllSelected = useCallback(
    (files: DriveFile[]): boolean => {
      if (files.length === 0) return false;
      return files.every((f) => selectedItems.has(getFileKey(f)));
    },
    [selectedItems, getFileKey]
  );

  // Check if some but not all files are selected
  const isSomeSelected = useCallback(
    (files: DriveFile[]): boolean => {
      if (files.length === 0) return false;
      const selectedInList = files.filter((f) =>
        selectedItems.has(getFileKey(f))
      ).length;
      return selectedInList > 0 && selectedInList < files.length;
    },
    [selectedItems, getFileKey]
  );

  // Toggle all files
  const toggleAll = useCallback(
    (files: DriveFile[]) => {
      if (isAllSelected(files)) {
        clearSelection();
      } else {
        selectAll(files);
      }
    },
    [isAllSelected, clearSelection, selectAll]
  );

  // Get total size of selected files
  const totalSelectedSize = useMemo(() => {
    return Array.from(selectedItems.values()).reduce(
      (sum, file) => sum + (file.Size > 0 ? file.Size : 0),
      0
    );
  }, [selectedItems]);

  return {
    selectedItems,
    selectedCount,
    totalSelectedSize,
    toggleSelection,
    selectOne,
    selectAll,
    clearSelection,
    isSelected,
    isAllSelected,
    isSomeSelected,
    toggleAll,
    getSelectedFiles,
  };
};