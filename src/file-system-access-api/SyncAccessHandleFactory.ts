import { SyncAccessHandle } from "./SyncAccessHandle";
import { TemporaryFile } from "./TemporaryFile";
import type { FileDescriptor, FileSystem } from "../file-system";
import { takeLock } from "../file-system/fileLocks";

/**
 * SyncAccessHandle factory class.
 */
export class SyncAccessHandleFactory {
  /**
   * SyncAccessHandleFactory constructor.
   *
   * @param fileSystem
   */
  constructor(private readonly fileSystem: FileSystem) {}

  /**
   * Creates new SyncAccessHandle instance, which holds exclusive lock on the file until it is closed.
   * Throws 'NoModificationAllowedError' DOMException if the file is already locked.
   *
   * @param descriptor
   */
  create(descriptor: FileDescriptor): SyncAccessHandle {
    return new SyncAccessHandle(
      descriptor,
      this.fileSystem,
      takeLock(descriptor, "exclusive")
    );
  }

  /**
   * Creates temporary file for WritableFileStreamSink. Unlike SyncAccessHandle, it doesn't change the file of given
   * descriptor until it is flushed.
   *
   * @param descriptor
   * @param keepContent
   */
  createTemporaryFile(
    descriptor: FileDescriptor,
    keepContent = false
  ): TemporaryFile {
    return new TemporaryFile(descriptor, this.fileSystem, keepContent);
  }
}
