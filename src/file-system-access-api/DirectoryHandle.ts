import { Handle } from "./Handle";
import { basename, normalizePath, pathSegments } from "../utils";
import type { FileHandle } from "./FileHandle";
import type {
  DirectoryDescriptor,
  FileDescriptor,
  FileSystem,
  EntryNameValidator,
} from "../file-system";
import { isLocked } from "../file-system/fileLocks";
import {
  throwNoModificationAllowedError,
  throwNotAllowedError,
  throwNotFoundError,
} from "../errorHelpers";
import type { DirectoryHandleFactory } from "./DirectoryHandleFactory.ts";
import type { FileHandleFactory } from "./FileHandleFactory.ts";
import type { PermissionsManager } from "../permissions";

/**
 * FileSystemDirectoryHandle mock class.
 */
export class DirectoryHandle
  extends Handle
  implements FileSystemDirectoryHandle
{
  /**
   * Directory descriptor.
   * @protected
   */
  declare protected descriptor: DirectoryDescriptor;

  /**
   * {@inheritDoc}
   */
  declare readonly kind: "directory";

  /**
   * {@inheritDoc}
   */
  declare readonly isDirectory: true;

  /**
   * {@inheritDoc}
   */
  declare readonly isFile: false;

  /**
   * DirectoryHandle constructor.
   *
   * @param directoryHandleFactory
   * @param fileHandleFactory
   * @param entryNameValidator
   * @param descriptor
   * @param fileSystem
   * @param permissionsManager
   */
  constructor(
    private directoryHandleFactory: DirectoryHandleFactory,
    private fileHandleFactory: FileHandleFactory,
    private entryNameValidator: EntryNameValidator,
    descriptor: DirectoryDescriptor,
    fileSystem: FileSystem,
    permissionsManager: PermissionsManager
  ) {
    super(descriptor, fileSystem, permissionsManager);
  }

  /**
   * {@inheritDoc}
   */
  [Symbol.asyncIterator](): AsyncIterableIterator<
    [string, FileSystemDirectoryHandle | FileSystemFileHandle]
  > {
    return this.entries();
  }

  /**
   * {@inheritDoc}
   */
  keys(): AsyncIterableIterator<string> {
    return this.createChildsAsyncIterable((name) => name);
  }

  /**
   * {@inheritDoc}
   */
  values(): AsyncIterableIterator<
    FileSystemDirectoryHandle | FileSystemFileHandle
  > {
    return this.createChildsAsyncIterable((name: string) =>
      this.createChildEntry(name)
    );
  }

  /**
   * {@inheritDoc}
   */
  entries(): AsyncIterableIterator<
    [string, FileSystemDirectoryHandle | FileSystemFileHandle]
  > {
    return this.createChildsAsyncIterable((name) => [
      name,
      this.createChildEntry(name),
    ]);
  }

  /**
   * {@inheritDoc}
   */
  async getDirectoryHandle(
    name: string,
    options: FileSystemGetDirectoryOptions = {}
  ): Promise<DirectoryHandle> {
    const { create = false } = options;
    await this.prepareChildAccess(name, create, false);
    this.ensureCurrentEntryExists();
    const path = this.getChildPath(name);
    const descriptor = this.fileSystem.getDirectoryDescriptor(path, { create });

    if (!descriptor) {
      throwNotFoundError();
    }

    return this.createDirectoryHandle(descriptor);
  }

  /**
   * {@inheritDoc}
   */
  async getFileHandle(
    name: string,
    options: FileSystemGetFileOptions = {}
  ): Promise<FileHandle> {
    const { create = false } = options;
    await this.prepareChildAccess(name, create, true);
    this.ensureCurrentEntryExists();
    const path = this.getChildPath(name);
    const descriptor = this.fileSystem.getFileDescriptor(path, { create });

    if (!descriptor) {
      throwNotFoundError();
    }

    return this.createFileHandle(descriptor);
  }

  /**
   * {@inheritDoc}
   */
  async removeEntry(
    name: string,
    options: FileSystemRemoveOptions = {}
  ): Promise<void> {
    this.validateEntryName(name, true, true);
    this.ensureCurrentEntryExists();
    await this.ensurePermissionGranted("readwrite", true);
    this.ensureCurrentEntryExists();
    const path = this.getChildPath(name);
    if (!this.fileSystem.exists(path)) {
      throwNotFoundError();
    }
    this.ensureNotLocked(path);
    const { recursive = false } = options;
    this.fileSystem.remove(path, { recursive });
  }

  /**
   * {@inheritDoc}
   */
  async resolve(possibleDescendant: Handle): Promise<string[] | null> {
    return this.getRelativePathSegments(possibleDescendant);
  }

  /**
   * Performs common checks before getting or creating child entry.
   *
   * @param name Child entry name.
   * @param create Create entry if it doesn't exist.
   * @param isFileHandle Treat path as file path.
   * @private
   */
  private async prepareChildAccess(
    name: string,
    create = false,
    isFileHandle = false
  ): Promise<void> {
    this.validateEntryName(name, isFileHandle);
    this.ensureCurrentEntryExists();
    const mode = create ? "readwrite" : "read";
    await this.ensurePermissionGranted(mode, create);
  }

  /**
   * Checks if current handle has granted permission of given mode and throws 'NotAllowedError' DOMException if it hasn't.
   *
   * @param mode
   * @param request Permission should be prompted if current permission state is 'prompt".
   * @private
   */
  private async ensurePermissionGranted(
    mode: FileSystemPermissionMode,
    request = false
  ) {
    let state;
    if (request) {
      state = await this.requestPermission({ mode });
    } else {
      state = await this.queryPermission({ mode });
    }
    if (state !== "granted") {
      throwNotAllowedError();
    }
  }

  /**
   * Checks if directory exists at the path of current handle and throws 'NotFoundError' DOMException if there is no entry
   * or if the path is occupied by file.
   * @private
   */
  private ensureCurrentEntryExists() {
    if (!this.fileSystem.isDirectory(this.descriptor.fullPath)) {
      throwNotFoundError();
    }
  }

  /**
   * Throws 'NoModificationAllowedError' DOMException if given path is path of locked file or of directory, which contains
   * locked files at any level.
   *
   * @param path
   * @private
   */
  private ensureNotLocked(path: string) {
    const paths = [path, ...this.fileSystem.getDescendantPaths(path)];
    for (const entryPath of paths) {
      const descriptor = this.fileSystem.getDescriptor(entryPath);
      if (descriptor?.type === "file" && isLocked(descriptor)) {
        throwNoModificationAllowedError();
      }
    }
  }

  /**
   * Creates handle for existing child file system entry.
   *
   * @param name
   * @private
   */
  private createChildEntry(name: string): FileHandle | DirectoryHandle {
    const descriptor = this.fileSystem.getDescriptor(this.getChildPath(name))!;
    return descriptor.type === "file"
      ? this.createFileHandle(descriptor)
      : this.createDirectoryHandle(descriptor);
  }

  /**
   * Returns full path of child entry by its name.
   *
   * @param name
   * @private
   */
  private getChildPath(name: string): string {
    return [...pathSegments(this.descriptor.fullPath), name].join("/");
  }

  /**
   * Creates FileHandle for child file.
   *
   * @param descriptor
   * @private
   */
  private createFileHandle(descriptor: FileDescriptor): FileHandle {
    this.permissionsManager.duplicate(
      this.descriptor.fullPath,
      descriptor.fullPath
    );
    return this.fileHandleFactory.create(descriptor);
  }

  /**
   * Creates DirectoryHandle for child directory.
   *
   * @param descriptor
   * @private
   */
  private createDirectoryHandle(
    descriptor: DirectoryDescriptor
  ): DirectoryHandle {
    this.permissionsManager.duplicate(
      this.descriptor.fullPath,
      descriptor.fullPath
    );
    return this.directoryHandleFactory.create(descriptor);
  }

  /**
   * {@inheritDoc}
   */
  getDirectory(
    name: string,
    options: FileSystemGetDirectoryOptions = {}
  ): Promise<FileSystemDirectoryHandle> {
    return this.getDirectoryHandle(name, options);
  }

  /**
   * {@inheritDoc}
   */
  getEntries(): AsyncIterableIterator<
    FileSystemDirectoryHandle | FileSystemFileHandle
  > {
    return this.values();
  }

  /**
   * {@inheritDoc}
   */
  getFile(
    name: string,
    options: FileSystemGetFileOptions = {}
  ): Promise<FileHandle> {
    return this.getFileHandle(name, options);
  }

  /**
   * Checks if given entry name is valid and throws TypeError if not.
   *
   * @param name
   * @param isFileName
   * @param isRemove
   * @private
   */
  private validateEntryName(
    name: string,
    isFileName: boolean,
    isRemove = false
  ) {
    const methodName = isRemove
      ? "removeEntry"
      : isFileName
        ? "getFileHandle"
        : "getDirectoryHandle";
    // Whatever the validator allows, the name must stay single segment of normalized path.
    const isSegment = !!name && basename(normalizePath(name)) === name;
    if (!isSegment || !this.entryNameValidator.isValidName(name, isFileName)) {
      throw new TypeError(
        `Failed to execute '${methodName}' on 'FileSystemDirectoryHandle': Name is not allowed.`
      );
    }
  }

  /**
   * Creates async iterable iterator for child entries. The list of entries is taken on the first step, so iteration
   * always ends, even if new entries are created on every step. Entries, which don't exist at the moment of their step,
   * are skipped.
   *
   * @param valueGetter Function, which creates iterator value for the name of existing child entry.
   * @private
   */
  private createChildsAsyncIterable<T>(
    valueGetter: (name: string) => T
  ): AsyncIterableIterator<T> {
    let childPaths: Iterator<string> | undefined;
    let isFinished = false;
    let ongoingStep: Promise<unknown> = Promise.resolve();

    const getNextResult = async (): Promise<IteratorResult<T, undefined>> => {
      if (!isFinished) {
        // As WebIDL requires, iterator is finished not only after the last entry, but after rejection too.
        isFinished = true;
        this.ensureCurrentEntryExists();
        await this.ensurePermissionGranted("read", false);
        this.ensureCurrentEntryExists();
        childPaths ??= this.fileSystem
          .getChildPaths(this.descriptor.fullPath)
          .values();
        let next = childPaths.next();
        while (!next.done && !this.fileSystem.exists(next.value)) {
          next = childPaths.next();
        }
        if (!next.done) {
          const value = valueGetter(basename(next.value));
          isFinished = false;
          return { done: false, value };
        }
      }
      return { done: true, value: undefined };
    };

    return {
      [Symbol.asyncIterator]() {
        return this;
      },
      next() {
        // Overlapping calls are queued.
        const step = ongoingStep.then(getNextResult, getNextResult);
        ongoingStep = step;
        return step;
      },
    };
  }
}
