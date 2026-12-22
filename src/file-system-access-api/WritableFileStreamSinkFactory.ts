import { WritableFileStreamSink } from "./WritableFileStreamSink";
import type { FileDescriptor } from "../file-system";
import { takeLock } from "../file-system/fileLocks";
import type { SyncAccessHandleFactory } from "./SyncAccessHandleFactory";
import type { PermissionsManager } from "../permissions";

/**
 * WritableFileStreamSink factory class.
 */
export class WritableFileStreamSinkFactory {
  /**
   * WritableFileStreamSinkFactory constructor.
   *
   * @param syncAccessHandleFactory
   * @param permissionsManager
   */
  constructor(
    private syncAccessHandleFactory: SyncAccessHandleFactory,
    private readonly permissionsManager: PermissionsManager
  ) {}

  /**
   * Creates new WritableFileStreamSink instance, which holds shared lock on the file until it is closed, aborted or
   * errored.
   * Throws 'NoModificationAllowedError' DOMException if the file has exclusive lock.
   *
   * @param descriptor
   * @param keepContent
   */
  create(
    descriptor: FileDescriptor,
    keepContent = false
  ): WritableFileStreamSink {
    const temporaryFile = this.syncAccessHandleFactory.createTemporaryFile(
      descriptor,
      keepContent
    );
    return new WritableFileStreamSink(
      temporaryFile,
      descriptor,
      this.permissionsManager,
      takeLock(descriptor, "shared")
    );
  }
}
