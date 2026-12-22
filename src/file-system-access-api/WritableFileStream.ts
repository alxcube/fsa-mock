import { toUnsignedLongLong } from "../utils";

/**
 * FileSystemWritableFileStream mock.
 */
export class WritableFileStream
  extends WritableStream<FileSystemWriteChunkType>
  implements FileSystemWritableFileStream
{
  /**
   * {@inheritDoc}
   */
  async seek(position: number): Promise<void> {
    this.ensureHasArgument("seek", arguments.length);
    return this.write({ type: "seek", position: toUnsignedLongLong(position) });
  }

  /**
   * {@inheritDoc}
   */
  async truncate(size: number): Promise<void> {
    this.ensureHasArgument("truncate", arguments.length);
    return this.write({ type: "truncate", size: toUnsignedLongLong(size) });
  }

  /**
   * {@inheritDoc}
   */
  async write(data: FileSystemWriteChunkType): Promise<void> {
    const writer = this.getWriter();
    // Writer is released as soon as the chunk is queued, so operations may be called without awaiting previous ones.
    const result = writer.write(data);
    writer.releaseLock();
    return result;
  }

  /**
   * Throws TypeError if method was called without arguments.
   *
   * @param methodName
   * @param argumentsCount
   * @private
   */
  private ensureHasArgument(methodName: string, argumentsCount: number) {
    if (!argumentsCount) {
      throw new TypeError(
        `Failed to execute '${methodName}' on 'FileSystemWritableFileStream': 1 argument required, but only 0 present.`
      );
    }
  }
}
