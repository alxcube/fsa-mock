import { basename, isSubPath, pathSegments, relativePath } from "../utils";
import type { FileSystemEntryDescriptor, FileSystem } from "../file-system";
import type { PermissionsManager } from "../permissions";
import { throwNotAllowedError } from "../errorHelpers";

/**
 * Value, which can't be cloned.
 */
const uncloneable = () => {};

/**
 * FileSystemHandle mock class. Handle is bound to location, i.e. file system, path and kind of entry, but not to the
 * entry itself: it works with any entry of the same kind, which exists at the path at the moment of operation.
 */
export abstract class Handle implements FileSystemHandle {
  /**
   * JavaScript classes can't support structured cloning: the clone would be an object without methods. Own enumerable
   * property with a function makes structuredClone(), postMessage() and IndexedDB throw 'DataCloneError' DOMException
   * instead. The function is the same for all handles, so it doesn't affect their comparison in tests.
   * @protected
   */
  protected readonly uncloneable = uncloneable;

  /**
   * Stores file system entry name.
   * @private
   */
  private readonly _name: string;

  /**
   * {@inheritDoc}
   */
  readonly kind: FileSystemHandleKind;

  /**
   * {@inheritDoc}
   */
  readonly isFile: boolean;

  /**
   * {@inheritDoc}
   */
  readonly isDirectory: boolean;

  /**
   * Handle constructor.
   *
   * @param descriptor Defines path and kind of the handle. It becomes stale when the entry is removed, so descriptor of
   * current entry should be got from file system by the path.
   * @param fileSystem
   * @param permissionsManager
   * @protected
   */
  protected constructor(
    protected readonly descriptor: FileSystemEntryDescriptor,
    protected readonly fileSystem: FileSystem,
    protected readonly permissionsManager: PermissionsManager
  ) {
    this._name = basename(this.descriptor.fullPath);
    this.kind = this.descriptor.type === "file" ? "file" : "directory";
    this.isFile = this.kind === "file";
    this.isDirectory = !this.isFile;
  }

  /**
   * {@inheritDoc}
   */
  get name() {
    return this._name;
  }

  /**
   * {@inheritDoc}
   */
  async isSameEntry(other: Handle): Promise<boolean> {
    return (
      this.kind === other.kind &&
      this.fileSystem === other.fileSystem &&
      this.descriptor.fullPath === other.descriptor.fullPath
    );
  }

  /**
   * {@inheritDoc}
   */
  async queryPermission(
    descriptor: FileSystemHandlePermissionDescriptor = {}
  ): Promise<PermissionState> {
    const { mode = "read" } = descriptor;
    this.validatePermissionMode(mode, "queryPermission");
    return this.permissionsManager.getState(this.descriptor.fullPath, mode);
  }

  /**
   * {@inheritDoc}
   */
  async requestPermission(
    descriptor: FileSystemHandlePermissionDescriptor = {}
  ): Promise<PermissionState> {
    const { mode = "read" } = descriptor;
    this.validatePermissionMode(mode, "requestPermission");
    return this.permissionsManager.requestPermission(
      this.descriptor.fullPath,
      mode
    );
  }

  /**
   * Returns descriptor of file system entry, which exists at location of current handle. If there is no such entry,
   * returns descriptor the handle was created with.
   */
  getDescriptor(): FileSystemEntryDescriptor {
    const current = this.fileSystem.getDescriptor(this.descriptor.fullPath);
    return current?.type === this.descriptor.type ? current : this.descriptor;
  }

  /**
   * Returns path segments of given handle relative to current one, or null if given handle is not its descendant. Only
   * locations are compared, the entries may not exist.
   * Throws TypeError if given value is not a handle.
   *
   * @param other
   * @protected
   */
  protected getRelativePathSegments(other: Handle): string[] | null {
    if (!(other instanceof Handle)) {
      throw new TypeError("Parameter 1 is not of type 'FileSystemHandle'.");
    }
    const { fullPath } = this.descriptor;
    const { fullPath: otherPath } = other.descriptor;
    if (this.fileSystem !== other.fileSystem) {
      return null;
    }
    if (fullPath === otherPath) {
      return [];
    }
    return isSubPath(otherPath, fullPath)
      ? pathSegments(relativePath(otherPath, fullPath))
      : null;
  }

  /**
   * Checks if current handle has granted permission of given mode and throws 'NotAllowedError' DOMException if it hasn't.
   * As the spec requires, "readwrite" permission is requested, i.e. can be prompted, and "read" one is only queried.
   *
   * @param mode
   * @protected
   */
  protected async ensurePermissionGranted(mode: FileSystemPermissionMode) {
    const state =
      mode === "readwrite"
        ? await this.requestPermission({ mode })
        : await this.queryPermission({ mode });
    if (state !== "granted") {
      throwNotAllowedError();
    }
  }

  /**
   * Checks if permission mode is one of allowed permission modes ("read" of "readwrite") and throws TypeError if mode
   * is not allowed string.
   *
   * @param mode
   * @param method Method name for error message.
   * @private
   */
  private validatePermissionMode(mode: string, method: string) {
    if (mode !== "read" && mode !== "readwrite") {
      throw new TypeError(
        `Failed to execute '${method}' on 'FileSystemHandle': Failed to read the 'mode' property from 'FileSystemHandlePermissionDescriptor': The provided value '${mode}' is not a valid enum value of type FileSystemPermissionMode.`
      );
    }
  }
}
