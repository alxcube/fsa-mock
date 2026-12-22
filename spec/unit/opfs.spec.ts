import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  DirectoryHandle,
  FileSystem,
  SyncAccessHandle,
  type FileHandle,
} from "../../src";

const getRoot = async () =>
  (await navigator.storage.getDirectory()) as DirectoryHandle;

describe("origin private file system", () => {
  let mock: API;
  const prompt = vi.fn(() => "denied" as const);

  beforeEach(() => {
    mock = new API();
    mock.install({
      readPermission: "denied",
      readwritePermission: "denied",
      promptPermissionProvider: prompt,
    });
  });

  afterEach(() => {
    mock.uninstall();
  });

  it("should be returned by navigator.storage.getDirectory()", async () => {
    const root = await getRoot();
    expect(root).toBeInstanceOf(DirectoryHandle);
    expect(root.name).toBe("");
    expect(await root.isSameEntry(await getRoot())).toBe(true);

    const file = await root.getFileHandle("file.txt", { create: true });
    const writable = await file.createWritable();
    await writable.write("text");
    await writable.close();
    expect(mock.opfs()).toBeInstanceOf(FileSystem);
    expect(mock.opfs().getFileSize("file.txt")).toBe(4);

    mock.opfs().createFile("dir/other.txt");
    const dir = await root.getDirectoryHandle("dir");
    expect((await dir.getFileHandle("other.txt")).name).toBe("other.txt");
    expect(await root.resolve(dir)).toEqual(["dir"]);
  });

  it("should be separate from local file system", async () => {
    expect(mock.opfs()).not.toBe(mock.fs());
    mock.setPermission("", "readwrite", "granted");
    mock.createFile("dir/file.txt");
    mock.opfs().createFile("dir/file.txt");
    mock.onOpenFilePicker(() => ["dir/file.txt"]);
    const localRoot = (await showDirectoryPicker()) as DirectoryHandle;
    const [localFile] = (await showOpenFilePicker()) as [FileHandle];
    const root = await getRoot();
    const dir = await root.getDirectoryHandle("dir");
    const file = await dir.getFileHandle("file.txt");

    expect(await file.isSameEntry(localFile)).toBe(false);
    expect(await localFile.isSameEntry(file)).toBe(false);
    expect(await root.isSameEntry(localRoot)).toBe(false);
    expect(await root.resolve(localFile)).toBeNull();
    expect(await root.resolve(localRoot)).toBeNull();
    expect(await localRoot.resolve(file)).toBeNull();

    await dir.removeEntry("file.txt");
    expect(mock.exists("dir/file.txt")).toBe(true);
  });

  it("should always have granted permissions", async () => {
    mock.setPermission("", "read", "denied");
    const root = await getRoot();
    const file = await root.getFileHandle("file.txt", { create: true });
    for (const handle of [root, file]) {
      for (const mode of ["read", "readwrite"] as const) {
        expect(await handle.queryPermission({ mode })).toBe("granted");
        expect(await handle.requestPermission({ mode })).toBe("granted");
      }
    }
    await file.getFile();
    await (await file.createWritable()).close();
    await root.removeEntry("file.txt");
    expect(prompt).not.toHaveBeenCalled();
  });

  it("should validate names in the same way as local file system", async () => {
    mock.install({ invalidCharsRegex: /a/ });
    const root = await getRoot();
    await expect(root.getFileHandle("a", { create: true })).rejects.toThrow(
      TypeError
    );
  });

  it("should be empty after new installation", async () => {
    mock.opfs().createFile("file");
    mock.install();
    expect(mock.opfs().exists("file")).toBe(false);
  });

  it("should not be available when mock is not installed", () => {
    mock.uninstall();
    expect(() => mock.opfs()).toThrow(
      expect.objectContaining({ name: "InvalidStateError" })
    );
  });

  describe("createSyncAccessHandle()", () => {
    const getLocalFile = async () => {
      mock.setPermission("", "readwrite", "granted");
      mock.onSaveFilePicker(() => "file.txt");
      return (await showSaveFilePicker()) as FileHandle;
    };
    const invalidState = { name: "InvalidStateError" };

    it("should work in origin private file system", async () => {
      const root = await getRoot();
      const file = await root.getFileHandle("file.txt", { create: true });
      const syncHandle = await file.createSyncAccessHandle();
      expect(syncHandle).toBeInstanceOf(SyncAccessHandle);
      syncHandle.write(new Uint8Array([1, 2, 3]));
      syncHandle.close();
      expect(mock.opfs().getFileSize("file.txt")).toBe(3);
    });

    it("should reject with InvalidStateError for local file", async () => {
      const file = await getLocalFile();
      const error = await file.createSyncAccessHandle().catch((e) => e);
      expect(error).toBeInstanceOf(DOMException);
      expect(error).toMatchObject(invalidState);
      // No lock is left.
      await (await file.createWritable()).close();
    });

    it("should check permission first and existence last", async () => {
      const file = await getLocalFile();
      mock.fs().remove("file.txt");
      await expect(file.createSyncAccessHandle()).rejects.toMatchObject(
        invalidState
      );
      mock.setPermission("file.txt", "readwrite", "prompt");
      await expect(file.createSyncAccessHandle()).rejects.toMatchObject({
        name: "NotAllowedError",
      });
      expect(prompt).toHaveBeenCalledOnce();
    });
  });
});
