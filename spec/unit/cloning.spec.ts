import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { API, type FileHandle } from "../../src";

describe("structured cloning of mocks", () => {
  let mock: API;
  let handles: FileSystemHandle[];

  beforeEach(async () => {
    mock = new API();
    mock.install({ readwritePermission: "granted" });
    const root = await navigator.storage.getDirectory();
    handles = [
      root,
      await root.getFileHandle("file", { create: true }),
      await showDirectoryPicker(),
    ];
  });

  afterEach(() => {
    mock.uninstall();
  });

  const expectDataCloneError = (action: () => unknown) => {
    let error: unknown;
    try {
      action();
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DOMException);
    expect(error).toMatchObject({ name: "DataCloneError" });
  };

  it("should fail in structuredClone()", async () => {
    for (const handle of handles) {
      expectDataCloneError(() => structuredClone(handle));
      expectDataCloneError(() => structuredClone({ nested: [handle] }));
      expectDataCloneError(() => structuredClone(new Map([["key", handle]])));
    }
    const file = handles[1] as FileHandle;
    const writable = await file.createWritable();
    expectDataCloneError(() => structuredClone(writable));
    await writable.close();
    const syncHandle = await file.createSyncAccessHandle();
    expectDataCloneError(() => structuredClone(syncHandle));
  });

  it("should fail in postMessage()", () => {
    const { port1 } = new MessageChannel();
    for (const handle of handles) {
      expectDataCloneError(() => port1.postMessage(handle));
      expectDataCloneError(() => window.postMessage({ handle }));
    }
    port1.close();
  });

  it("should fail in IndexedDB", async () => {
    const name = "fsa-mock-cloning";
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onupgradeneeded = () => request.result.createObjectStore("store");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const store = db.transaction("store", "readwrite").objectStore("store");
      for (const handle of handles) {
        expectDataCloneError(() => store.put(handle, "key"));
        expectDataCloneError(() => store.add({ handle }, "key"));
      }
    } finally {
      db.close();
      indexedDB.deleteDatabase(name);
    }
  });

  it("should not affect comparison and serialization of handles", async () => {
    const [root] = handles;
    expect(root).toEqual(await navigator.storage.getDirectory());
    expect({ ...root }).toMatchObject({ kind: "directory" });
  });
});
