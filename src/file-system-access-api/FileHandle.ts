import { Handle } from "./Handle";
import type { SyncAccessHandle } from "./SyncAccessHandle";
import type { FileDescriptor, FileSystem } from "../file-system";
import { throwNotFoundError } from "../errorHelpers";
import type { SyncAccessHandleFactory } from "./SyncAccessHandleFactory";
import type { WritableFileStreamFactory } from "./WritableFileStreamFactory";
import type { PermissionsManager } from "../permissions";
import { getFileType } from "./fileType";

/**
 * FileSystemFileHandle mock class.
 */
export class FileHandle extends Handle implements FileSystemFileHandle {
  /**
   * File descriptor.
   * @protected
   */
  declare protected descriptor: FileDescriptor;

  /**
   * {@inheritDoc}
   */
  declare readonly kind: "file";

  /**
   * {@inheritDoc}
   */
  declare readonly isFile: true;

  /**
   * {@inheritDoc}
   */
  declare readonly isDirectory: false;

  /**
   * FileHandle constructor.
   *
   * @param syncAccessHandleFactory
   * @param writableFileStreamFactory
   * @param descriptor
   * @param fileSystem
   * @param permissionsManager
   */
  constructor(
    private syncAccessHandleFactory: SyncAccessHandleFactory,
    private writableFileStreamFactory: WritableFileStreamFactory,
    descriptor: FileDescriptor,
    fileSystem: FileSystem,
    permissionsManager: PermissionsManager
  ) {
    super(descriptor, fileSystem, permissionsManager);
  }

  /**
   * {@inheritDoc}
   */
  async getFile(): Promise<File> {
    await this.ensurePermissionGranted("read");
    const descriptor = this.locateFile();
    const buffer = this.fileSystem.readFile(descriptor);
    return new File([buffer], this.name, {
      lastModified: descriptor.lastModified,
      type: getFileType(this.name),
    });
  }

  /**
   * Creates sync access handle. Rejects with 'InvalidStateError' DOMException if the file is not in origin private file
   * system. Unlike in browsers, the method is available not only in dedicated workers.
   */
  async createSyncAccessHandle(): Promise<SyncAccessHandle> {
    await this.ensurePermissionGranted("readwrite");
    if (!this.fileSystem.isOriginPrivate) {
      throw new DOMException(
        "Sync access handles can be created only for files in the origin private file system.",
        "InvalidStateError"
      );
    }
    return this.syncAccessHandleFactory.create(this.locateFile());
  }

  /**
   * {@inheritDoc}
   */
  async createWritable(
    options?: FileSystemCreateWritableOptions
  ): Promise<FileSystemWritableFileStream> {
    await this.ensurePermissionGranted("readwrite");
    return this.writableFileStreamFactory.create(
      this.locateFile(),
      options?.keepExistingData
    );
  }

  /**
   * Returns descriptor of the file, which currently exists at the path of this handle. Throws 'NotFoundError'
   * DOMException if there is no file or if the path is occupied by directory.
   * @private
   */
  private locateFile(): FileDescriptor {
    const descriptor = this.fileSystem.getDescriptor(this.descriptor.fullPath);
    if (descriptor?.type !== "file") {
      throwNotFoundError();
    }
    return descriptor;
  }
}
