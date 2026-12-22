import type { FileSystem, FileDescriptor } from "../file-system";
import { enforceUnsignedLongLong, toUint8Array } from "../utils";
import { resizeContents, writeToContents } from "./fileContents";

/**
 * SyncAccessHandle mock.
 */
export class SyncAccessHandle {
  /**
   * Handle state.
   * @private
   */
  private state: "open" | "closed";

  /**
   * File cursor.
   * @private
   */
  private cursor: number;

  /**
   * SyncAccessHandle constructor.
   *
   * @param fileDescriptor
   * @param fileSystem
   * @param keepContent Flag to keep existing file content. If it is not set, the file is emptied.
   */
  constructor(
    private fileDescriptor: FileDescriptor,
    private fileSystem: FileSystem,
    keepContent = false
  ) {
    this.state = "open";
    this.cursor = 0;
    if (!keepContent && this.fileDescriptor.size) {
      this.fileSystem.writeFile(this.fileDescriptor, new ArrayBuffer(0));
    }
  }

  /**
   * Closes an open synchronous file handle, disabling any further operations on it.
   */
  close() {
    if (this.state === "closed") {
      return;
    }
    this.state = "closed";
    return;
  }

  /**
   * Persists any changes made to the file associated with the handle via the write() method to disk. The write() and
   * truncate() methods change the file directly, so there is nothing left to persist in virtual file system.
   */
  flush() {
    this.ensureNotClosed();
  }

  /**
   * Returns the size of the file associated with the handle in bytes.
   */
  getSize(): number {
    this.ensureNotClosed();
    return this.fileDescriptor.size;
  }

  /**
   * Reads the content of the file associated with the handle into a specified buffer, optionally at a given offset.
   *
   * @param buffer
   * @param options
   */
  read(
    buffer: ArrayBuffer | ArrayBufferView,
    options: { at?: number } = {}
  ): number {
    const at = this.convertOffset(options.at);
    this.ensureNotClosed();
    const readStart = at ?? this.cursor;
    const fileSize = this.getSize();
    if (readStart > fileSize) {
      this.cursor = fileSize;
      return 0;
    }
    const target = toUint8Array(buffer);
    const bytes = this.fileSystem.readFile(
      this.fileDescriptor,
      readStart,
      readStart + target.byteLength
    );
    target.set(new Uint8Array(bytes));
    this.cursor = readStart + bytes.byteLength;
    return bytes.byteLength;
  }

  /**
   * Resizes the file associated with the handle to a specified number of bytes.
   *
   * @param bytesLength
   */
  truncate(bytesLength: number) {
    const newSize = enforceUnsignedLongLong(bytesLength);
    this.ensureNotClosed();
    if (newSize !== this.getSize()) {
      const contents = resizeContents(
        this.fileSystem.readFile(this.fileDescriptor),
        newSize,
        this.fileSystem.getAvailableSpace(this.fileDescriptor)
      );
      this.fileSystem.writeFile(this.fileDescriptor, contents);
    }
    if (this.cursor > newSize) {
      this.cursor = newSize;
    }
  }

  /**
   * Writes the content of a specified buffer to the file associated with the handle, optionally at a given offset.
   *
   * @param buffer
   * @param options
   */
  write(
    buffer: ArrayBuffer | ArrayBufferView,
    options: { at?: number } = {}
  ): number {
    const at = this.convertOffset(options.at);
    this.ensureNotClosed();
    const writePosition = at ?? this.cursor;
    const contents = writeToContents(
      this.fileSystem.readFile(this.fileDescriptor),
      buffer,
      writePosition,
      this.fileSystem.getAvailableSpace(this.fileDescriptor)
    );
    this.fileSystem.writeFile(this.fileDescriptor, contents);
    this.cursor = writePosition + buffer.byteLength;
    return buffer.byteLength;
  }

  /**
   * Converts 'at' option to integer. Returns undefined if option is not set.
   *
   * @param at
   * @private
   */
  private convertOffset(at: unknown): number | undefined {
    return at === undefined ? undefined : enforceUnsignedLongLong(at);
  }

  /**
   * Throws 'InvalidStateError' DOMException if handle is closed.
   * @private
   */
  private ensureNotClosed() {
    if (this.state === "closed") {
      throw new DOMException(
        "FileSystemSyncAccessHandle is closed.",
        "InvalidStateError"
      );
    }
  }
}
