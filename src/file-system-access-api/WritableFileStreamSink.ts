import type { FileDescriptor } from "../file-system";
import type { TemporaryFile } from "./TemporaryFile";
import type { PermissionsManager } from "../permissions";
import { toUint8Array } from "../utils";
import { convertWriteChunk } from "./convertWriteChunk";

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
   * @param releaseLock Callback, which releases the lock on the file when sink can't be used anymore.
   */
  constructor(
    private temporaryFile: TemporaryFile,
    private descriptor: FileDescriptor,
    private permissionsManager: PermissionsManager,
    private releaseLock?: () => void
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

    try {
      const writeParams = this.convertToWriteParams(chunk);

      this.temporaryFile.ensureTargetExists();
      this.ensureHasWritePermission();
      this.validateWriteCommand(writeParams);

      switch (writeParams.type) {
        case "write":
          return await this.doWrite(
            writeParams.data!,
            writeParams.position ?? undefined
          );
        case "seek":
          return this.doSeek(writeParams.position!);
        case "truncate":
          return this.doTruncate(writeParams.size!);
      }
    } catch (e) {
      // Errored stream calls neither close() nor abort() of its sink, so this is the last chance to release the lock.
      this.fail(e);
    }
  }

  /**
   * Closes stream for further operations and flushes written data to disk.
   */
  async close(): Promise<void> {
    this.ensureNotClosed("Cannot close a CLOSED writable stream");
    try {
      this.temporaryFile.ensureTargetExists();
      this.ensureHasWritePermission();
      if (this.error) {
        throw new TypeError("Cannot close a ERRORED writable stream");
      }
      this.temporaryFile.flush();
    } catch (e) {
      this.fail(e);
    }
    this.isClosed = true;
    this.temporaryFile.close();
    this.releaseLock?.();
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
    this.releaseLock?.();
  }

  /**
   * Puts sink into error state, releases the lock and throws given error.
   *
   * @param error
   * @private
   */
  private fail(error: unknown): never {
    this.error ??= error;
    this.releaseLock?.();
    throw error;
  }

  /**
   * Converts data chunk to object in WriteParams form.
   *
   * @param chunk
   * @private
   */
  private convertToWriteParams(chunk: FileSystemWriteChunkType): WriteParams {
    const converted = convertWriteChunk(chunk);
    if (typeof converted === "object" && "type" in converted) {
      // Blob has 'type' property too.
      return converted instanceof Blob
        ? { type: "write", data: converted }
        : converted;
    }
    return { type: "write", data: converted };
  }

  /**
   * Performs data writing.
   *
   * @param data
   * @param position
   * @private
   */
  private async doWrite(
    data: BufferSource | Blob | string,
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
    data: BufferSource | Blob | string
  ): Promise<Uint8Array> {
    if (data instanceof Blob) {
      return new Uint8Array(await data.arrayBuffer());
    }
    if (typeof data === "string") {
      return this.textEncoder.encode(data);
    }
    return new Uint8Array(toUint8Array(data));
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
   * Checks if given command has the member it requires.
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
