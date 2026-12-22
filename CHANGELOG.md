# Changelog

## 2.0.0

The mock was checked against the current [File System](https://fs.spec.whatwg.org/) and
[File System Access](https://wicg.github.io/file-system-access/) specifications and against Chrome. Tests which relied on
wrong behaviour of the mock may need changes.

Requirements for browsers are the same as in 1.0.0: Chrome 87, Edge 88, Firefox 78, Safari 14.

### Breaking changes

#### Permissions and pickers

- `showSaveFilePicker()` grants "read" and "readwrite" for the picked file by itself, without a prompt.
  *Migration:* `mock.onPromptPermission(() => "denied")` doesn't make saving fail anymore. Use
  `mock.setPermission(path, "readwrite", "denied")`, which works before the file exists. The error is now thrown by
  `createWritable()`, not by the picker.
- `showSaveFilePicker()` empties existing file.
  *Migration:* expect the picked file to be empty right after the pick.
- `showOpenFilePicker()` grants "read" only for picked files and doesn't prompt. It used to request "read" for the parent
  directory, which gave access to all its contents.
  *Migration:* set permission of other files with `mock.setPermission()`. To deny reading, set "denied" beforehand.
- `showDirectoryPicker()` grants "read" without a prompt, and prompts only for "readwrite" mode. If it is denied, the
  picker rejects with `AbortError` instead of `NotAllowedError`.
  *Migration:* change the expected error, and don't expect prompts for "read".
- `createWritable()` and `createSyncAccessHandle()` prompt for "readwrite" permission. They used to reject if permission
  wasn't granted yet.
  *Migration:* prompts are answered with "granted" by default, so if a test expects `NotAllowedError`, add
  `mock.onPromptPermission(() => "denied")` or the `resolveToPermission: "denied"` option.
- "denied" state is not changed by pickers and by answers to prompts.
  *Migration:* change it with `mock.setPermission()`.
- Getting and listing of child entries doesn't overwrite their permissions with permissions of the directory, so states
  set for children are kept.
  *Migration:* remove states of children which had no effect before.
- "readwrite" can't be "granted" when "read" is not: `readwritePermission: "granted"` with explicit
  `readPermission: "prompt"` gives "prompt" for both modes.
  *Migration:* set only `readwritePermission: "granted"`, it grants "read" too.
- Pickers validate their options (`types`, `excludeAcceptAllOption`, `id`, `startIn`, `mode`) and reject with `TypeError`
  before the callback is called.
  *Migration:* fix the options, browsers reject them too.
- Permission is checked before existence: without permission, handle of removed entry gives `NotAllowedError` instead of
  `NotFoundError`.
  *Migration:* grant permission if a test expects `NotFoundError`.
- `PermissionsProvider.initial()` is called lazily, on the first use of a path, which may not exist, and may return
  `undefined` to inherit states of the parent. States it returns for a child are used now; they used to be overwritten
  by states of the parent.
  *Migration:* return states only for the paths which must differ from their parents, and `undefined` for the others.

#### Origin private file system

- `navigator.storage.getDirectory()` is mocked. Code under test used to get real OPFS handles.
  *Migration:* prepare and check files with `mock.opfs()`.
- `createSyncAccessHandle()` works only in OPFS, for other files it rejects with `InvalidStateError`.
  *Migration:* get the file from `navigator.storage.getDirectory()`.

#### Files, handles and streams

- Open streams and sync access handles lock their files. Conflicting `createWritable()`, `createSyncAccessHandle()` and
  `removeEntry()` reject with `NoModificationAllowedError`.
  *Migration:* close or abort streams and close sync access handles before the file is opened again or removed.
- Sync access handle changes the file directly. Changes used to be visible only after `flush()`, and were lost without
  it.
  *Migration:* don't expect old contents before `flush()`.
- Handles are bound to paths, not to particular entries: handle of removed entry works again when an entry of the same kind
  is created at the same path. `isSameEntry()` and `resolve()` compare locations, even if the entries don't exist.
  *Migration:* don't expect `NotFoundError` after the entry was created again.
- `write()` rejects with `TypeError` for objects which are not valid chunks. They used to be written as strings, for example
  "[object Object]". The stream stays usable after that.
  *Migration:* convert such values to strings explicitly.
- Numeric arguments are converted according to WebIDL. For example, `NaN` or infinite `at` of sync access handle throws
  `TypeError`, and `seek()` and `truncate()` of a stream without argument reject with `TypeError`.
  *Migration:* pass valid numbers.
- Directory iterators check permission and take the list of entries on the first `next()` call. Removed entries are skipped,
  they used to finish the iteration.
  *Migration:* don't expect the state at the moment of the iterator's creation.
- `File.type` of files returned by `getFile()` is derived from file name extension. It used to be always empty.
  *Migration:* update comparisons with an empty string.
- `structuredClone()`, `postMessage()` and saving to IndexedDB throw `DataCloneError` for mock handles. They used to
  produce objects without methods.
  *Migration:* replace the storage of handles in tests, see "Known limitations" in README.

#### Paths and virtual file system

- Paths are normalized: slashes and backslashes, leading, trailing and repeated slashes, "." and ".." segments. `/dir/file`
  and `dir/file` used to be different paths.
  *Migration:* expect normalized paths in callbacks and descriptors.
- Files can't be created inside of files, `TypeError` is thrown.
  *Migration:* use different names for files and directories.
- `FileSystem.readFile()`, `FileSystem.writeFile()`, `mock.contents()` and `mock.createFile()` copy the data.
  *Migration:* write changed data with `writeFile()` instead of changing the buffer.

#### Installation

- `mock.uninstall()` does nothing if the mock is not installed. Originals are saved by `mock.install()`, not when the
  package is imported.
  *Migration:* install polyfills before `mock.install()`; they are restored now.

#### Exported classes and types

These changes matter only if you create the classes by yourself.

- `PermissionsManager.duplicate()` is removed, because permissions are inherited.
  *Migration:* use `setState()` or `grant()`.
- `SyncAccessHandle` constructor and `SyncAccessHandleFactory.create()` don't have the `keepContent` parameter: opening
  never empties the file. The third parameter of the constructor is now a callback which releases the lock.
  *Migration:* remove the argument, and call `truncate(0)` to empty the file.
- `WritableFileStreamSink` constructor takes `TemporaryFile` instead of `SyncAccessHandle`, and optional callback, which
  releases the lock.
  *Migration:* create it with `SyncAccessHandleFactory.createTemporaryFile()`.
- `GlobalContext`, returned by `bootstrap()`, has a new `opfs` member.
- Protected method `Handle.ensureHasPermission()` is replaced by `ensurePermissionGranted(mode)`.
- Type declarations are in `dist/fsa-mock.d.mts` and `dist/fsa-mock.d.cts` instead of `dist/fsa-mock.d.ts`, separately for
  ESM and CommonJS.
  *Migration:* nothing to do if you import the package by its name.

### Fixed

- `mock.uninstall()` restores the exact original state, including property descriptors, and removes members which didn't
  exist. `"showOpenFilePicker" in window` used to stay `true`. Repeated `mock.install()` is safe.
- The package can be imported and used in Node.js. It used to fail with `self is not defined`.
- Typed arrays and `DataView` over a part of a buffer are read and written within their bounds.
- `write()`, `seek()` and `truncate()` of a stream can be called without awaiting previous calls, and the stream doesn't
  stay locked after failed write.
- Lack of disk space always gives `QuotaExceededError` in streams and sync access handles, and failed operation leaves data
  and cursor of sync access handle unmodified.
- `mock.createFile()` doesn't leave an empty file when contents don't fit on disk.
- Concurrent permission requests for the same path cause one prompt. State set while the prompt is open is respected.
- `invalidCharsRegex` option works with "g" and "y" flags.
- Entry names with slashes are never allowed, whatever custom `EntryNameValidator` returns.

### Added

- `mock.opfs()`, which returns file system of OPFS.
- `mock.setPermission()` works for paths which don't exist yet.
- `FileSystem.writeFile()` accepts any buffer source.
- `PermissionsManager.grant()`, `FileSystem.getAvailableSpace()`, `FileSystem.isOriginPrivate`, `start` and `end` parameters
  of `FileSystem.readFile()`, `TemporaryFile` class, `FileSystemContext` type.
- `normalizePath()`, `toUint8Array()`, `toUnsignedLongLong()`, `enforceUnsignedLongLong()`,
  `throwNoModificationAllowedError()` and `throwQuotaExceededError()` helpers.

### Differences from Chrome

Where Chrome differs from the specifications, the mock follows the specifications (compared with Chrome 159):

- `createWritable()` of removed file rejects with `NotFoundError`. Chrome creates the file on close, unless
  `keepExistingData` is set.
- When the path of a handle is occupied by an entry of another kind, operations reject with `NotFoundError`. In Chrome some
  of them reject with `TypeMismatchError`, and `getFile()` succeeds for a directory.
- `resolve()` returns `[]` for file handle with the same path as the directory. Chrome returns `null`.
- Iterator of a directory removed before the first `next()` rejects with `NotFoundError`. Chrome may just finish it.
- `write({ type: "seek" })` without `position` rejects with `TypeError`. Chrome rejects with `SyntaxError`.
- Empty write past the end of the file extends it. Chrome doesn't change the size.
- MIME types like `text/plain;a` are accepted in `types` option of pickers, because they have no parameters after parsing.
  Chrome rejects them with `TypeError`.
- `excludeAcceptAllOption: true` is accepted with `types: [{}]`. Chrome rejects it with `TypeError`.

See "Known limitations" in README for other differences from browsers.
