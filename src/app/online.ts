import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/** The browser's online state as the query client sees it (queries pause while offline). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
  );
}
