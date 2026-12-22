/**
 * Callbacks, which restore replaced properties. Empty when nothing is replaced.
 */
const restoreCallbacks: (() => void)[] = [];

/**
 * Replaces own property of given object, or creates it, so that restoreOriginals() brings back the exact original state.
 *
 * @param target
 * @param name
 * @param value
 */
function replaceProperty(target: object, name: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  restoreCallbacks.push(() => {
    if (original) {
      Object.defineProperty(target, name, original);
    } else {
      Reflect.deleteProperty(target, name);
    }
  });
  Object.defineProperty(target, name, {
    value,
    configurable: true,
    enumerable: original ? original.enumerable : true,
    writable: true,
  });
}

/**
 * Replaces members of global object and navigator.storage.getDirectory() method, creating them if they don't exist.
 * Members, which were replaced before, are restored first, so mocks are never taken for originals.
 *
 * @param members
 * @param getDirectory
 * @internal
 */
export function replaceOriginals(
  members: Record<string, unknown>,
  getDirectory: () => Promise<FileSystemDirectoryHandle>
) {
  restoreOriginals();
  for (const [name, value] of Object.entries(members)) {
    replaceProperty(globalThis, name, value);
  }

  // There is no 'navigator.storage' in insecure contexts and in Node, and no 'navigator' in old versions of Node.
  const navigator: { storage?: object } | undefined = globalThis.navigator;
  if (!navigator) {
    replaceProperty(globalThis, "navigator", { storage: { getDirectory } });
  } else if (!navigator.storage) {
    replaceProperty(navigator, "storage", { getDirectory });
  } else {
    replaceProperty(navigator.storage, "getDirectory", getDirectory);
  }
}

/**
 * Restores everything that was replaced by replaceOriginals(). Does nothing if there is nothing to restore.
 *
 * @internal
 */
export function restoreOriginals() {
  while (restoreCallbacks.length) {
    restoreCallbacks.pop()!();
  }
}
