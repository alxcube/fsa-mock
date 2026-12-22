# File System Access API mock

[File System Access API](https://wicg.github.io/file-system-access/) mocks.

Mocked members:
* [FileSystemFileHandle](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle) class.
* [FileSystemDirectoryHandle](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemDirectoryHandle) class.
* [FileSystemSyncAccessHandle](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemSyncAccessHandle) class.
* [FileSystemWritableFileStream](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemWritableFileStream) class.
* [window.showDirectoryPicker()](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker) method.
* [window.showOpenFilePicker()](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker) method.
* [window.showSaveFilePicker()](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker) method.
* [navigator.storage.getDirectory()](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/getDirectory) method,
  i.e. origin private file system (OPFS).

The mock follows the [File System](https://fs.spec.whatwg.org/) and
[File System Access](https://wicg.github.io/file-system-access/) specifications. See also
[known limitations](#known-limitations). Changes between versions are listed in [CHANGELOG.md](CHANGELOG.md).

## Installation
```
npm i -D fsa-mock
```

## Usage

The package works in browsers and in Node.js (checked in versions 22 and 24). In Node.js, and in browsers without the API,
`mock.install()` creates missing global members, and `mock.uninstall()` removes them.

### Saving a file

Example code to test:
```ts
// saveFile.ts
export async function saveFile(file: Blob) {
    const fileHandle = await showSaveFilePicker();
    const stream = await fileHandle.createWritable();
    await stream.write(file);
    await stream.close();
}
```

Example test using vitest:
```ts
// saveFile.spec.ts
import { mock } from "fsa-mock";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { saveFile } from "./saveFile";

describe("saveFile() function", () => {
    const path = "path/to/file.txt";
    let file: File;

    beforeEach(() => {
        // You can pass options to install() method
        mock.install();
        file = new File(["example file contents"], "file.txt");
    });

    afterEach(() => {
        mock.uninstall();
    });

    it("should save file", async () => {
        // set file picker callback to return path
        // such as it was picked using save file picker
        mock.onSaveFilePicker(() => path);

        await saveFile(file);

        // check if file appeared in file system
        expect(mock.fs().isFile(path)).toBe(true);
        // ...or shorthand
        expect(mock.isFile(path)).toBe(true);
        // check file contents
        expect(new TextDecoder().decode(mock.contents(path))).toBe("example file contents");
    });

    it("should reject with AbortError if user aborted file picker", async () => {
        // set file picker callback to return undefined to simulate picker abortion
        mock.onSaveFilePicker(() => undefined);

        await expect(saveFile(file)).rejects.toMatchObject({ name: "AbortError" });
    });

    it("should reject with NotAllowedError if writing is not allowed", async () => {
        // save file picker grants permission by itself, without a prompt, so deny it beforehand
        // the file may not exist yet
        mock.setPermission(path, "readwrite", "denied");
        mock.onSaveFilePicker(() => path);

        await expect(saveFile(file)).rejects.toMatchObject({ name: "NotAllowedError" });
    });
});
```

### Permission prompts

Open file picker grants only "read" permission, so the user is asked before the file is changed:
```ts
// clearFile.ts
export async function clearFile() {
    const [fileHandle] = await showOpenFilePicker();
    const stream = await fileHandle.createWritable();
    await stream.close();
}
```

```ts
// clearFile.spec.ts
import { mock } from "fsa-mock";
import { it, expect, beforeEach, afterEach } from "vitest";
import { clearFile } from "./clearFile";

beforeEach(() => {
    mock.install();
    mock.createFile("notes.txt", new TextEncoder().encode("text"));
    mock.onOpenFilePicker(() => ["notes.txt"]);
});

afterEach(() => {
    mock.uninstall();
});

it("should clear file", async () => {
    // prompts are answered with "granted" by default
    await clearFile();
    expect(mock.contents("notes.txt")?.byteLength).toBe(0);
});

it("should keep file if user denied writing", async () => {
    mock.onPromptPermission(() => "denied");

    await expect(clearFile()).rejects.toMatchObject({ name: "NotAllowedError" });
    expect(mock.contents("notes.txt")?.byteLength).toBe(4);
});
```

### Origin private file system

```ts
// saveDraft.ts
export async function saveDraft(text: string) {
    const root = await navigator.storage.getDirectory();
    const fileHandle = await root.getFileHandle("draft.txt", { create: true });
    const stream = await fileHandle.createWritable();
    await stream.write(text);
    await stream.close();
}
```

```ts
// saveDraft.spec.ts
import { mock } from "fsa-mock";
import { it, expect, beforeEach, afterEach } from "vitest";
import { saveDraft } from "./saveDraft";

beforeEach(() => {
    mock.install();
});

afterEach(() => {
    mock.uninstall();
});

it("should save draft", async () => {
    await saveDraft("text");

    // OPFS is separate from the file system behind the pickers
    const fs = mock.opfs();
    const descriptor = fs.getFileDescriptor("draft.txt")!;
    expect(new TextDecoder().decode(fs.readFile(descriptor))).toBe("text");
    expect(mock.exists("draft.txt")).toBe(false);
});

it("should reject if there is not enough space", async () => {
    mock.opfs().setTotalDiskSpace(3);

    await expect(saveDraft("text")).rejects.toMatchObject({ name: "QuotaExceededError" });
});
```

## Behaviour

### File systems
There are two separate virtual file systems:
* Local file system, which pickers give access to. It is returned by `mock.fs()`, and all other `mock.*` methods
  and options work with it.
* Origin private file system, which `navigator.storage.getDirectory()` gives access to. It is returned by `mock.opfs()`.
  Its entries always have granted permissions and never prompt, and its disk size is not limited by default.

Handles from different file systems are never the same entry, and `resolve()` between them returns `null`.
`createSyncAccessHandle()` works only in OPFS and rejects with `InvalidStateError` for other files.

Both file systems are empty after every `mock.install()`.

### Paths
All methods and callbacks accept paths in any form: `dir/file.txt`, `/dir/file.txt`, `dir\file.txt` and
`dir/./other/../file.txt` are the same path. `..` at the root stays at the root, and the root itself is an empty string
or `/`. Paths passed to your callbacks are always in normalized form, without leading and trailing slashes:
`dir/file.txt`.

### Permissions
* Path without a state of its own has the state of its nearest ancestor. The path may not exist in file system yet.
* "readwrite" can't be "granted" while "read" is not, so granting "readwrite" grants "read" too, and denying "read"
  denies "readwrite" too.
* State set by `mock.setPermission()` is applied to the path and to all its descendants.
* `showOpenFilePicker()` grants "read" for picked files, `showDirectoryPicker()` grants "read" for picked directory with
  its contents, and `showSaveFilePicker()` grants "readwrite" for picked file. They do it without a prompt.
* `showDirectoryPicker({ mode: "readwrite" })` also prompts for "readwrite" and rejects with `AbortError` if it is denied.
* "denied" state is never changed by pickers and by answers to prompts, only by `mock.setPermission()`.
* `requestPermission()` prompts, and so do methods which change files: `createWritable()`, `createSyncAccessHandle()`,
  `removeEntry()`, and `getFileHandle()` and `getDirectoryHandle()` with `create: true`. Methods which only read never
  prompt, and reject with `NotAllowedError` unless permission is already "granted".

### File locks
As in browsers, open stream or sync access handle locks its file:
* File may have many open writable streams, or one sync access handle, but not both. Otherwise `createWritable()` and
  `createSyncAccessHandle()` reject with `NoModificationAllowedError`.
* `removeEntry()` rejects with the same error for locked file, and for directory which contains locked files.

The lock is released when the stream is closed, aborted or errored, and when the sync access handle is closed.
Locks don't restrict `mock.*` methods.

### File types
`type` of `File` returned by `getFile()` is derived from file name extension in the same way as in Chrome. Only common
extensions are known, for others the type is an empty string.

## API

### mock.install(options: BootstrapOptions): void
Creates new context and replaces original File System Access API implementations to mocked ones.
If the mock is already installed, it is replaced by the new one with empty file systems.
See `BootstrapOptions` description in the next section. 

### mock.uninstall(): void
Restores original File System Access API implementations, and removes members which didn't exist before.
Does nothing if the mock is not installed.

### mock.exists(path: string): boolean
Checks for path (either file or directory) existence in file system.

### mock.isFile(path: string): boolean
Checks for file existence at given path.

### mock.isDir(path: string): boolean
Checks for directory existence at given path.

### mock.makeDir(path: string): void
Recursively creates directory at given path. Used to create directory structure
before testing.

### mock.createFile(path: string, contents?: BufferSource): void
Creates file at given path. Parent directories are created recursively.
File is empty and has size of 0 bytes, unless contents was passed.

### mock.contents(path: string): ArrayBuffer | undefined
Returns copy of file contents if file exists at given path, otherwise returns `undefined`.

### mock.onPromptPermission(provider?: PromptPermissionProvider): void
```ts
type PermissionResolvedState = "granted" | "denied";

interface PromptPermissionProvider {
    (
        mode: FileSystemPermissionMode,
        fs: FileSystem,
        path: string
    ): PermissionResolvedState | Promise<PermissionResolvedState>;
}
```
Sets callback for access permission prompt.
Callback will be called only if current permission state is "prompt" and will be
passed following arguments:
* mode - file system permission mode: "read" or "readwrite"
* fs - file system object
* path - file or directory path for which permission is requested

Callback should return permission state other than "prompt" or Promise that resolves to such state.

See [Permissions](#permissions) for the list of methods which prompt. Note that `showOpenFilePicker()` and
`showSaveFilePicker()` don't.

### mock.onDirectoryPicker(provider?: DirectoryPickerProvider): void
```ts
interface DirectoryPickerProvider {
    (
        fs: FileSystem,
        options: DirectoryPickerOptions
    ): string | undefined | Promise<string | undefined>;
}
```
Callback which will be called when `showDirectoryPicker()` is called.
It should return full directory path to emulate user selection of given directory.
To emulate user dialog abortion, return undefined from callback.
Returned path must exist in file system and be directory (not file) path.
All options that were passed to `showDirectoryPicker()` function will be passed to callback via second argument.

### mock.onOpenFilePicker(provider?: OpenFilePickerProvider): void
```ts
interface OpenFilePickerProvider {
    (
        fs: FileSystem,
        options: OpenFilePickerOptions
    ): string[] | undefined | Promise<string[] | undefined>;
}
```

Callback which will be called when `showOpenFilePicker()` is called.
It should return array of full file paths to emulate user selection of given files.
To emulate user dialog abortion, return undefined or empty array from callback.
All selected paths must be existing file (not directory) paths, and have same parent path.
Only first of provided paths will be used, unless 'multiple' option is set to true in showOpenFilePicker() call.
All options passed to `showOpenFilePicker()` function will be passed to callback via second argument.

### mock.onSaveFilePicker(provider?: SaveFilePickerProvider): void
```ts
interface SaveFilePickerProvider {
    (
        fs: FileSystem,
        options: SaveFilePickerOptions
    ): string | undefined | Promise<string | undefined>;
}
```
Callback which will be called when `showSaveFilePicker()` is called.
It should return full file path to emulate user selection of given file.
To emulate user dialog abortion, return undefined from callback.
If returned file path doesn't exist, it will be created. Existing file is emptied, as in browsers.
Returned path must be a file (not directory) path.
All options passed to `showSaveFilePicker()` function will be passed to callback via second argument.

### mock.setDiskSize(size: number): void
Sets disk size of local file system. Use `mock.opfs().setTotalDiskSpace(size)` for OPFS.

### mock.setPermission(path: string, mode: FileSystemPermissionMode, state: PermissionState): void
Sets permission state for given path and mode, and for all descendants of the path. The path may not exist yet.
"denied" state is kept when the path is picked later, and when permission prompt is answered.

### mock.fs(): FileSystem
Returns virtual local file system. It is unlikely that you will use this in tests.

### mock.opfs(): FileSystem
Returns virtual origin private file system. Use it to prepare and check files in OPFS. Its main methods are
`exists(path)`, `isFile(path)`, `isDirectory(path)`, `makeDirectory(path, { recursive: true })`, `createFile(path)`,
`getFileDescriptor(path)`, `readFile(descriptor)`, `writeFile(descriptor, data)`, `getFileSize(path)`,
`remove(path, { recursive: true })` and `setTotalDiskSpace(size)`.

### mock.pm(): PermissionsManager
Returns permissions manager of local file system. It is unlikely that you will use this in tests.

## BootstrapOptions
Options that can be passed to the mock.install() method.

### diskSize: number
Virtual disk size of local file system in bytes.
Can be set after installation using `mock.setDiskSize()`.
Default: `Infinity`

### permissionsProvider: PermissionsProvider
```ts
interface PermissionsProvider {
    initial(
        fs: FileSystem,
        path: string
    ): { read: PermissionState; readwrite: PermissionState } | undefined;
    prompt: PromptPermissionProvider;
}
```
Implementation of PermissionsProvider interface. It is unlikely that you will need to change it.
* `initial()` is called when permission for the path is used first time. Returned states are used for the path and are
  inherited by its descendants. Return `undefined` to inherit states of the parent. If nothing is returned for the root
  (empty path), its states are "prompt".
* `prompt()` is called to answer permission prompt, unless PromptPermissionProvider is set.

### readPermission: PermissionState
Initial "read" permission state for file system entries.
Will be ignored if custom `permissionsProvider` option is set.
Default: `"granted"` if `readwritePermission` is `"granted"`, otherwise `"prompt"`.

### readwritePermission: PermissionState
Initial "readwrite" permission state for file system entries. `"granted"` grants "read" too, but if `readPermission` is
set to `"prompt"` or `"denied"` explicitly, that state is used for both modes.
Will be ignored if custom `permissionsProvider` option is set.
Default: `"prompt"`.

### resolveToPermission: "granted" | "denied"
Permission state to which permissions "prompt" state will be resolved, unless custom
PromptPermissionProvider callback (see below) is set.
Will be ignored if custom `permissionsProvider` option is set or if custom PromptPermissionProvider is set.
Default: `"granted"`.

### promptPermissionProvider: PromptPermissionProvider
Callback to resolve permission state on prompt.
See details above at `mock.onPromptPermission()` method description.

### entryNameValidator: EntryNameValidator
```ts
interface EntryNameValidator {
  /**
   * Returns boolean validation result of file system entry name.
   *
   * @param name Entry base name (not full path).
   * @param isFileName Boolean indicating that name is file name (not directory name).
   */
  isValidName(name: string, isFileName: boolean): boolean;
}
```
Default entry names validator forbids ".", "..", "" (empty string) as file and directory
names. It also forbids names that contain known forbidden characters.
If you need more control over names validation, you can set this option to custom
EntryNameValidator interface implementation. It is used for both local file system and OPFS.

### invalidCharsRegex: RegExp
Regular expression for testing for invalid characters. It is used by default EntryNameValidator
and is ignored if custom EntryNameValidator was set by previous option.
Default regular expression forbids following characters in file and directory names:
"/", "\", ":", "*", "?", '"' (double quote), "<", ">", "|".

### directoryPickerProvider: DirectoryPickerProvider
Callback for directory picker. See details above in `mock.onDirectoryPicker()`
method description.

### openFilePickerProvider: OpenFilePickerProvider
Callback for open file picker. See details above in `mock.onOpenFilePicker()`
method description.

### saveFilePickerProvider: SaveFilePickerProvider
Callback for save file picker. See details above in `mock.onSaveFilePicker()`
method description.

## Known limitations
* User activation, secure context and origin are not checked, so pickers and permission requests never reject with
  `SecurityError`.
* Handles can't be cloned, because JavaScript classes can't take part in structured cloning. `structuredClone()`,
  `postMessage()` and saving to IndexedDB throw `DataCloneError` for mock handles, while native handles support them. To
  test code which stores handles in IndexedDB, replace its storage layer, for example by a `Map`.
* `createSyncAccessHandle()` is available everywhere, so it can be tested without a worker. Browsers provide it only in
  dedicated workers. `FileSystemSyncAccessHandle` class is replaced only where it exists, i.e. in dedicated workers, so
  detection of its support gives the same result as without the mock. Elsewhere, import `SyncAccessHandle` from
  `fsa-mock` if you need the class.
* Only members of the global object where `mock.install()` was called are replaced. Workers and frames have their own ones.
* Handles which were created before `mock.install()` are native, and can't be used together with mock ones.
* Members which are not in the list at the beginning of this document are not mocked, for example `handle.move()`,
  `handle.remove()`, `FileSystemObserver` and `DataTransferItem.getAsFileSystemHandle()`.
