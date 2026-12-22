import type { SyncAccessHandle } from "./SyncAccessHandle";
import type { FileDescriptor } from "../file-system";
import type { TemporaryFile } from "./TemporaryFile";
import type { PermissionsManager } from "../permissions";
import { throwNotFoundError } from "../errorHelpers";
import { toUint8Array, toUnsignedLongLong } from "../utils";

/**
 * UnderlyingSink implementation for WritableFileStream class.
 */
export class WritableFileStreamSink implements UnderlyingSink<FileSystemWriteChunkType> {
  /**
   * Text encoder.
   * @private
   */
  private textEncoder: TextEncoder;

  /**
   * File cursor.
   * @private
   */
  private cursor: number;

  /**
   * Actual file size.
   * @private
   */
  private fileSize: number;

  /**
   * Closed state flag.
   * @private
   */
  private isClosed = false;

  /**
   * Error state.
   * @private
   */
  private error?: unknown;

  /**
   * WritableFileStreamSink constructor.
   *
   * @param temporaryFile
   * @param descriptor
   * @param permissionsManager
   */
  constructor(
    private temporaryFile: TemporaryFile | SyncAccessHandle,
    private descriptor: FileDescriptor,
    private permissionsManager: PermissionsManager
  ) {
    this.textEncoder = new TextEncoder();
    this.cursor = 0;
    this.fileSize = this.temporaryFile.getSize();
  }

  /**
   * Writes content into the file at the current file cursor offset.
   *
   * @param chunk
   */
  async write(chunk: FileSystemWriteChunkType): Promise<void> {
    this.ensureNotInErrorState();
    this.ensureNotClosed("Cannot write to a CLOSED writable stream");
    this.ensureFileExists();
    this.ensureHasWritePermission();

    try {
      const writeParams = this.convertToWriteParams(chunk);

      this.validateWriteCommand(writeParams);

      switch (writeParams.type) {
        case "write": {
          const position =
            writeParams.position === undefined || writeParams.position === null
              ? undefined
              : toUnsignedLongLong(writeParams.position);
          return await this.doWrite(writeParams.data, position);
        }
        case "seek":
          return this.doSeek(toUnsignedLongLong(writeParams.position));
        case "truncate":
          return this.doTruncate(toUnsignedLongLong(writeParams.size));
      }
    } catch (e) {
      this.error = e;
      throw e;
    }
  }

  /**
   * Closes stream for further operations and flushes written data to disk.
   */
  async close(): Promise<void> {
    this.ensureNotClosed("Cannot close a CLOSED writable stream");
    this.ensureFileExists();
    this.ensureHasWritePermission();
    if (this.error) {
      throw new TypeError("Cannot close a ERRORED writable stream");
    }
    this.isClosed = true;
    this.temporaryFile.flush();
    this.temporaryFile.close();
  }

  /**
   * Aborts the stream, signaling that the producer can no longer successfully write to the stream and it is to be
   * immediately moved to an error state.
   *
   * @param reason
   */
  async abort(reason: unknown): Promise<void> {
    this.temporaryFile.close();
    this.error = reason;
  }

  /**
   * Converts data chunk to object in WriteParams form.
   *
   * @param chunk
   * @private
   */
  private convertToWriteParams(chunk: FileSystemWriteChunkType): WriteParams {
    if (chunk instanceof Blob || typeof chunk === "string") {
      return { type: "write", data: chunk };
    }
    if (typeof chunk === "object" && "type" in chunk) {
      return chunk;
    }
    return { type: "write", data: chunk };
  }

  /**
   * Performs data writing.
   *
   * @param data
   * @param position
   * @private
   */
  private async doWrite(
    data: BufferSource | Blob | string | unknown,
    position = this.cursor
  ) {
    const bytes = await this.convertToBytes(data);
    if (bytes.byteLength + position > this.fileSize) {
      this.doTruncate(bytes.byteLength + position);
    }
    const bytesWritten = this.temporaryFile.write(bytes, { at: position });
    this.cursor = position + bytesWritten;
  }

  /**
   * Performs truncation.
   *
   * @param size
   * @private
   */
  private doTruncate(size: number) {
    this.temporaryFile.truncate(size);
    if (size < this.cursor) {
      this.cursor = size;
    }
    this.fileSize = size;
  }

  /**
   * Changes file cursor position.
   *
   * @param position
   * @private
   */
  private doSeek(position: number) {
    this.cursor = position;
  }

  /**
   * Returns copy of bytes of given data.
   *
   * @param data
   * @private
   */
  private async convertToBytes(
    data: BufferSource | Blob | string | unknown
  ): Promise<Uint8Array> {
    if (data instanceof Blob) {
      return new Uint8Array(await data.arrayBuffer());
    }
    if (
      data instanceof ArrayBuffer ||
      (ArrayBuffer.isView(data) && data.buffer instanceof ArrayBuffer)
    ) {
      return new Uint8Array(toUint8Array(data));
    }
    return this.textEncoder.encode(String(data));
  }

  /**
   * Throws 'NotFoundError' DOMException if current file was removed.
   * @private
   */
  private ensureFileExists() {
    if (!this.permissionsManager.hasPath(this.descriptor.fullPath)) {
      throwNotFoundError();
    }
  }

  /**
   * Throws 'NotAllowedError' DOMException if there's no granted readwrite permission for current file.
   * @private
   */
  private ensureHasWritePermission() {
    if (
      this.permissionsManager.getState(
        this.descriptor.fullPath,
        "readwrite"
      ) !== "granted"
    ) {
      throw new DOMException(
        "The request is not allowed by the user agent or the platform in the current context.",
        "NotAllowedError"
      );
    }
  }

  /**
   * Checks if given object is in valid WriteParams form.
   *
   * @param command
   * @private
   */
  private validateWriteCommand(command: WriteParams) {
    if (command.type === "write") {
      if (command.data === undefined || command.data === null) {
        this.throwInvalidParams("write", "data");
      }
    } else if (command.type === "truncate") {
      if (command.size === undefined || command.size === null) {
        this.throwInvalidParams("truncate", "size");
      }
    } else if (command.type === "seek") {
      if (command.position === undefined || command.position === null) {
        this.throwInvalidParams("seek", "position");
      }
    } else {
      throw new TypeError(
        `Failed to execute 'write' on 'FileSystemWritableFileStream': Failed to read the 'type' property from 'WriteParams': The provided value '${command.type}' is not a valid enum value of type WriteCommandType.`
      );
    }
  }

  /**
   * Throws TypeError.
   *
   * @param commandName
   * @param argName
   * @private
   */
  private throwInvalidParams(commandName: string, argName: string): never {
    throw new TypeError(
      `Failed to execute 'write' on 'UnderlyingSinkBase': Invalid params passed. ${commandName} requires a ${argName} argument`
    );
  }

  /**
   * Throws TypeError if stream is in closed state.
   *
   * @param message
   * @private
   */
  private ensureNotClosed(message: string) {
    if (this.isClosed) {
      throw new TypeError(message);
    }
  }

  /**
   * Throws remembered error if stream is in error state.
   * @private
   */
  private ensureNotInErrorState() {
    if (this.error) {
      throw this.error;
    }
  }
}
