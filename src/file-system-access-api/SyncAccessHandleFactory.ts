import { SyncAccessHandle } from "./SyncAccessHandle";
import { TemporaryFile } from "./TemporaryFile";
import type { FileDescriptor, FileSystem } from "../file-system";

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
   * Creates new SyncAccessHandle instance.
   *
   * @param descriptor
   * @param keepContent
   */
  create(descriptor: FileDescriptor, keepContent = false): SyncAccessHandle {
    return new SyncAccessHandle(descriptor, this.fileSystem, keepContent);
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
