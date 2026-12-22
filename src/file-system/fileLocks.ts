import type { FileDescriptor } from "./FileSystem";
import { throwNoModificationAllowedError } from "../errorHelpers";

/**
 * Locks of files: number of shared locks or "exclusive". Files without locks are not in the map. Locks belong to file
 * descriptors, not to paths, so the file, which is created again at the same path, is not locked.
 */
const locks = new WeakMap<FileDescriptor, number | "exclusive">();

/**
 * Takes lock on given file and returns function, which releases it. Only the first call of returned function has effect.
 * Throws 'NoModificationAllowedError' DOMException if file has exclusive lock, or if it has any lock and exclusive one
 * is requested.
 *
 * @param descriptor
 * @param mode
 */
export function takeLock(
  descriptor: FileDescriptor,
  mode: "exclusive" | "shared"
): () => void {
  const lock = locks.get(descriptor) ?? 0;
  if (lock === "exclusive" || (lock && mode === "exclusive")) {
    throwNoModificationAllowedError();
  }
  locks.set(descriptor, mode === "exclusive" ? mode : lock + 1);

  let isReleased = false;
  return () => {
    if (isReleased) {
      return;
    }
    isReleased = true;
    const current = locks.get(descriptor);
    if (typeof current === "number" && current > 1) {
      locks.set(descriptor, current - 1);
    } else {
      locks.delete(descriptor);
    }
  };
}

/**
 * Checks if given file has any lock.
 *
 * @param descriptor
 */
export function isLocked(descriptor: FileDescriptor): boolean {
  return locks.has(descriptor);
}
