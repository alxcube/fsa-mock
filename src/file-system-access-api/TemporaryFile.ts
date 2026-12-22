import type { FileDescriptor, FileSystem } from "../file-system";
import { throwNotFoundError, throwQuotaExceededError } from "../errorHelpers";
import { resizeContents, writeToContents } from "./fileContents";

/**
 * Temporary file of WritableFileStreamSink. Collects changes in its own buffer and replaces contents of target file only
 * when flush() is called.
 */
export class TemporaryFile {
  /**
   * Temporary file data.
   * @private
   */
  private contents: ArrayBuffer;

  /**
   * Closed state flag.
   * @private
   */
  private isClosed = false;

  /**
   * TemporaryFile constructor.
   *
   * @param fileDescriptor Target file descriptor.
   * @param fileSystem
   * @param keepContent Flag to copy existing target file content in temporary file.
   */
  constructor(
    private fileDescriptor: FileDescriptor,
    private fileSystem: FileSystem,
    keepContent = false
  ) {
    this.contents = keepContent
      ? this.fileSystem.readFile(this.fileDescriptor)
      : new ArrayBuffer(0);
  }

  /**
   * Discards temporary data and disables any further operations.
   */
  close() {
    this.isClosed = true;
    this.contents = new ArrayBuffer(0);
  }

  /**
   * Replaces target file contents with temporary file contents.
   * Throws 'QuotaExceededError' DOMException if there is not enough space on disk.
   */
  flush() {
    this.ensureNotClosed();
    if (this.contents.byteLength > this.getAvailableSpace()) {
      throwQuotaExceededError();
    }
    this.fileSystem.writeFile(this.fileDescriptor, this.contents);
  }

  /**
   * Throws 'NotFoundError' DOMException if target file was removed, even if another file exists at its path now.
   */
  ensureTargetExists() {
    if (!this.fileSystem.isValidDescriptor(this.fileDescriptor)) {
      throwNotFoundError();
    }
  }

  /**
   * Returns the size of temporary file in bytes.
   */
  getSize(): number {
    this.ensureNotClosed();
    return this.contents.byteLength;
  }

  /**
   * Resizes temporary file to a specified number of bytes.
   *
   * @param size
   */
  truncate(size: number) {
    this.ensureNotClosed();
    this.contents = resizeContents(
      this.contents,
      size,
      this.getAvailableSpace()
    );
  }

  /**
   * Writes data at given offset and returns number of written bytes.
   *
   * @param data
   * @param options
   */
  write(data: AllowSharedBufferSource, options: { at: number }): number {
    this.ensureNotClosed();
    this.contents = writeToContents(
      this.contents,
      data,
      options.at,
      this.getAvailableSpace()
    );
    return data.byteLength;
  }

  /**
   * Returns the largest size, which target file can have.
   * @private
   */
  private getAvailableSpace(): number {
    return this.fileSystem.getAvailableSpace(this.fileDescriptor);
  }

  /**
   * Throws 'InvalidStateError' DOMException if temporary file is closed.
   * @private
   */
  private ensureNotClosed() {
    if (this.isClosed) {
      throw new DOMException("Temporary file is closed.", "InvalidStateError");
    }
  }
}
