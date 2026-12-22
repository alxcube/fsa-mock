import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API, FileHandle, Handle, SyncAccessHandle } from "../../src";

const names = [
  "FileSystemHandle",
  "FileSystemFileHandle",
  "FileSystemDirectoryHandle",
  "FileSystemWritableFileStream",
  "FileSystemSyncAccessHandle",
  "showDirectoryPicker",
  "showOpenFilePicker",
  "showSaveFilePicker",
];

/**
 * Returns descriptors of everything that install() can touch.
 */
const getState = () => ({
  globals: names.map((name) =>
    Object.getOwnPropertyDescriptor(globalThis, name)
  ),
  navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
  storage: Object.getOwnPropertyDescriptor(navigator, "storage"),
  getDirectory:
    navigator.storage &&
    Object.getOwnPropertyDescriptor(navigator.storage, "getDirectory"),
});

describe("installation of global members", () => {
  let mock: API;
  let cleanups: (() => void)[];

  /**
   * Changes own property of the object until the end of the test.
   */
  const changeProperty = (
    target: object,
    name: string,
    descriptor?: PropertyDescriptor
  ) => {
    const original = Object.getOwnPropertyDescriptor(target, name);
    cleanups.push(() => {
      Reflect.deleteProperty(target, name);
      if (original) {
        Object.defineProperty(target, name, original);
      }
    });
    Reflect.deleteProperty(target, name);
    if (descriptor) {
      Object.defineProperty(target, name, descriptor);
    }
  };

  beforeEach(() => {
    mock = new API();
    cleanups = [];
  });

  afterEach(() => {
    mock.uninstall();
    cleanups.reverse().forEach((cleanup) => cleanup());
  });

  it("should restore property descriptors", () => {
    const state = getState();
    mock.install();
    expect(getState()).not.toEqual(state);
    mock.uninstall();
    expect(getState()).toEqual(state);
  });

  it("should remove members, which did not exist", async () => {
    names.forEach((name) => changeProperty(globalThis, name));
    mock.install();
    expect(FileSystemHandle).toBe(Handle);
    expect("showOpenFilePicker" in globalThis).toBe(true);
    mock.uninstall();
    for (const name of names) {
      expect(name in globalThis).toBe(false);
    }
  });

  it("should restore accessors and read-only properties", () => {
    const get = vi.fn(() => "native");
    const accessor = { get, configurable: true, enumerable: false };
    const readonly = {
      value: "native",
      configurable: true,
      enumerable: false,
      writable: false,
    };
    changeProperty(globalThis, "FileSystemHandle", accessor);
    changeProperty(globalThis, "FileSystemFileHandle", readonly);
    mock.install();
    expect(FileSystemHandle).toBe(Handle);
    expect(FileSystemFileHandle).toBe(FileHandle);
    mock.uninstall();
    expect(get).not.toHaveBeenCalled();
    expect(
      Object.getOwnPropertyDescriptor(globalThis, "FileSystemHandle")
    ).toEqual({ ...accessor, set: undefined });
    expect(
      Object.getOwnPropertyDescriptor(globalThis, "FileSystemFileHandle")
    ).toEqual(readonly);
  });

  it("should restore members, which were set after import of the package", () => {
    const polyfill = () => {};
    changeProperty(globalThis, "showOpenFilePicker", {
      value: polyfill,
      configurable: true,
      writable: true,
    });
    mock.install();
    expect(showOpenFilePicker).not.toBe(polyfill);
    mock.uninstall();
    expect(showOpenFilePicker).toBe(polyfill);
  });

  it("should restore originals after repeated installation", () => {
    const state = getState();
    mock.install();
    mock.createFile("file");
    mock.install();
    expect(mock.exists("file")).toBe(false);
    const other = new API();
    other.install();
    other.uninstall();
    expect(getState()).toEqual(state);
    mock.uninstall();
    expect(getState()).toEqual(state);
  });

  it("should not change anything by uninstall() without install()", () => {
    const polyfill = () => {};
    changeProperty(globalThis, "showOpenFilePicker", {
      value: polyfill,
      configurable: true,
      writable: true,
    });
    const state = getState();
    mock.uninstall();
    expect(getState()).toEqual(state);

    mock.install();
    new API().uninstall();
    expect(FileSystemHandle).toBe(Handle);
    mock.uninstall();
    mock.uninstall();
    expect(getState()).toEqual(state);
  });

  it("should replace FileSystemSyncAccessHandle only if it exists", () => {
    const name = "FileSystemSyncAccessHandle";
    changeProperty(globalThis, name);
    mock.install();
    expect(name in globalThis).toBe(false);
    mock.uninstall();

    const native = class {};
    changeProperty(globalThis, name, {
      value: native,
      configurable: true,
      writable: true,
    });
    mock.install();
    expect(Reflect.get(globalThis, name)).toBe(SyncAccessHandle);
    mock.uninstall();
    expect(Reflect.get(globalThis, name)).toBe(native);
  });

  it.each<[string, () => void]>([
    [
      "navigator.storage",
      () =>
        changeProperty(navigator, "storage", {
          value: undefined,
          configurable: true,
        }),
    ],
    [
      "navigator",
      () =>
        changeProperty(globalThis, "navigator", {
          value: undefined,
          configurable: true,
        }),
    ],
  ])("should mock getDirectory() without %s", async (_, removeNative) => {
    removeNative();
    const navigatorBefore = Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator"
    );
    mock.install();
    mock.install();
    expect((await navigator.storage.getDirectory()).kind).toBe("directory");
    mock.uninstall();
    expect(globalThis.navigator?.storage).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(globalThis, "navigator")).toEqual(
      navigatorBefore
    );
  });
});
