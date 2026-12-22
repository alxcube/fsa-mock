import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  PickersFactory,
  DirectoryHandle,
  FileHandle,
  FileSystem,
  PermissionsManager,
  bootstrap,
} from "../../../src";

describe("PickerFactories class", () => {
  const notAllowed = { name: "NotAllowedError" };
  let fileSystem: FileSystem;
  let permissionsManager: PermissionsManager;
  let pickersFactory: PickersFactory;

  beforeEach(() => {
    ({ fileSystem, pickersFactory, permissionsManager } = bootstrap());
  });

  describe("createShowDirectoryPicker() method", () => {
    it("should return showDirectoryPicker() mock function", () => {
      expect(pickersFactory.createShowDirectoryPicker()).toBeTypeOf("function");
    });

    describe("showDirectoryPicker() mock function", () => {
      let showPicker: typeof showDirectoryPicker;
      beforeEach(() => {
        showPicker = pickersFactory.createShowDirectoryPicker();
      });

      it("should return root directory handle with granted 'read' mode permission when no DirectoryPickerProvider was set", async () => {
        const handle = await showPicker();
        expect(handle).toBeInstanceOf(DirectoryHandle);
        expect(handle.name).toBe("");
        expect(await handle.queryPermission({ mode: "read" })).toBe("granted");
        expect(await handle.queryPermission({ mode: "readwrite" })).toBe(
          "prompt"
        );
      });

      it("should return DirectoryHandle with granted 'readwrite' mode permission when 'mode' option was set to 'readwrite'", async () => {
        const handle = await showPicker({ mode: "readwrite" });
        expect(await handle.queryPermission({ mode: "readwrite" })).toBe(
          "granted"
        );
      });

      it("should return DirectoryHandle of directory, whose path was returned by DirectoryPickerProvider", async () => {
        fileSystem.makeDirectory("deep/nested/folder", {
          recursive: true,
        });
        pickersFactory.setDirectoryPickerProvider(() => "deep/nested/folder");
        const handle = await showPicker();
        expect(handle.name).toBe("folder");
      });

      it("should pass options to DirectoryPickerProvider function", async () => {
        const id = "someId";
        const mode = "readwrite";
        const startIn = "desktop";
        const spy = vi.fn(() => "");
        pickersFactory.setDirectoryPickerProvider(spy);
        await showPicker({ id, mode, startIn });
        expect(spy).toHaveBeenCalledWith(
          fileSystem,
          expect.objectContaining({ id, mode, startIn })
        );
      });

      it("should reject with AbortError DOMException if DirectoryPickerProvider returned undefined", async () => {
        pickersFactory.setDirectoryPickerProvider(() => undefined);
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("AbortError");
        }
      });

      it("should reject with NotFoundError DOMException if DirectoryPickerProvider returned path that doesn't exist", async () => {
        pickersFactory.setDirectoryPickerProvider(() => "some/path");
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("NotFoundError");
        }
      });

      it("should reject with TypeMismatchError DOMException if DirectoryPickerProvider returned path that is file path", async () => {
        fileSystem.createFile("file.txt");
        pickersFactory.setDirectoryPickerProvider(() => "file.txt");
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("TypeMismatchError");
        }
      });

      it("should grant 'read' permission without prompt", async () => {
        const prompt = vi.fn(() => "denied" as const);
        permissionsManager.setPromptPermissionProvider(prompt);
        const handle = await showPicker();
        expect(await handle.queryPermission({ mode: "read" })).toBe("granted");
        expect(prompt).not.toHaveBeenCalled();
      });

      it("should prompt only for 'readwrite' permission when 'mode' option is set to 'readwrite'", async () => {
        const prompt = vi.fn(() => "granted" as const);
        permissionsManager.setPromptPermissionProvider(prompt);
        await showPicker({ mode: "readwrite" });
        expect(prompt).toHaveBeenCalledExactlyOnceWith(
          "readwrite",
          fileSystem,
          ""
        );
      });

      it("should keep 'denied' state, which was set before the pick", async () => {
        fileSystem.createFile("dir/file");
        pickersFactory.setDirectoryPickerProvider(() => "dir");
        permissionsManager.setState("dir/file", "read", "denied");
        const parent = await showPicker();
        const file = await parent.getFileHandle("file");
        await expect(file.getFile()).rejects.toMatchObject(notAllowed);

        permissionsManager.setState("dir", "read", "denied");
        const handle = await showPicker();
        expect(await handle.queryPermission()).toBe("denied");
        await expect(handle.getFileHandle("file")).rejects.toMatchObject(
          notAllowed
        );
        await expect(showPicker({ mode: "readwrite" })).rejects.toMatchObject({
          name: "AbortError",
        });
      });

      it("should reject with NotFoundError if directory is removed while permission is prompted", async () => {
        fileSystem.makeDirectory("dir");
        pickersFactory.setDirectoryPickerProvider(() => "dir");
        permissionsManager.setPromptPermissionProvider(() => {
          fileSystem.remove("dir");
          return "granted";
        });
        await expect(showPicker({ mode: "readwrite" })).rejects.toMatchObject({
          name: "NotFoundError",
        });
      });

      it("should reject with AbortError DOMException if 'mode' option is set to 'readwrite' and permission provider returned 'denied' state for 'readwrite' mode", async () => {
        permissionsManager.setPromptPermissionProvider(() => "denied");
        try {
          await showPicker({ mode: "readwrite" });
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("AbortError");
        }
      });
    });
  });

  describe("createShowOpenFilePicker() method", () => {
    it("should create showOpenFilePicker() mock function", () => {
      expect(pickersFactory.createShowOpenFilePicker()).toBeTypeOf("function");
    });

    describe("showOpenFilePicker() mock function", () => {
      let showPicker: typeof showOpenFilePicker;
      beforeEach(() => {
        showPicker = pickersFactory.createShowOpenFilePicker();
        fileSystem.createFile("file1");
        fileSystem.createFile("file2");
        fileSystem.createFile("file3");
      });

      it("should return array with single FileHandle with granted 'read' permission", async () => {
        pickersFactory.setOpenFilePickerProvider(() => ["file2"]);
        const files = await showPicker();
        expect(Array.isArray(files)).toBe(true);
        const [file] = files;
        expect(file).toBeInstanceOf(FileHandle);
        expect(file.name).toBe("file2");
        expect(await file.queryPermission({ mode: "read" })).toBe("granted");
        expect(await file.queryPermission({ mode: "readwrite" })).toBe(
          "prompt"
        );
      });

      it("should return array with single FileHandle (first of array) even if OpenFilePickerProvider returned multiple paths when 'multiple' option was not set to true", async () => {
        pickersFactory.setOpenFilePickerProvider(() => [
          "file3",
          "file2",
          "file1",
        ]);
        const files = await showPicker();
        expect(files.length).toBe(1);
        expect(files[0].name).toBe("file3");
      });

      it("should return array of multiple FileHandle's when 'multiple' option is set to true and OpenFilePickerProvider returned array of multiple paths", async () => {
        pickersFactory.setOpenFilePickerProvider(() => [
          "file1",
          "file2",
          "file3",
        ]);
        const files = await showPicker({ multiple: true });
        expect(files.length).toBe(3);
      });

      it("should pass all options to OpenFilePickerProvider", async () => {
        const spy = vi.fn(() => ["file1"]);
        pickersFactory.setOpenFilePickerProvider(spy);
        await showPicker({
          excludeAcceptAllOption: false,
          id: "someId",
          multiple: true,
          startIn: "desktop",
          types: [],
        });

        expect(spy).toHaveBeenCalledWith(
          fileSystem,
          expect.objectContaining({
            excludeAcceptAllOption: false,
            id: "someId",
            multiple: true,
            startIn: "desktop",
            types: expect.any(Array),
          })
        );
      });

      it("should reject with AbortError DOMException if OpenFilePickerProvider was not set", async () => {
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("AbortError");
        }
      });

      it("should reject with AbortError DOMException if OpenFilePickerProvider returned undefined", async () => {
        pickersFactory.setOpenFilePickerProvider(() => undefined);
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("AbortError");
        }
      });

      it("should reject with AbortError DOMException if OpenFilePickerProvider returned empty array", async () => {
        pickersFactory.setOpenFilePickerProvider(() => []);
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("AbortError");
        }
      });

      it("should grant 'read' permission only for picked files and without prompt", async () => {
        const prompt = vi.fn(() => "denied" as const);
        permissionsManager.setPromptPermissionProvider(prompt);
        pickersFactory.setOpenFilePickerProvider(() => ["file1", "file2"]);
        await showPicker({ multiple: true });
        expect(prompt).not.toHaveBeenCalled();
        const getState = (path: string) =>
          permissionsManager.getState(path, "read");
        expect(["file1", "file2", "file3", ""].map(getState)).toEqual([
          "granted",
          "granted",
          "prompt",
          "prompt",
        ]);
      });

      it("should keep 'denied' state, which was set before the pick", async () => {
        permissionsManager.setState("file1", "read", "denied");
        pickersFactory.setOpenFilePickerProvider(() => ["file1"]);
        const [handle] = await showPicker();
        await expect(handle.getFile()).rejects.toMatchObject(notAllowed);
      });

      it("should not grant anything when it rejects", async () => {
        pickersFactory.setOpenFilePickerProvider(() => ["file1", "missing"]);
        await expect(showPicker({ multiple: true })).rejects.toMatchObject({
          name: "NotFoundError",
        });
        expect(permissionsManager.getState("file1", "read")).toBe("prompt");
      });

      it("should reject with NotFoundError DOMException if any of returned by OpenFilePickerProvider paths doesn't exist", async () => {
        pickersFactory.setOpenFilePickerProvider(() => [
          "file1",
          "file2",
          "another-file",
        ]);
        try {
          await showPicker({ multiple: true });
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("NotFoundError");
        }
      });

      it("should reject with TypeMismatchError DOMException if any of returned by OpenFilePickerProvider paths is directory path", async () => {
        fileSystem.makeDirectory("dir");
        pickersFactory.setOpenFilePickerProvider(() => [
          "file1",
          "file2",
          "dir",
        ]);
        try {
          await showPicker({ multiple: true });
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("TypeMismatchError");
        }
      });

      it("should reject with TypeError when not all provided paths have same parent path", async () => {
        fileSystem.createFile("deeper/file3");
        pickersFactory.setOpenFilePickerProvider(() => [
          "file1",
          "file2",
          "deeper/file3",
        ]);
        await expect(() => showPicker({ multiple: true })).rejects.toThrow(
          TypeError
        );
      });
    });
  });

  describe("createShowSaveFilePicker() method", () => {
    it("should create showSaveFilePicker() mock function", () => {
      expect(pickersFactory.createShowSaveFilePicker()).toBeTypeOf("function");
    });

    describe("showSaveFilePicker() mock function", () => {
      let showPicker: typeof showSaveFilePicker;
      beforeEach(() => {
        showPicker = pickersFactory.createShowSaveFilePicker();
        fileSystem.createFile("file");
      });

      it("should return FileHandle of path returned by SaveFilePickerProvider with granted 'readwrite' permission", async () => {
        pickersFactory.setSaveFilePickerProvider(() => "file");
        const handle = await showPicker();
        expect(handle).toBeInstanceOf(FileHandle);
        expect(handle.name).toBe("file");
        expect(await handle.queryPermission({ mode: "readwrite" })).toBe(
          "granted"
        );
      });

      it("should create file if file with name, returned by SaveFilePickerProvider doesn't exist", async () => {
        expect(fileSystem.exists("new-file.txt")).toBe(false);
        pickersFactory.setSaveFilePickerProvider(() => "new-file.txt");
        const handle = await showPicker();
        expect(handle.name).toBe("new-file.txt");
        expect(fileSystem.exists("new-file.txt")).toBe(true);
      });

      it("should pass all options to SaveFilePickerProvider", async () => {
        const spy = vi.fn(() => "file");
        pickersFactory.setSaveFilePickerProvider(spy);
        await showPicker({
          excludeAcceptAllOption: false,
          id: "test-id",
          suggestedName: "default.txt",
          startIn: "documents",
          types: [],
        });
        expect(spy).toHaveBeenCalledWith(
          fileSystem,
          expect.objectContaining({
            excludeAcceptAllOption: false,
            id: "test-id",
            suggestedName: "default.txt",
            startIn: "documents",
            types: expect.any(Array),
          })
        );
      });

      it("should reject with AbortError DOMException if SaveFilePickerProvider was not set", async () => {
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("AbortError");
        }
      });

      it("should reject with AbortError DOMException if SaveFilePickerProvider returned undefined", async () => {
        pickersFactory.setSaveFilePickerProvider(() => undefined);
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("AbortError");
        }
      });

      it("should grant 'read' and 'readwrite' permissions only for picked file and without prompt", async () => {
        const prompt = vi.fn(() => "denied" as const);
        permissionsManager.setPromptPermissionProvider(prompt);
        pickersFactory.setSaveFilePickerProvider(() => "file");
        const handle = await showPicker();
        expect(await handle.queryPermission({ mode: "read" })).toBe("granted");
        expect(await handle.queryPermission({ mode: "readwrite" })).toBe(
          "granted"
        );
        expect(permissionsManager.getState("", "read")).toBe("prompt");
        expect(prompt).not.toHaveBeenCalled();
      });

      it("should empty existing file", async () => {
        const descriptor = fileSystem.getFileDescriptor("file")!;
        fileSystem.writeFile(descriptor, new Uint8Array([1, 2, 3]));
        pickersFactory.setSaveFilePickerProvider(() => "file");
        const handle = await showPicker();
        expect((await handle.getFile()).size).toBe(0);
        expect(fileSystem.getFileDescriptor("file")).toBe(descriptor);
      });

      it("should keep 'denied' state, which was set before the pick", async () => {
        permissionsManager.setState("dir/new", "readwrite", "denied");
        pickersFactory.setSaveFilePickerProvider(() => "dir/new");
        const handle = await showPicker();
        await expect(handle.createWritable()).rejects.toMatchObject(notAllowed);
        await expect(handle.getFile()).resolves.toBeInstanceOf(File);
      });

      it("should not change file system when it rejects", async () => {
        const descriptor = fileSystem.getFileDescriptor("file")!;
        fileSystem.writeFile(descriptor, new Uint8Array([1, 2, 3]));
        const invalidOptions = { id: "a b" };
        for (const [path, options] of [
          ["file", invalidOptions],
          ["new", invalidOptions],
          ["file/a/b", {}],
          ["/", {}],
          ["", {}],
        ] as const) {
          pickersFactory.setSaveFilePickerProvider(() => path);
          await expect(showPicker(options)).rejects.toThrow();
        }
        pickersFactory.setSaveFilePickerProvider(() => {
          throw new Error("provider error");
        });
        await expect(showPicker()).rejects.toThrow("provider error");
        expect(fileSystem.getDescendantPaths("")).toEqual(["file"]);
        expect(fileSystem.getFileSize("file")).toBe(3);
      });

      it("should reject with TypeMismatchError DOMException if path returned by SaveFilePickerProvider is directory path", async () => {
        fileSystem.makeDirectory("dir");
        pickersFactory.setSaveFilePickerProvider(() => "dir");
        try {
          await showPicker();
          expect.fail("Should throw DOMException");
        } catch (e) {
          expect(e).toBeInstanceOf(DOMException);
          expect((e as DOMException).name).toBe("TypeMismatchError");
        }
      });
    });
  });

  describe("options validation", () => {
    const provider = vi.fn();
    const accept = (suffixes: unknown, type = "text/plain") => ({
      types: [{ accept: { [type]: suffixes } }],
    });

    const callPicker = (name: string, options: unknown) => {
      pickersFactory.setDirectoryPickerProvider(provider);
      pickersFactory.setOpenFilePickerProvider(provider);
      pickersFactory.setSaveFilePickerProvider(provider);
      const pickers = {
        showOpenFilePicker: pickersFactory.createShowOpenFilePicker(),
        showSaveFilePicker: pickersFactory.createShowSaveFilePicker(),
        showDirectoryPicker: pickersFactory.createShowDirectoryPicker(),
      };
      return pickers[name as keyof typeof pickers](options as never);
    };
    // The provider returns undefined, so valid options lead to AbortError.
    const expectValid = async (name: string, options: unknown) => {
      await expect(callPicker(name, options)).rejects.toMatchObject({
        name: "AbortError",
      });
      expect(provider).toHaveBeenCalledOnce();
    };
    const expectInvalid = async (name: string, options: unknown) => {
      await expect(callPicker(name, options)).rejects.toThrow(TypeError);
      expect(provider).not.toHaveBeenCalled();
    };

    describe.each([
      "showOpenFilePicker",
      "showSaveFilePicker",
      "showDirectoryPicker",
    ])("%s()", (name) => {
      it.each([
        undefined,
        null,
        {},
        { id: "" },
        { id: null },
        { id: "aZ_-09" },
        { id: "a".repeat(32) },
        { startIn: undefined },
        ...[
          "desktop",
          "documents",
          "downloads",
          "music",
          "pictures",
          "videos",
        ].map((startIn) => ({ startIn })),
      ])("should accept %o", (options) => expectValid(name, options));

      it("should accept handle in 'startIn' option", async () => {
        const root = bootstrap();
        const { directoryHandleFactory, fileSystem } = root;
        const startIn = directoryHandleFactory.create(
          fileSystem.getDirectoryDescriptor("")
        );
        await expectValid(name, { startIn });
      });

      it.each([
        "string",
        1,
        { id: "a b" },
        { id: "a.b" },
        { id: "é" },
        { id: "a\n" },
        { id: "a".repeat(33) },
        { startIn: "home" },
        { startIn: "" },
        { startIn: null },
        { startIn: {} },
        Object.create({ id: "a b" }),
      ])("should reject %o with TypeError", (options) =>
        expectInvalid(name, options)
      );
    });

    describe("showDirectoryPicker()", () => {
      it.each(["write", "", null])("should reject mode '%s'", (mode) =>
        expectInvalid("showDirectoryPicker", { mode })
      );
    });

    describe.each(["showOpenFilePicker", "showSaveFilePicker"])(
      "%s() with 'types' and 'excludeAcceptAllOption' options",
      (name) => {
        it.each([
          { types: [] },
          { types: [null] },
          { types: [{}] },
          { types: [{ accept: {} }], excludeAcceptAllOption: true },
          { ...accept(".a"), excludeAcceptAllOption: true },
          accept([]),
          accept([".a", ".tar.gz", ".c++", "..a", ".7z"]),
          accept(`.${"a".repeat(15)}`),
          ...[
            "image/*",
            "*/*",
            "TEXT/PLAIN",
            "image/svg+xml",
            " text/plain ",
            "text/plain;",
            "text/plain;a",
            "text/plain;a=",
          ].map((type) => accept(".a", type)),
        ])("should accept %o", (options) => expectValid(name, options));

        it.each([
          { types: null },
          { types: {} },
          { types: "" },
          { types: [1] },
          { types: [{ accept: null }] },
          { types: [{ accept: "text/plain" }] },
          { excludeAcceptAllOption: true },
          { excludeAcceptAllOption: true, types: [] },
          ...[
            "",
            "txt",
            ".",
            ".a.",
            ".a b",
            ".a_b",
            ".a-b",
            ".*",
            ".é",
            ".a\n",
            `.${"a".repeat(16)}`,
            null,
            [""],
            [".a", "b"],
          ].map((suffixes) => accept(suffixes)),
          ...[
            "",
            "text",
            "text/",
            "/plain",
            "text/plain/a",
            "te xt/plain",
            "text /plain",
            "text/pl ain",
            "text/é",
            "text/plain;charset=utf-8",
            "text/plain; a=b",
            "text/plain;a;b=c",
            'text/plain;a=""',
          ].map((type) => accept(".a", type)),
        ])("should reject %o with TypeError", (options) =>
          expectInvalid(name, options)
        );
      }
    );
  });

  describe("paths normalization", () => {
    beforeEach(() => {
      fileSystem.createFile("d/f1");
      fileSystem.createFile("d/f2");
    });

    it("should accept any form of path in showDirectoryPicker()", async () => {
      const showPicker = pickersFactory.createShowDirectoryPicker();
      pickersFactory.setDirectoryPickerProvider(() => "/d/");
      const handle = await showPicker();
      expect(handle.name).toBe("d");
      expect(permissionsManager.getState("d", "read")).toBe("granted");
      await expect(handle.getFileHandle("f1")).resolves.toBeInstanceOf(
        FileHandle
      );
    });

    it("should accept any form of paths in showOpenFilePicker()", async () => {
      const showPicker = pickersFactory.createShowOpenFilePicker();
      const paths = ["/d/f1", "x/..\\d\\f2"];
      pickersFactory.setOpenFilePickerProvider(() => paths);
      const handles = await showPicker({ multiple: true });
      expect(handles.map(({ name }) => name)).toEqual(["f1", "f2"]);
      expect(permissionsManager.getState("d/f1", "read")).toBe("granted");
      expect(paths).toEqual(["/d/f1", "x/..\\d\\f2"]);
    });

    it("should accept any form of path in showSaveFilePicker()", async () => {
      const showPicker = pickersFactory.createShowSaveFilePicker();
      pickersFactory.setSaveFilePickerProvider(() => "/d//new");
      const handle = await showPicker();
      expect(handle.name).toBe("new");
      expect(fileSystem.isFile("d/new")).toBe(true);
      expect(permissionsManager.getState("d/new", "readwrite")).toBe("granted");
    });

    it("should reject with TypeMismatchError when showSaveFilePicker() gets root path", async () => {
      const showPicker = pickersFactory.createShowSaveFilePicker();
      pickersFactory.setSaveFilePickerProvider(() => "/");
      await expect(showPicker()).rejects.toMatchObject({
        name: "TypeMismatchError",
      });
    });
  });
});
