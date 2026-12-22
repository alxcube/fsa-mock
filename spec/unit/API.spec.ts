import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  DirectoryHandle,
  FileHandle,
  FileSystem,
  API,
  Handle,
  PermissionsManager,
  SyncAccessHandle,
  WritableFileStream,
} from "../../src";

describe("API class", () => {
  let mock: API;
  beforeEach(() => {
    mock = new API();
  });
  afterEach(() => {
    mock.uninstall();
  });

  describe("install() method", () => {
    it("should replace global implementations of File System Access API", async () => {
      mock.install({ saveFilePickerProvider: () => "file.txt" });
      expect(FileSystemHandle).toBe(Handle);
      expect(FileSystemFileHandle).toBe(FileHandle);
      expect(FileSystemDirectoryHandle).toBe(DirectoryHandle);
      expect(FileSystemWritableFileStream).toBe(WritableFileStream);
      if ("FileSystemSyncAccessHandle" in self) {
        expect(self.FileSystemSyncAccessHandle).toBe(SyncAccessHandle);
      }
      const dirHandle = await showDirectoryPicker();
      expect(dirHandle).toBeInstanceOf(DirectoryHandle);
      const saveFileHandle = await showSaveFilePicker();
      expect(saveFileHandle).toBeInstanceOf(FileHandle);
      expect(showOpenFilePicker.toString()).not.toMatch("[native code]");
    });

    describe("uninstall() method", () => {
      it("should restore original implementations of File System Access API", () => {
        if (typeof FileSystemHandle === "undefined") {
          expect.fail(
            "Test environment has no native support of FileSystemAccessApi"
          );
        }
        mock.install();
        mock.uninstall();
        expect(FileSystemHandle).not.toBe(Handle);
        expect(FileSystemFileHandle).not.toBe(FileHandle);
        expect(FileSystemDirectoryHandle).not.toBe(DirectoryHandle);
        expect(FileSystemWritableFileStream).not.toBe(WritableFileStream);
        if ("FileSystemSyncAccessHandle" in self) {
          expect(self.FileSystemSyncAccessHandle).not.toBe(SyncAccessHandle);
        }
        expect(showDirectoryPicker.toString()).toMatch("[native code]");
        expect(showOpenFilePicker.toString()).toMatch("[native code]");
        expect(showSaveFilePicker.toString()).toMatch("[native code]");
      });
    });

    describe("fs() method", () => {
      it("should return FileSystem instance", () => {
        mock.install();
        expect(mock.fs()).toBeInstanceOf(FileSystem);
      });
    });

    describe("pm() method", () => {
      it("should return PermissionsManager instance", () => {
        mock.install();
        expect(mock.pm()).toBeInstanceOf(PermissionsManager);
      });
    });

    describe("exists() method", () => {
      it("should check if path exists in file system", () => {
        mock.install();
        const path = "some/directory/path";
        expect(mock.exists(path)).toBe(false);
        mock.fs().makeDirectory(path, { recursive: true });
        expect(mock.exists(path)).toBe(true);
      });
    });

    describe("isFile() method", () => {
      it("should check if given path is file path", () => {
        mock.install();
        const path = "path/to/file.txt";
        expect(mock.isFile(path)).toBe(false);
        mock.fs().createFile(path);
        expect(mock.isFile(path)).toBe(true);
      });
    });

    describe("isDir() method", () => {
      it("should check if given path is directory path", () => {
        mock.install();
        const path = "path/to/directory";
        expect(mock.isDir(path)).toBe(false);
        mock.fs().makeDirectory(path, { recursive: true });
        expect(mock.isDir(path)).toBe(true);
      });
    });

    describe("makeDir() method", () => {
      it("should recursively make directories of given path", () => {
        mock.install();
        const path = "path/to/directory";
        expect(mock.fs().exists(path)).toBe(false);
        mock.makeDir(path);
        expect(mock.fs().isDirectory(path)).toBe(true);
      });
    });

    describe("createFile() method", () => {
      it("should create empty file in given path if content was not passed", () => {
        mock.install();
        const path = "path/to/file.txt";
        expect(mock.fs().exists(path)).toBe(false);
        mock.createFile(path);
        expect(mock.fs().isFile(path)).toBe(true);
        expect(mock.fs().getFileSize(path)).toBe(0);
      });

      it("should create file with given content if content was passed", () => {
        mock.install();
        const path = "path/to/file.txt";
        const content = new Uint8Array([1, 3, 5, 7]);
        mock.createFile(path, content);
        const descriptor = mock.fs().getFileDescriptor(path)!;
        const fileContent = new Uint8Array(mock.fs().readFile(descriptor));
        expect(fileContent).toEqual(content);
      });

      it("should store only bytes covered by given view", () => {
        mock.install();
        const bytes = new Uint8Array([1, 2, 3, 4, 5]);
        mock.createFile("typed", bytes.subarray(1, 3));
        mock.createFile("view", new DataView(bytes.buffer, 3, 2));
        expect(new Uint8Array(mock.contents("typed")!)).toEqual(
          new Uint8Array([2, 3])
        );
        expect(new Uint8Array(mock.contents("view")!)).toEqual(
          new Uint8Array([4, 5])
        );
      });

      it("should not leave file when there is not enough space for its content", () => {
        mock.install({ diskSize: 2 });
        const content = new Uint8Array(3);
        expect(() => mock.createFile("file", content)).toThrow(RangeError);
        expect(mock.exists("file")).toBe(false);
        mock.createFile("file", content.subarray(1));
        expect(mock.fs().getFileSize("file")).toBe(2);
      });

      it("should keep existing file when it can't be created again", () => {
        mock.install({ diskSize: 2 });
        mock.createFile("file", new Uint8Array([1, 2]));
        expect(() => mock.createFile("file", new Uint8Array(3))).toThrow(
          TypeError
        );
        expect(mock.fs().getFileSize("file")).toBe(2);
      });

      it("should store copy of given content", () => {
        mock.install();
        const bytes = new Uint8Array([1, 2, 3]);
        mock.createFile("typed", bytes);
        mock.createFile("buffer", bytes.buffer);
        bytes.fill(255);
        for (const path of ["typed", "buffer"]) {
          expect(new Uint8Array(mock.contents(path)!)).toEqual(
            new Uint8Array([1, 2, 3])
          );
        }
      });
    });

    describe("contents() method", () => {
      it("should return file contents if file exists", () => {
        const text = "File contents string";
        const encodedText = new TextEncoder().encode(text);
        const path = "file.txt";
        mock.install();
        mock.createFile(path, encodedText);
        const contents = mock.contents(path);
        const decodedContents = new TextDecoder().decode(contents);
        expect(decodedContents).toBe(text);
      });

      it("should return copy of file contents", () => {
        mock.install();
        mock.createFile("file", new Uint8Array([1, 2, 3]));
        new Uint8Array(mock.contents("file")!).fill(255);
        expect(new Uint8Array(mock.contents("file")!)).toEqual(
          new Uint8Array([1, 2, 3])
        );
      });

      it("should return undefined if file doesn't exist or given path is directory path", () => {
        const path = "dir/path";
        mock.install();
        mock.makeDir(path);
        expect(mock.contents(path)).toBeUndefined();
        expect(mock.contents("no/path")).toBeUndefined();
      });
    });

    describe("paths normalization", () => {
      it("should be the same in all helpers", () => {
        mock.install();
        mock.makeDir("/d/");
        mock.createFile("\\d\\f", new Uint8Array([1]));
        expect(mock.isDir("d")).toBe(true);
        expect(mock.isFile("d/f")).toBe(true);
        expect(mock.exists("//d//f")).toBe(true);
        expect(mock.contents("/d/f")?.byteLength).toBe(1);

        mock.setPermission("/d/f", "readwrite", "granted");
        expect(mock.pm().getState("d/f", "readwrite")).toBe("granted");
      });
    });

    describe("onPromptPermission() method", () => {
      it("should set PromptPermissionProvider on PermissionsManager", async () => {
        mock.install();
        const spy = vi.fn(() => "denied" as const);
        mock.onPromptPermission(spy);
        await mock.pm().requestPermission("", "readwrite");
        expect(spy).toHaveBeenCalled();
      });
    });

    describe("onDirectoryPicker() method", () => {
      it("should set DirectoryPickerProvider on PickersFactory", async () => {
        mock.install();
        const spy = vi.fn(() => "");
        mock.onDirectoryPicker(spy);
        await showDirectoryPicker();
        expect(spy).toHaveBeenCalled();
      });
    });

    describe("onOpenFilePicker() method", () => {
      it("should set OpenFilePickerProvider on PickersFactory", async () => {
        mock.install();
        mock.createFile("file");
        const spy = vi.fn(() => ["file"]);
        mock.onOpenFilePicker(spy);
        await showOpenFilePicker();
        expect(spy).toHaveBeenCalled();
      });
    });

    describe("onSaveFilePicker() method", () => {
      it("should set SaveFilePickerProvider on PickersFactory", async () => {
        mock.install();
        const spy = vi.fn(() => "file.txt");
        mock.onSaveFilePicker(spy);
        await showSaveFilePicker();
        expect(spy).toHaveBeenCalled();
      });
    });

    describe("setDiskSize() method", () => {
      it("should set file system disk size", () => {
        mock.install();
        mock.setDiskSize(23);
        expect(mock.fs().getTotalDiskSpace()).toBe(23);
      });
    });

    describe("setPermission() method", () => {
      it("should set permission for given path", () => {
        const path = ""; // root
        mock.install({
          readPermission: "prompt",
          readwritePermission: "prompt",
        });
        mock.setPermission(path, "readwrite", "denied");
        mock.setPermission(path, "read", "granted");
        expect(mock.pm().getState(path, "readwrite")).toBe("denied");
        expect(mock.pm().getState(path, "read")).toBe("granted");
      });
    });
  });

  describe("user flows", () => {
    const notAllowed = { name: "NotAllowedError" };
    const setText = (path: string, text: string) =>
      mock.createFile(path, new TextEncoder().encode(text));
    const getText = (path: string) =>
      new TextDecoder().decode(mock.contents(path));
    const save = async (handle: FileSystemFileHandle, text: string) => {
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
    };

    beforeEach(() => {
      mock.install();
    });

    it("should open file and write to it after single prompt", async () => {
      setText("dir/file", "old");
      const prompt = vi.fn(() => "granted" as const);
      mock.onPromptPermission(prompt);
      mock.onOpenFilePicker(() => ["dir/file"]);

      const [handle] = await showOpenFilePicker();
      expect(await (await handle.getFile()).text()).toBe("old");
      expect(prompt).not.toHaveBeenCalled();
      await save(handle, "new");
      await save(handle, "newest");
      expect(getText("dir/file")).toBe("newest");
      expect(prompt).toHaveBeenCalledExactlyOnceWith(
        "readwrite",
        mock.fs(),
        "dir/file"
      );
    });

    it("should open file and write to it without prompt when only 'readwritePermission' is granted", async () => {
      const prompt = vi.fn(() => "denied" as const);
      mock.install({
        readwritePermission: "granted",
        promptPermissionProvider: prompt,
        openFilePickerProvider: () => ["dir/file"],
        directoryPickerProvider: () => "dir",
      });
      setText("dir/file", "old");
      const [handle] = await showOpenFilePicker();
      expect(await (await handle.getFile()).text()).toBe("old");
      await save(handle, "new");
      expect(getText("dir/file")).toBe("new");

      const directory = await showDirectoryPicker({ mode: "readwrite" });
      await save(await directory.getFileHandle("a", { create: true }), "a");
      expect(getText("dir/a")).toBe("a");
      expect(prompt).not.toHaveBeenCalled();
    });

    it("should save new and existing files without prompt", async () => {
      setText("dir/existing", "old contents");
      const prompt = vi.fn(() => "denied" as const);
      mock.onPromptPermission(prompt);
      for (const path of ["dir/existing", "new/file"]) {
        mock.onSaveFilePicker(() => path);
        const handle = await showSaveFilePicker();
        expect(getText(path)).toBe("");
        await save(handle, "saved");
        expect(getText(path)).toBe("saved");
      }
      expect(prompt).not.toHaveBeenCalled();
    });

    it("should pick directory and create files in it after single prompt", async () => {
      setText("dir/existing", "text");
      const prompt = vi.fn(() => "granted" as const);
      mock.onPromptPermission(prompt);
      mock.onDirectoryPicker(() => "dir");

      const directory = await showDirectoryPicker();
      const names: string[] = [];
      for await (const [name, handle] of directory) {
        names.push(name);
        expect(await handle.queryPermission()).toBe("granted");
      }
      expect(names).toEqual(["existing"]);
      expect(prompt).not.toHaveBeenCalled();

      for (const name of ["a", "b"]) {
        const file = await directory.getFileHandle(name, { create: true });
        await save(file, name);
        expect(getText(`dir/${name}`)).toBe(name);
      }
      expect(prompt).toHaveBeenCalledExactlyOnceWith(
        "readwrite",
        mock.fs(),
        "dir"
      );
    });

    it("should pick directory for writing", async () => {
      mock.makeDir("dir");
      mock.onDirectoryPicker(() => "dir");
      const directory = await showDirectoryPicker({ mode: "readwrite" });
      const file = await directory.getFileHandle("file", { create: true });
      await save(file, "text");
      expect(getText("dir/file")).toBe("text");
    });

    it("should deny writing by callback", async () => {
      setText("dir/file", "old");
      mock.onPromptPermission(() => "denied");
      mock.onOpenFilePicker(() => ["dir/file"]);
      mock.onDirectoryPicker(() => "dir");

      const [handle] = await showOpenFilePicker();
      await expect(handle.createWritable()).rejects.toMatchObject(notAllowed);
      expect(await (await handle.getFile()).text()).toBe("old");

      const directory = await showDirectoryPicker();
      await expect(
        directory.getFileHandle("new", { create: true })
      ).rejects.toMatchObject(notAllowed);
      expect(mock.exists("dir/new")).toBe(false);
      await expect(
        showDirectoryPicker({ mode: "readwrite" })
      ).rejects.toMatchObject({ name: "AbortError" });
    });

    it("should deny access by setPermission() called before the pick", async () => {
      setText("dir/file", "old");
      mock.setPermission("dir/file", "read", "denied");
      mock.setPermission("dir/new", "readwrite", "denied");
      mock.onOpenFilePicker(() => ["dir/file"]);
      mock.onSaveFilePicker(() => "dir/new");
      mock.onDirectoryPicker(() => "dir");

      const [opened] = await showOpenFilePicker();
      await expect(opened.getFile()).rejects.toMatchObject(notAllowed);
      const saved = await showSaveFilePicker();
      await expect(saved.createWritable()).rejects.toMatchObject(notAllowed);

      const directory = await showDirectoryPicker({ mode: "readwrite" });
      const file = await directory.getFileHandle("file");
      await expect(file.getFile()).rejects.toMatchObject(notAllowed);
      const created = await directory.getFileHandle("new", { create: true });
      await expect(created.createWritable()).rejects.toMatchObject(notAllowed);
      expect(getText("dir/file")).toBe("old");
    });

    it("should deny access by setPermission() called after the pick", async () => {
      mock.onSaveFilePicker(() => "file");
      const handle = await showSaveFilePicker();
      const writable = await handle.createWritable();
      await writable.write("text");
      mock.setPermission("file", "readwrite", "denied");
      await expect(writable.close()).rejects.toMatchObject(notAllowed);
      expect(getText("file")).toBe("");
    });
  });
});
