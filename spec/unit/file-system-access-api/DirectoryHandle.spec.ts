import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  DirectoryDescriptor,
  FileSystem,
  PermissionsManager,
  DirectoryHandle,
  Handle,
  FileHandle,
  DirectoryHandleFactory,
  bootstrap,
} from "../../../src";

describe("DirectoryHandle class", () => {
  let fs: FileSystem;
  let permissionsManager: PermissionsManager;
  let descriptor: DirectoryDescriptor;
  let handle: DirectoryHandle;
  let factory: DirectoryHandleFactory;

  beforeEach(() => {
    ({
      fileSystem: fs,
      directoryHandleFactory: factory,
      permissionsManager,
    } = bootstrap({
      readPermission: "granted",
      readwritePermission: "granted",
      resolveToPermission: "granted",
    }));

    descriptor = fs.getDirectoryDescriptor("")!;
    handle = factory.create(descriptor);

    fs.makeDirectory("dir1/subdir1/sub-subdir", { recursive: true });
    fs.makeDirectory("dir1/subdir2", { recursive: true });
    fs.createFile("dir1/subdir1/text.txt");
    fs.createFile("dir2/file.txt");
    fs.createFile("file-at-root.txt");
  });

  describe("'kind' property", () => {
    it("should be 'directory'", () => {
      expect(handle.kind).toBe("directory");
    });
  });

  describe("'name' property", () => {
    it("should be the last part of directory path", async () => {
      expect(handle.name).toBe(""); // root directory
      const subDir = await handle.getDirectoryHandle("dir1");
      const subDir1 = await subDir.getDirectoryHandle("subdir1");
      expect(subDir.name).toBe("dir1");
      expect(subDir1.name).toBe("subdir1");
    });
  });

  describe("[Symbol.asyncIterator]() method", () => {
    it("should call entries() and return iterable iterator", () => {
      const spy = vi.spyOn(handle, "entries");
      const iterator = handle[Symbol.asyncIterator]();
      expect(spy).toHaveBeenCalled();
      expect(iterator[Symbol.asyncIterator]).toBeTypeOf("function");
      expect(iterator.next).toBeTypeOf("function");
    });
  });

  describe("entries() method", () => {
    it("should return async iterable iterator of directory children entries", async () => {
      const names: string[] = [];
      for await (const [name, fsHandle] of handle.entries()) {
        names.push(name);
        expect(fsHandle).toBeInstanceOf(Handle);
      }
      expect(names.length).toBe(3);
      const expectedNames = ["dir1", "dir2", "file-at-root.txt"];
      expect(names.sort()).toEqual(expectedNames.sort());
    });
  });

  describe("keys() method", () => {
    it("should return async iterable iterator of directory children names", async () => {
      const names: string[] = [];
      for await (const name of handle.keys()) {
        names.push(name);
      }
      expect(names.length).toBe(3);
      const expectedNames = ["dir1", "dir2", "file-at-root.txt"];
      expect(names.sort()).toEqual(expectedNames.sort());
    });
  });

  describe("values() method", () => {
    it("should return async iterable iterator of directory children handles", async () => {
      const expectedKinds = {
        dir1: "directory",
        dir2: "directory",
        "file-at-root.txt": "file",
      };
      for await (const childHandle of handle.values()) {
        expect(childHandle).toBeInstanceOf(Handle);
        expect(childHandle.kind).toBe(
          expectedKinds[childHandle.name as keyof typeof expectedKinds]
        );
      }
    });
  });

  describe("getDirectoryHandle() method", () => {
    it("should return promise of child directory handle", async () => {
      const child = await handle.getDirectoryHandle("dir1");
      expect(child).toBeInstanceOf(DirectoryHandle);
      expect(child.name).toBe("dir1");
    });

    it("should create directory when directory doesn't exist and 'create' option is set to true", async () => {
      expect(fs.exists("dir3")).toBe(false);
      const dir3 = await handle.getDirectoryHandle("dir3", { create: true });
      expect(dir3).toBeInstanceOf(DirectoryHandle);
      expect(fs.isDirectory("dir3")).toBe(true);
    });

    it("should call queryPermission() method with 'read' mode when 'create' option is not true", async () => {
      const spy = vi.spyOn(handle, "queryPermission");
      await handle.getDirectoryHandle("dir1");
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "read" })
      );
    });

    it("should call requestPermission() method with 'readwrite' mode when 'create' option is set to true", async () => {
      const spy = vi.spyOn(handle, "requestPermission");
      await handle.getDirectoryHandle("dir1", { create: true });
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "readwrite" })
      );
    });

    it("should throw NotAllowedError DOMException when there's no granted 'read' permission and 'create' option is not set", async () => {
      permissionsManager.setState(descriptor.fullPath, "read", "denied");
      try {
        await handle.getDirectoryHandle("dir1");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should throw NotAllowedError DOMException when there's no granted 'readwrite' permission and 'create' option is set to true", async () => {
      permissionsManager.setState(descriptor.fullPath, "readwrite", "denied");
      try {
        await handle.getDirectoryHandle("dir1", { create: true });
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should throw TypeMismatchError DOMException when requested name is file", async () => {
      try {
        await handle.getDirectoryHandle("file-at-root.txt");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("TypeMismatchError");
      }
    });

    it("should throw NotFoundError DOMException when current entry doesn't exist", async () => {
      const dir1 = await handle.getDirectoryHandle("dir1");
      fs.remove("dir1", { recursive: true });
      try {
        await dir1.getDirectoryHandle("subdir1");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });

    it("should throw NotFoundError DOMException when child with given name doesn't exist and 'create' option is not set", async () => {
      try {
        await handle.getDirectoryHandle("dir3");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });

    it("should throw TypeError when name contains illegal characters", async () => {
      await expect(() =>
        handle.getDirectoryHandle("directory?")
      ).rejects.toThrow(TypeError);
    });
  });

  describe("getFileHandle() method", () => {
    it("should return promise of FileHandle", async () => {
      const fileHandle = await handle.getFileHandle("file-at-root.txt");
      expect(fileHandle).toBeInstanceOf(FileHandle);
      expect(fileHandle.name).toBe("file-at-root.txt");
    });

    it("should create file if file with given name doesn't exist and 'create' option is set to true", async () => {
      const fileName = "New File.txt";
      expect(fs.exists(fileName)).toBe(false);
      const fileHandle = await handle.getFileHandle(fileName, { create: true });
      expect(fileHandle).toBeInstanceOf(FileHandle);
      expect(fileHandle.name).toBe(fileName);
      expect(fs.isFile(fileName)).toBe(true);
    });

    it("should call queryPermission() method with 'read' mode when 'create' option is not true", async () => {
      const spy = vi.spyOn(handle, "queryPermission");
      await handle.getFileHandle("file-at-root.txt");
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "read" })
      );
    });

    it("should call requestPermission() method with 'readwrite' mode when 'create' option is set to true", async () => {
      const spy = vi.spyOn(handle, "requestPermission");
      await handle.getFileHandle("file-at-root.txt", { create: true });
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "readwrite" })
      );
    });

    it("should throw NotAllowedError DOMException when there's no granted 'read' permission and 'create' option is not set", async () => {
      permissionsManager.setState(descriptor.fullPath, "read", "denied");
      try {
        await handle.getFileHandle("file-at-root.txt");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should throw NotAllowedError DOMException when there's no granted 'readwrite' permission and 'create' option is set to true", async () => {
      permissionsManager.setState(descriptor.fullPath, "readwrite", "denied");
      try {
        await handle.getFileHandle("file-at-root.txt", { create: true });
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should throw TypeMismatchError DOMException when requested name is directory", async () => {
      try {
        await handle.getFileHandle("dir1");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("TypeMismatchError");
      }
    });

    it("should throw NotFoundError DOMException when current entry doesn't exist", async () => {
      const dir1 = await handle.getDirectoryHandle("dir1");
      fs.remove("dir1", { recursive: true });
      try {
        await dir1.getFileHandle("new-file", { create: true });
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });

    it("should throw NotFoundError DOMException when file with given name doesn't exist and 'create' option is not set", async () => {
      try {
        await handle.getFileHandle("no-file.txt");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });

    it("should throw TypeError when name is invalid", async () => {
      await expect(() => handle.getFileHandle("")).rejects.toThrow(TypeError);
    });
  });

  describe("removeEntry() method", () => {
    it("should remove file", async () => {
      const fileName = "file-at-root.txt";
      expect(fs.exists(fileName)).toBe(true);
      await handle.removeEntry(fileName);
      expect(fs.exists(fileName)).toBe(false);
    });

    it("should remove directory without children", async () => {
      const dirName = "empty-dir";
      fs.makeDirectory(dirName);
      expect(fs.exists(dirName)).toBe(true);
      await handle.removeEntry(dirName);
      expect(fs.exists(dirName)).toBe(false);
    });

    it("should remove directory recursively if 'recursive' option is set to true", async () => {
      const paths = [
        "dir1",
        "dir1/subdir1",
        "dir1/subdir1/sub-subdir",
        "dir1/subdir1/text.txt",
      ];
      paths.forEach((p) => expect(fs.exists(p)).toBe(true));
      await handle.removeEntry("dir1", { recursive: true });
      paths.forEach((p) => expect(fs.exists(p)).toBe(false));
    });

    it("should call requestPermission() method with 'readwrite' mode", async () => {
      const spy = vi.spyOn(handle, "requestPermission");
      await handle.removeEntry("file-at-root.txt");
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "readwrite" })
      );
    });

    it("should throw InvalidModificationError DOMException when trying to remove directory with children without 'recursive' option set to true", async () => {
      try {
        await handle.removeEntry("dir1");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("InvalidModificationError");
      }
    });

    it("should throw NotAllowedError DOMException when there's no granted 'readwrite' permission", async () => {
      permissionsManager.setState(descriptor.fullPath, "readwrite", "denied");
      try {
        await handle.removeEntry("file-at-root.txt");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should throw NotFoundError DOMException when current entry doesn't exist", async () => {
      const dir1 = await handle.getDirectoryHandle("dir1");
      fs.remove("dir1", { recursive: true });
      try {
        await dir1.removeEntry("subdir1", { recursive: true });
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });

    it("should throw NotFoundError DOMException when entry with given name doesn't exist", async () => {
      try {
        await handle.removeEntry("no-file.txt");
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });

    it("should throw TypeError when name contains illegal characters", async () => {
      await expect(() => handle.removeEntry("file/txt")).rejects.toThrow(
        TypeError
      );
    });
  });

  describe("resolve() method", () => {
    it("should return array of directory names from the parent handle to the specified child entry, with the name of the child entry as the last array item", async () => {
      const dir1 = await handle.getDirectoryHandle("dir1");
      const subdir1 = await dir1.getDirectoryHandle("subdir1");
      const subSubDir = await subdir1.getDirectoryHandle("sub-subdir");
      const textFile = await subdir1.getFileHandle("text.txt");
      const dir2 = await handle.getDirectoryHandle("dir2");

      expect(await handle.resolve(subSubDir)).toEqual([
        "dir1",
        "subdir1",
        "sub-subdir",
      ]);
      expect(await dir1.resolve(subSubDir)).toEqual(["subdir1", "sub-subdir"]);
      expect(await subdir1.resolve(subSubDir)).toEqual(["sub-subdir"]);
      expect(await subSubDir.resolve(subSubDir)).toEqual([]);
      expect(await subSubDir.resolve(subdir1)).toBe(null);
      expect(await dir2.resolve(subdir1)).toBe(null);
      expect(await subdir1.resolve(textFile)).toEqual(["text.txt"]);
    });
  });

  describe("permissions", () => {
    const notAllowed = { name: "NotAllowedError" };
    const states = () =>
      ["dir2", "dir2/file.txt"].map((path) => [
        permissionsManager.getState(path, "read"),
        permissionsManager.getState(path, "readwrite"),
      ]);
    let dir2: DirectoryHandle;

    beforeEach(async () => {
      dir2 = await handle.getDirectoryHandle("dir2");
    });

    const visitChildren = async () => {
      await handle.getDirectoryHandle("dir2");
      await dir2.getFileHandle("file.txt");
      for (const method of ["keys", "values", "entries"] as const) {
        for await (const _ of dir2[method]());
        for await (const _ of handle[method]());
      }
    };

    it("should not be changed by getting and listing of handles", async () => {
      permissionsManager.setState("dir2/file.txt", "read", "denied");
      const denied = states();
      await visitChildren();
      expect(states()).toEqual(denied);
      const file = await dir2.getFileHandle("file.txt");
      await expect(file.getFile()).rejects.toMatchObject(notAllowed);
    });

    it("should let the stream of child file be closed after iteration", async () => {
      permissionsManager.setState("dir2", "readwrite", "prompt");
      permissionsManager.setState("dir2/file.txt", "readwrite", "granted");
      const file = await dir2.getFileHandle("file.txt");
      const writable = await file.createWritable();
      await writable.write("abc");
      await visitChildren();
      await writable.close();
      expect(fs.getFileSize("dir2/file.txt")).toBe(3);
    });

    it("should be inherited by created children", async () => {
      permissionsManager.setState("dir2", "readwrite", "prompt");
      const file = await dir2.getFileHandle("new", { create: true });
      expect(await file.queryPermission({ mode: "readwrite" })).toBe("granted");
    });

    it("should be checked after the name and before existence", async () => {
      permissionsManager.setState("dir2", "read", "denied");
      fs.remove("dir2", { recursive: true });
      const call = (name: string) => [
        dir2.getFileHandle(name),
        dir2.getFileHandle(name, { create: true }),
        dir2.getDirectoryHandle(name),
        dir2.getDirectoryHandle(name, { create: true }),
        dir2.removeEntry(name),
      ];
      for (const result of call("a/b")) {
        await expect(result).rejects.toThrow(TypeError);
      }
      for (const result of [
        ...call("a"),
        dir2.keys().next(),
        dir2.values().next(),
        dir2.entries().next(),
      ]) {
        await expect(result).rejects.toMatchObject(notAllowed);
      }
      expect(await dir2.queryPermission()).toBe("denied");
    });

    it("should be prompted only by methods, which change the directory", async () => {
      const prompt = vi.fn(() => "granted" as const);
      permissionsManager.setPromptPermissionProvider(prompt);
      permissionsManager.setState("dir2", "read", "prompt");
      for (const result of [
        dir2.getFileHandle("file.txt"),
        dir2.getDirectoryHandle("a"),
        dir2.keys().next(),
      ]) {
        await expect(result).rejects.toMatchObject(notAllowed);
      }
      expect(prompt).not.toHaveBeenCalled();
      await dir2.removeEntry("file.txt");
      expect(prompt).toHaveBeenCalledExactlyOnceWith("readwrite", fs, "dir2");
    });
  });

  describe("location binding", () => {
    const notFound = { name: "NotFoundError" };
    let dir1: DirectoryHandle;

    beforeEach(async () => {
      dir1 = await handle.getDirectoryHandle("dir1");
    });

    it("should work with directory created again at the same path", async () => {
      fs.remove("dir1", { recursive: true });
      fs.createFile("dir1/new");
      const file = await dir1.getFileHandle("new");
      expect(await dir1.resolve(file)).toEqual(["new"]);
      expect(
        await dir1.isSameEntry(await handle.getDirectoryHandle("dir1"))
      ).toBe(true);
      await dir1.getDirectoryHandle("created", { create: true });
      expect(fs.isDirectory("dir1/created")).toBe(true);
      await dir1.removeEntry("new");
      expect(fs.exists("dir1/new")).toBe(false);
    });

    it("should reject with NotFoundError when file exists at the path", async () => {
      fs.remove("dir1", { recursive: true });
      fs.createFile("dir1");
      for (const result of [
        dir1.getFileHandle("a"),
        dir1.getFileHandle("a", { create: true }),
        dir1.getDirectoryHandle("a"),
        dir1.getDirectoryHandle("a", { create: true }),
        dir1.removeEntry("a"),
        dir1.keys().next(),
        dir1.values().next(),
        dir1.entries().next(),
      ]) {
        await expect(result).rejects.toMatchObject(notFound);
      }
      expect(fs.getChildPaths("dir1")).toEqual([]);
    });

    it("should not create directory again when it is removed while child is being created", async () => {
      const results = [
        dir1.getFileHandle("a", { create: true }),
        dir1.getDirectoryHandle("b", { create: true }),
        dir1.removeEntry("subdir1"),
      ];
      fs.remove("dir1", { recursive: true });
      for (const result of results) {
        await expect(result).rejects.toMatchObject(notFound);
      }
      expect(fs.exists("dir1")).toBe(false);
    });

    it("should resolve paths of removed entries", async () => {
      const subdir1 = await dir1.getDirectoryHandle("subdir1");
      const file = await subdir1.getFileHandle("text.txt");
      fs.remove("dir1", { recursive: true });
      expect(await handle.resolve(dir1)).toEqual(["dir1"]);
      expect(await dir1.resolve(file)).toEqual(["subdir1", "text.txt"]);
      expect(await dir1.resolve(dir1)).toEqual([]);
      expect(await subdir1.resolve(dir1)).toBe(null);
    });

    it("should not resolve handles of another file system and entries with common name prefix", async () => {
      const other = bootstrap();
      const file = other.fileSystem.createFile("dir1/file");
      expect(await dir1.resolve(other.fileHandleFactory.create(file))).toBe(
        null
      );
      fs.makeDirectory("dir10");
      const dir10 = await handle.getDirectoryHandle("dir10");
      expect(await dir1.resolve(dir10)).toBe(null);
    });

    it("should reject with TypeError when resolved value is not a handle", async () => {
      await expect(handle.resolve({} as Handle)).rejects.toThrow(TypeError);
    });
  });

  describe("entry names with path separators", () => {
    it.each(["..", ".", "", "a/b", "a\\b", "/dir1"])(
      "should reject with TypeError for '%s' even if validator allows it",
      async (name) => {
        const context = bootstrap({
          readPermission: "granted",
          readwritePermission: "granted",
          entryNameValidator: { isValidName: () => true },
        });
        const root = context.fileSystem.makeDirectory("parent/dir", {
          recursive: true,
        });
        const directory = context.directoryHandleFactory.create(root);
        const options = { create: true, recursive: true };
        for (const result of [
          directory.getFileHandle(name, options),
          directory.getDirectoryHandle(name, options),
          directory.removeEntry(name, options),
        ]) {
          await expect(result).rejects.toThrow(TypeError);
        }
        expect(context.fileSystem.getDescendantPaths("")).toEqual([
          "parent",
          "parent/dir",
        ]);
      }
    );
  });

  describe("removeEntry() method with locked files", () => {
    const lockError = { name: "NoModificationAllowedError" };

    const expectLocked = async (
      name: string,
      options?: FileSystemRemoveOptions
    ) => {
      const paths = fs.getDescendantPaths("");
      const error = await handle.removeEntry(name, options).catch((e) => e);
      expect(error).toBeInstanceOf(DOMException);
      expect(error).toMatchObject(lockError);
      expect(fs.getDescendantPaths("")).toEqual(paths);
    };

    it("should reject while file has open streams", async () => {
      const file = await handle.getFileHandle("file-at-root.txt");
      const first = await file.createWritable();
      const second = await file.createWritable();
      await expectLocked("file-at-root.txt");
      await first.close();
      await expectLocked("file-at-root.txt");
      await second.abort();
      await handle.removeEntry("file-at-root.txt");
      expect(fs.exists("file-at-root.txt")).toBe(false);
    });

    it("should reject while file has open sync access handle", async () => {
      // Sync access handles work only in OPFS.
      ({ fileSystem: fs, directoryHandleFactory: factory } = bootstrap().opfs);
      fs.createFile("file-at-root.txt");
      handle = factory.create(fs.getDirectoryDescriptor(""));
      const file = await handle.getFileHandle("file-at-root.txt");
      const syncHandle = await file.createSyncAccessHandle();
      await expectLocked("file-at-root.txt");
      syncHandle.close();
      await handle.removeEntry("file-at-root.txt");
    });

    it("should not remove anything while directory contains locked file", async () => {
      const dir1 = await handle.getDirectoryHandle("dir1");
      const subdir1 = await dir1.getDirectoryHandle("subdir1");
      const file = await subdir1.getFileHandle("text.txt");
      const writable = await file.createWritable();
      await expectLocked("dir1", { recursive: true });
      // As in Chrome, the lock is checked before emptiness of directory.
      await expectLocked("dir1");
      await handle.removeEntry("dir2", { recursive: true });
      await writable.write("abc");
      await writable.close();
      expect(fs.getFileSize("dir1/subdir1/text.txt")).toBe(3);
      await handle.removeEntry("dir1", { recursive: true });
      expect(fs.exists("dir1")).toBe(false);
    });

    it("should not restrict FileSystem.remove()", async () => {
      const file = await handle.getFileHandle("file-at-root.txt");
      const writable = await file.createWritable();
      fs.remove("file-at-root.txt");
      expect(fs.exists("file-at-root.txt")).toBe(false);
      await expect(writable.close()).rejects.toMatchObject({
        name: "NotFoundError",
      });
    });
  });

  describe("iteration", () => {
    const methods = ["keys", "values", "entries"] as const;
    const doneResult = { done: true, value: undefined };
    let dir: DirectoryHandle;

    const getName = (value: unknown): string =>
      Array.isArray(value)
        ? value[0]
        : value instanceof Handle
          ? value.name
          : (value as string);

    beforeEach(async () => {
      dir = await handle.getDirectoryHandle("iterated", { create: true });
      ["a", "b", "c", "d"].forEach((name) => fs.createFile(`iterated/${name}`));
    });

    it("should return handle of the kind, which exists at the moment of the step", async () => {
      const iterator = dir.values();
      await iterator.next();
      fs.remove("iterated/b");
      fs.makeDirectory("iterated/b");
      const { value } = await iterator.next();
      expect(value).toBeInstanceOf(DirectoryHandle);
      expect(value.name).toBe("b");
    });

    describe.each(methods)("%s()", (method) => {
      const collect = async (onStep: (name: string) => void = () => {}) => {
        const names: string[] = [];
        for await (const value of dir[method]()) {
          names.push(getName(value));
          onStep(getName(value));
        }
        return names;
      };

      it("should skip removed entries and go on", async () => {
        const names = await collect((name) => {
          if (name === "a") {
            fs.remove("iterated/b");
          }
        });
        expect(names).toEqual(["a", "c", "d"]);
      });

      it("should finish when every step creates new entry", async () => {
        const names: string[] = [];
        for await (const value of dir[method]()) {
          const name = getName(value);
          names.push(name);
          if (names.length > 10) {
            break;
          }
          await dir.getFileHandle(`${name}.bak`, { create: true });
        }
        expect(names).toEqual(["a", "b", "c", "d"]);
        expect(fs.getChildPaths("iterated").length).toBe(8);
      });

      it("should return entries which exist at the first step, and not repeat recreated ones", async () => {
        const iterator = dir[method]();
        fs.createFile("iterated/e");
        fs.remove("iterated/b");
        const names = [getName((await iterator.next()).value)];
        fs.remove("iterated/a");
        fs.createFile("iterated/a");
        fs.createFile("iterated/f");
        for await (const value of iterator) {
          names.push(getName(value));
        }
        expect(names).toEqual(["a", "c", "d", "e"]);
      });

      it("should check permission and existence on the step after the last entry", async () => {
        const iterateAll = async () => {
          const iterator = dir[method]();
          for (let i = 0; i < 4; i++) {
            await iterator.next();
          }
          return iterator;
        };
        let iterator = await iterateAll();
        permissionsManager.setState("iterated", "read", "prompt");
        await expect(iterator.next()).rejects.toMatchObject({
          name: "NotAllowedError",
        });
        permissionsManager.setState("iterated", "read", "granted");
        iterator = await iterateAll();
        fs.remove("iterated", { recursive: true });
        await expect(iterator.next()).rejects.toMatchObject({
          name: "NotFoundError",
        });
      });

      it("should not return duplicates from overlapping next() calls", async () => {
        const iterator = dir[method]();
        const results = await Promise.all(
          Array.from({ length: 6 }, () => iterator.next())
        );
        expect(results.map(({ done }) => !!done)).toEqual([
          false,
          false,
          false,
          false,
          true,
          true,
        ]);
        expect(results.slice(0, 4).map(({ value }) => getName(value))).toEqual([
          "a",
          "b",
          "c",
          "d",
        ]);
      });

      it("should finish on empty directory and stay finished", async () => {
        fs.remove("iterated", { recursive: true });
        fs.makeDirectory("iterated");
        const iterator = dir[method]();
        expect(await iterator.next()).toEqual(doneResult);
        fs.createFile("iterated/new");
        expect(await iterator.next()).toEqual(doneResult);
      });

      it.each(["empty", "not empty"])(
        "should reject with NotAllowedError without 'read' permission when directory is %s",
        async (state) => {
          if (state === "empty") {
            fs.remove("iterated", { recursive: true });
            fs.makeDirectory("iterated");
          }
          permissionsManager.setState("iterated", "read", "prompt");
          const error = await dir[method]()
            .next()
            .catch((e) => e);
          expect(error).toBeInstanceOf(DOMException);
          expect(error.name).toBe("NotAllowedError");
        }
      );

      it("should check permission on every step", async () => {
        const iterator = dir[method]();
        await iterator.next();
        permissionsManager.setState("iterated", "read", "denied");
        await expect(iterator.next()).rejects.toMatchObject({
          name: "NotAllowedError",
        });
        // Rejected iterator is finished, as WebIDL requires.
        expect(await iterator.next()).toEqual(doneResult);
      });

      it("should reject with NotFoundError when directory is removed", async () => {
        const iterator = dir[method]();
        await iterator.next();
        fs.remove("iterated", { recursive: true });
        await expect(iterator.next()).rejects.toMatchObject({
          name: "NotFoundError",
        });
        await expect(dir[method]().next()).rejects.toMatchObject({
          name: "NotFoundError",
        });
      });
    });
  });
});
