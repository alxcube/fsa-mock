import {
  bootstrap,
  type BootstrapOptions,
  type GlobalContext,
} from "./bootstrap";
import {
  DirectoryHandle,
  DirectoryPickerProvider,
  FileHandle,
  Handle,
  OpenFilePickerProvider,
  SaveFilePickerProvider,
  SyncAccessHandle,
  WritableFileStream,
} from "./file-system-access-api";
import { replaceOriginals, restoreOriginals } from "./globalMembers.ts";
import type { FileSystem } from "./file-system";
import type {
  PermissionsManager,
  PromptPermissionProvider,
} from "./permissions";

/**
 * Library API class.
 */
export class API {
  /**
   * Mock context.
   * @private
   */
  private context?: GlobalContext;

  /**
   * Creates new context and replaces original File System Access API implementations to mocked ones. If the mock is
   * already installed, it is replaced by the new one.
   *
   * @param options
   */
  install(options: BootstrapOptions = {}) {
    const { pickersFactory, opfs } = (this.context = bootstrap(options));
    replaceOriginals(
      {
        FileSystemHandle: Handle,
        FileSystemFileHandle: FileHandle,
        FileSystemDirectoryHandle: DirectoryHandle,
        FileSystemWritableFileStream: WritableFileStream,
        showDirectoryPicker: pickersFactory.createShowDirectoryPicker(),
        showOpenFilePicker: pickersFactory.createShowOpenFilePicker(),
        showSaveFilePicker: pickersFactory.createShowSaveFilePicker(),
        // Browsers expose this class only in dedicated workers, and tested code may detect support of the API by it.
        ...("FileSystemSyncAccessHandle" in globalThis && {
          FileSystemSyncAccessHandle: SyncAccessHandle,
        }),
      },
      async () =>
        opfs.directoryHandleFactory.create(
          opfs.fileSystem.getDirectoryDescriptor("")
        )
    );
  }

  /**
   * Restores original File System Access API implementations. Does nothing if the mock is not installed.
   */
  uninstall() {
    if (this.context) {
      restoreOriginals();
      this.context = undefined;
    }
  }

  /**
   * Returns local FileSystem object, i.e. the one that pickers give access to. All helper methods work with it.
   */
  fs(): FileSystem {
    if (!this.context) {
      this.throwNotInstalled();
    }
    return this.context.fileSystem;
  }

  /**
   * Returns FileSystem object of origin private file system, which navigator.storage.getDirectory() gives access to.
   */
  opfs(): FileSystem {
    if (!this.context) {
      this.throwNotInstalled();
    }
    return this.context.opfs.fileSystem;
  }

  /**
   * Returns PermissionsManager object of local file system.
   */
  pm(): PermissionsManager {
    if (!this.context) {
      this.throwNotInstalled();
    }
    return this.context.permissionsManager;
  }

  /**
   * Helper method for checking path existence in file system.
   *
   * @param path
   */
  exists(path: string): boolean {
    return this.fs().exists(path);
  }

  /**
   * Helper method for checking file existence in file system.
   *
   * @param path
   */
  isFile(path: string): boolean {
    return this.fs().isFile(path);
  }

  /**
   * Helper method for checking directory existence in file system.
   *
   * @param path
   */
  isDir(path: string): boolean {
    return this.fs().isDirectory(path);
  }

  /**
   * Helper method for directory creation in file system. Creates directories recursively.
   *
   * @param path
   */
  makeDir(path: string): void {
    this.fs().makeDirectory(path, { recursive: true });
  }

  /**
   * Helper method for file creation in file system. Creates empty file of 0 bytes size, unless 'contents' argument is set.
   * If there is not enough disk space for contents, RangeError is thrown and the file is not created.
   *
   * @param path
   * @param contents
   */
  createFile(path: string, contents?: BufferSource): void {
    const descriptor = this.fs().createFile(path);
    if (contents) {
      try {
        this.fs().writeFile(descriptor, contents);
      } catch (e) {
        this.fs().remove(path);
        throw e;
      }
    }
  }

  /**
   * Returns copy of file contents as ArrayBuffer if it exists at given path.
   *
   * @param path
   */
  contents(path: string): ArrayBuffer | undefined {
    const fs = this.fs();
    const descriptor = fs.getDescriptor(path);
    if (!descriptor || descriptor.type !== "file") {
      return;
    }
    return fs.readFile(descriptor);
  }

  /**
   * Sets PromptPermissionProvider callback.
   *
   * @param provider
   */
  onPromptPermission(provider?: PromptPermissionProvider): void {
    this.pm().setPromptPermissionProvider(provider);
  }

  /**
   * Sets DirectoryPickerProvider callback.
   *
   * @param provider
   */
  onDirectoryPicker(provider?: DirectoryPickerProvider): void {
    if (!this.context) {
      this.throwNotInstalled();
    }
    this.context.pickersFactory.setDirectoryPickerProvider(provider);
  }

  /**
   * Sets OpenFilePickerProvider callback.
   *
   * @param provider
   */
  onOpenFilePicker(provider?: OpenFilePickerProvider): void {
    if (!this.context) {
      this.throwNotInstalled();
    }
    this.context.pickersFactory.setOpenFilePickerProvider(provider);
  }

  /**
   * Sets SaveFilePickerProvider callback.
   *
   * @param provider
   */
  onSaveFilePicker(provider?: SaveFilePickerProvider): void {
    if (!this.context) {
      this.throwNotInstalled();
    }
    this.context.pickersFactory.setSaveFilePickerProvider(provider);
  }

  /**
   * Sets disk size of local file system.
   *
   * @param size
   */
  setDiskSize(size: number): void {
    this.fs().setTotalDiskSpace(size);
  }

  /**
   * Sets permission for given path, which may not exist yet, and for all its descendants. "denied" state is not changed
   * by pickers and by answers to permission prompts.
   *
   * @param path
   * @param mode
   * @param state
   */
  setPermission(
    path: string,
    mode: FileSystemPermissionMode,
    state: PermissionState
  ): void {
    this.pm().setState(path, mode, state);
  }

  /**
   * Throws 'InvalidStateError' DOMException.
   * @private
   */
  private throwNotInstalled(): never {
    throw new DOMException("Mock is not installed", "InvalidStateError");
  }
}
