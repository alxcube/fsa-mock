import { toUnsignedLongLong } from "../utils";

/**
 * Converts value to FileSystemWriteChunkType in the same way as WebIDL does: BufferSource and Blob are returned as is,
 * other objects, null and undefined are converted to WriteParams, and the rest of values are converted to string.
 * Throws TypeError if value is not convertible. Members required by certain commands are not checked here, because their
 * absence is an error of the command itself.
 *
 * @param chunk
 */
export function convertWriteChunk(chunk: unknown): FileSystemWriteChunkType {
  if (isBlobOrBufferSource(chunk)) {
    return chunk;
  }
  if (
    chunk === null ||
    chunk === undefined ||
    typeof chunk === "object" ||
    typeof chunk === "function"
  ) {
    return convertWriteParams(chunk);
  }
  return convertToString(chunk);
}

/**
 * Converts value to WriteParams dictionary. Members which are not set are omitted.
 *
 * @param value
 */
function convertWriteParams(value: object | null | undefined): WriteParams {
  const { data, position, size, type } = (value ?? {}) as Record<
    keyof WriteParams,
    unknown
  >;
  if (type === undefined) {
    throwInvalidType("Required member is undefined.");
  }
  const command = convertToString(type);
  if (command !== "write" && command !== "seek" && command !== "truncate") {
    throwInvalidType(
      `The provided value '${command}' is not a valid enum value of type WriteCommandType.`
    );
  }

  const params: WriteParams = { type: command };
  if (data !== undefined) {
    params.data =
      data === null || isBlobOrBufferSource(data)
        ? data
        : convertToString(data);
  }
  if (position !== undefined) {
    params.position = position === null ? null : toUnsignedLongLong(position);
  }
  if (size !== undefined) {
    params.size = size === null ? null : toUnsignedLongLong(size);
  }
  return params;
}

/**
 * Checks if value is Blob or BufferSource. Throws TypeError if value is a view of shared memory, which is not allowed.
 *
 * @param value
 */
function isBlobOrBufferSource(value: unknown): value is Blob | BufferSource {
  if (ArrayBuffer.isView(value) && !(value.buffer instanceof ArrayBuffer)) {
    throw new TypeError(
      "Failed to execute 'write' on 'FileSystemWritableFileStream': The provided ArrayBufferView value must not be shared."
    );
  }
  return (
    value instanceof Blob ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  );
}

/**
 * Converts value to string. Unlike String(), throws TypeError if value is symbol.
 *
 * @param value
 */
function convertToString(value: unknown): string {
  return `${value}`;
}

/**
 * Throws TypeError about invalid 'type' member of WriteParams.
 *
 * @param reason
 */
function throwInvalidType(reason: string): never {
  throw new TypeError(
    `Failed to execute 'write' on 'FileSystemWritableFileStream': Failed to read the 'type' property from 'WriteParams': ${reason}`
  );
}
