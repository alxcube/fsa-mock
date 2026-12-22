import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  basename,
  FileDescriptor,
  FileSystem,
  SyncAccessHandle,
  PermissionsManager,
  FileHandle,
  WritableFileStream,
  FileHandleFactory,
  DefaultEntryNameValidator,
  DirectoryHandleFactory,
  bootstrap,
} from "../../../src";

describe("FileHandle class", () => {
  let fs: FileSystem;
  let permissionsManager: PermissionsManager;
  let descriptor: FileDescriptor;
  let factory: FileHandleFactory;
  let handle: FileHandle;
  const path = "path/to/file.txt";

  beforeEach(() => {
    ({
      fileSystem: fs,
      permissionsManager,
      fileHandleFactory: factory,
    } = bootstrap().opfs); // Sync access handles work only in OPFS.

    descriptor = fs.createFile(path);
    fs.writeFile(descriptor, new Uint8Array([1, 2, 3]).buffer);
    handle = factory.create(descriptor);
  });

  describe("'kind' property", () => {
    it("should be 'file'", () => {
      expect(handle.kind).toBe("file");
    });
  });

  describe("'name' property", () => {
    it("should be the last segment of path", () => {
      expect(handle.name).toBe(basename(path));
    });
  });

  describe("getFile() method", () => {
    it("should return promise of File", async () => {
      const file = await handle.getFile();
      expect(file).toBeInstanceOf(File);
      expect(file.name).toBe("file.txt");
      expect(file.size).toBe(3);
      const buffer = await file.arrayBuffer();
      expect(new Uint8Array(buffer)).toEqual(new Uint8Array([1, 2, 3]));
    });

    it("should reject with NotAllowedError DOMException when 'read' permission is not 'granted'", async () => {
      permissionsManager.setState(descriptor.fullPath, "read", "prompt");
      try {
        await handle.getFile();
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should reject with NotFoundError DOMException when file is not found", async () => {
      fs.remove(descriptor.fullPath);
      try {
        await handle.getFile();
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });
  });

  describe("getFile().type", () => {
    // Values are the same as native ones in Chrome.
    it.each([
      ["file.txt", "text/plain"],
      ["FILE.TXT", "text/plain"],
      ["page.min.html", "text/html"],
      ["data.json", "application/json"],
      [".png", "image/png"],
      ["photo.jpg", "image/jpeg"],
      ["archive.gz", "application/gzip"],
      ["archive.tar.gz", ""],
      ["file.unknown", ""],
      ["file.constructor", ""],
      ["file.png.", ""],
      ["txt", ""],
    ])("should be derived from extension of %s", async (name, type) => {
      const file = await factory.create(fs.createFile(name)).getFile();
      expect(file.type).toBe(type);
    });
  });

  describe("createSyncAccessHandle() method", () => {
    it("should return instance of SyncAccessHandle", async () => {
      const syncAccessHandle = await handle.createSyncAccessHandle();
      expect(syncAccessHandle).toBeInstanceOf(SyncAccessHandle);
    });

    it("should request 'readwrite' permission and reject with NotAllowedError DOMException when it is not granted", async () => {
      permissionsManager.setState(descriptor.fullPath, "read", "prompt");
      const prompt = vi.fn(() => "denied" as const);
      permissionsManager.setPromptPermissionProvider(prompt);
      try {
        await handle.createSyncAccessHandle();
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should reject with NotFoundError DOMException when file is not found", async () => {
      fs.remove(descriptor.fullPath);
      try {
        await handle.createSyncAccessHandle();
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });
  });

  describe("createWritable() method", () => {
    it("should return promise of instance of WritableFileStream", async () => {
      const writable = await handle.createWritable();
      expect(writable).toBeInstanceOf(WritableFileStream);
    });

    it("should request 'readwrite' permission and reject with NotAllowedError DOMException when it is not granted", async () => {
      permissionsManager.setState(descriptor.fullPath, "read", "prompt");
      const prompt = vi.fn(() => "denied" as const);
      permissionsManager.setPromptPermissionProvider(prompt);
      try {
        await handle.createWritable();
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotAllowedError");
      }
    });

    it("should reject with NotFoundError DOMException when file is not found", async () => {
      fs.remove(descriptor.fullPath);
      try {
        await handle.createWritable();
        expect.fail("Should throw DOMException");
      } catch (e) {
        expect(e).toBeInstanceOf(DOMException);
        expect((e as DOMException).name).toBe("NotFoundError");
      }
    });
  });

  describe("permission checks", () => {
    const notAllowed = { name: "NotAllowedError" };
    const writeMethods = ["createWritable", "createSyncAccessHandle"] as const;

    it.each(writeMethods)(
      "should prompt for 'readwrite' in %s()",
      async (method) => {
        const prompt = vi.fn(() => "granted" as const);
        permissionsManager.setPromptPermissionProvider(prompt);
        permissionsManager.setState(path, "readwrite", "prompt");
        await (await handle[method]()).close();
        expect(prompt).toHaveBeenCalledExactlyOnceWith("readwrite", fs, path);
      }
    );

    it("should not prompt in getFile()", async () => {
      const prompt = vi.fn(() => "granted" as const);
      permissionsManager.setPromptPermissionProvider(prompt);
      permissionsManager.setState(path, "read", "prompt");
      await expect(handle.getFile()).rejects.toMatchObject(notAllowed);
      expect(prompt).not.toHaveBeenCalled();
    });

    it("should be made before the check of existence", async () => {
      permissionsManager.setState(path, "read", "denied");
      fs.remove(path);
      for (const method of ["getFile", ...writeMethods] as const) {
        await expect(handle[method]()).rejects.toMatchObject(notAllowed);
      }
    });

    it("should return state for handle of removed entry", async () => {
      fs.remove(path);
      expect(await handle.queryPermission()).toBe("granted");
      permissionsManager.setState(path, "readwrite", "prompt");
      expect(await handle.requestPermission({ mode: "readwrite" })).toBe(
        "granted"
      );
    });

    it("should locate the file after the prompt", async () => {
      for (const method of writeMethods) {
        permissionsManager.setState(path, "readwrite", "prompt");
        permissionsManager.setPromptPermissionProvider(async () => {
          fs.remove(path);
          return "granted" as const;
        });
        await expect(handle[method]()).rejects.toMatchObject({
          name: "NotFoundError",
        });
        fs.createFile(path);
      }
      (await handle.createSyncAccessHandle()).close();
    });
  });

  describe("isSameEntry() method", () => {
    it("should return true if handles has same file descriptor", async () => {
      const sameEntry = factory.create(descriptor);
      const differentEntry = factory.create(fs.createFile("other.txt"));
      expect(await handle.isSameEntry(sameEntry)).toBe(true);
      expect(await handle.isSameEntry(differentEntry)).toBe(false);
      expect(await handle.isSameEntry(handle)).toBe(true);
    });
  });

  describe("queryPermission() method", () => {
    it("should return permission state of given handle", async () => {
      expect(await handle.queryPermission()).toBe("granted");
      expect(await handle.queryPermission({ mode: "readwrite" })).toBe(
        "granted"
      );
      permissionsManager.setState(descriptor.fullPath, "readwrite", "prompt");
      expect(await handle.queryPermission({ mode: "readwrite" })).toBe(
        "prompt"
      );
    });

    it("should throw TypeError when 'mode' is other than 'read' of 'readwrite", async () => {
      await expect(() =>
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        handle.queryPermission({ mode: "write" })
      ).rejects.toThrow(TypeError);
    });
  });

  describe("requestPermission() method", () => {
    it("should call permission manager requestPermission() method and return promise of permission state", async () => {
      permissionsManager.setState(descriptor.fullPath, "readwrite", "prompt");
      const spy = vi.spyOn(permissionsManager, "requestPermission");
      permissionsManager.setPromptPermissionProvider(() => "denied");
      expect(await handle.requestPermission({ mode: "readwrite" })).toBe(
        "denied"
      );
      expect(spy).toHaveBeenCalledOnce();
    });
  });

  describe("getDescriptor() method", () => {
    it("should return file descriptor", () => {
      expect(handle.getDescriptor()).toBe(descriptor);
    });
  });

  describe("location binding", () => {
    const notFound = { name: "NotFoundError" };
    const getText = async () => (await handle.getFile()).text();
    const recreate = (text: string) => {
      fs.remove(path);
      const newDescriptor = fs.createFile(path);
      fs.writeFile(newDescriptor, new TextEncoder().encode(text));
      return newDescriptor;
    };

    it("should work with file created again at the same path", async () => {
      const newDescriptor = recreate("new");
      expect(await getText()).toBe("new");
      expect(handle.getDescriptor()).toBe(newDescriptor);

      const writable = await handle.createWritable({ keepExistingData: true });
      await writable.write("N");
      await writable.close();
      expect(await getText()).toBe("New");

      const syncHandle = await handle.createSyncAccessHandle();
      expect(syncHandle.getSize()).toBe(3);
      syncHandle.close();
    });

    it("should use modification date of the new file", async () => {
      recreate("new").lastModified = 12345;
      expect((await handle.getFile()).lastModified).toBe(12345);
    });

    it("should reject with NotFoundError when directory exists at the path", async () => {
      fs.remove(path);
      fs.makeDirectory(path);
      await expect(handle.getFile()).rejects.toMatchObject(notFound);
      await expect(handle.createWritable()).rejects.toMatchObject(notFound);
      await expect(handle.createSyncAccessHandle()).rejects.toMatchObject(
        notFound
      );
      expect(fs.isDirectory(path)).toBe(true);
      expect(handle.getDescriptor()).toBe(descriptor);
    });

    it("should reject when file is removed while permission is checked", async () => {
      for (const method of [
        "getFile",
        "createWritable",
        "createSyncAccessHandle",
      ] as const) {
        const result = handle[method]();
        fs.remove(path);
        await expect(result).rejects.toMatchObject(notFound);
        fs.createFile(path);
      }
    });

    it("should be the same entry as handle of the same kind and path", async () => {
      const newHandle = factory.create(recreate("new"));
      expect(await handle.isSameEntry(newHandle)).toBe(true);
      fs.remove(path);
      expect(await handle.isSameEntry(newHandle)).toBe(true);
    });

    it("should not be the same entry as handle of another kind or file system", async () => {
      fs.remove(path);
      const other = bootstrap();
      const directoryFactory = new DirectoryHandleFactory(
        factory,
        new DefaultEntryNameValidator(),
        fs,
        permissionsManager
      );
      const directory = directoryFactory.create(fs.makeDirectory(path));
      expect(await handle.isSameEntry(directory)).toBe(false);
      expect(await directory.isSameEntry(handle)).toBe(false);
      expect(
        await handle.isSameEntry(
          other.fileHandleFactory.create(other.fileSystem.createFile(path))
        )
      ).toBe(false);
    });
  });

  describe("locks", () => {
    const lockError = { name: "NoModificationAllowedError" };

    const expectUnlocked = async () => {
      (await handle.createSyncAccessHandle()).close();
    };
    const expectLocked = async () => {
      const error = await handle.createSyncAccessHandle().catch((e) => e);
      expect(error).toBeInstanceOf(DOMException);
      expect(error).toMatchObject(lockError);
    };

    it("should allow multiple writable streams, but not sync access handle with them", async () => {
      const first = await handle.createWritable();
      const second = await handle.createWritable();
      await expectLocked();
      await first.close();
      await expectLocked();
      await second.abort();
      await expectUnlocked();
    });

    it("should allow only one sync access handle and no streams with it", async () => {
      const syncHandle = await handle.createSyncAccessHandle();
      await expectLocked();
      const error = await handle.createWritable().catch((e) => e);
      expect(error).toBeInstanceOf(DOMException);
      expect(error).toMatchObject(lockError);
      syncHandle.close();
      await (await handle.createWritable()).close();
      await expectUnlocked();
    });

    it("should release the lock of sync access handle only once", async () => {
      const first = await handle.createSyncAccessHandle();
      first.close();
      const second = await handle.createSyncAccessHandle();
      first.close();
      await expectLocked();
      second.close();
      await expectUnlocked();
    });

    it("should grant only one of concurrent exclusive locks", async () => {
      const results = await Promise.allSettled([
        handle.createSyncAccessHandle(),
        handle.createSyncAccessHandle(),
        handle.createWritable(),
      ]);
      expect(results.map(({ status }) => status)).toEqual([
        "fulfilled",
        "rejected",
        "rejected",
      ]);
    });

    it("should share the lock between handles of the same file", async () => {
      const writable = await factory.create(descriptor).createWritable();
      await expectLocked();
      await writable.close();
      await expectUnlocked();
    });

    it("should not lock reading and other files", async () => {
      const syncHandle = await handle.createSyncAccessHandle();
      await expect(handle.getFile()).resolves.toBeInstanceOf(File);
      const other = factory.create(fs.createFile("path/to/other"));
      (await other.createSyncAccessHandle()).close();
      syncHandle.close();
    });

    it.each<[string, (stream: FileSystemWritableFileStream) => unknown]>([
      ["failed write()", (s) => s.write({ type: "seek" })],
      ["lack of space", (s) => s.truncate(2 ** 52)],
      [
        "failed write() during abort()",
        (s) => {
          const writer = s.getWriter();
          writer.closed.catch(() => {});
          const written = writer.write({ type: "seek" });
          return Promise.all([written, writer.abort()]);
        },
      ],
      [
        "write() without permission",
        (s) => {
          permissionsManager.setState(path, "readwrite", "denied");
          return s.write("a");
        },
      ],
      [
        "close() without permission",
        (s) => {
          permissionsManager.setState(path, "readwrite", "denied");
          return s.close();
        },
      ],
      [
        "close() without space",
        async (s) => {
          await s.write(new Uint8Array(10));
          fs.setTotalDiskSpace(5);
          return s.close();
        },
      ],
      [
        "failed pipeTo()",
        (s) =>
          new ReadableStream({
            start: (controller) => controller.error(new Error("source error")),
          }).pipeTo(s),
      ],
    ])("should release the lock after %s", async (_, fail) => {
      const writable = await handle.createWritable();
      const second = await handle.createWritable();
      await expect(fail(writable)).rejects.toBeDefined();
      await writable.abort().catch(() => {});
      await writable.close().catch(() => {});
      fs.setTotalDiskSpace(Infinity);
      permissionsManager.setState(path, "readwrite", "granted");
      // Every stream releases only its own lock.
      await expectLocked();
      await second.close();
      await expectUnlocked();
    });

    it("should keep the lock after rejected chunk, which doesn't break the stream", async () => {
      const writable = await handle.createWritable();
      await expect(
        writable.write({} as FileSystemWriteChunkType)
      ).rejects.toThrow(TypeError);
      await expectLocked();
      await writable.close();
      await expectUnlocked();
    });

    it("should not take the lock when creation fails", async () => {
      permissionsManager.setPromptPermissionProvider(() => "denied");
      for (const method of [
        "createWritable",
        "createSyncAccessHandle",
      ] as const) {
        permissionsManager.setState(path, "readwrite", "prompt");
        await expect(handle[method]()).rejects.toMatchObject({
          name: "NotAllowedError",
        });
      }
      permissionsManager.setState(path, "readwrite", "granted");
      await expectUnlocked();
    });

    describe("file removed outside", () => {
      const notFound = { name: "NotFoundError" };
      const replaceFile = () => {
        fs.remove(path);
        fs.writeFile(fs.createFile(path), new Uint8Array([7]));
      };
      const expectNewFileIntact = () => {
        const contents = fs.readFile(fs.getFileDescriptor(path)!);
        expect(new Uint8Array(contents)).toEqual(new Uint8Array([7]));
      };

      it("should not lock the new file", async () => {
        const old = await handle.createSyncAccessHandle();
        replaceFile();
        const current = await handle.createSyncAccessHandle();
        old.close();
        await expectLocked();
        current.close();
        await expectUnlocked();
      });

      it.each<[string, (stream: FileSystemWritableFileStream) => unknown]>([
        ["write()", (s) => s.write("a")],
        ["seek()", (s) => s.seek(0)],
        ["truncate()", (s) => s.truncate(0)],
        ["close()", (s) => s.close()],
      ])("should fail %s of old stream", async (_, operation) => {
        const writable = await handle.createWritable();
        await writable.write("old");
        replaceFile();
        await expect(operation(writable)).rejects.toMatchObject(notFound);
        expectNewFileIntact();
      });

      it("should fail old sync access handle", async () => {
        const syncHandle = await handle.createSyncAccessHandle();
        replaceFile();
        for (const operation of [
          () => syncHandle.write(new Uint8Array([1])),
          () => syncHandle.read(new Uint8Array(1), { at: 100 }),
          () => syncHandle.truncate(3),
          () => syncHandle.getSize(),
          () => syncHandle.flush(),
        ]) {
          expect(operation).toThrow(expect.objectContaining(notFound));
        }
        syncHandle.close();
        expectNewFileIntact();
      });
    });
  });
});
