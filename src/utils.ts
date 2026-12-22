/**
 * Splits path string into array of path segments.
 *
 * @param path
 */
export function pathSegments(path: string): string[] {
  return path.split(/[/\\]/g).filter((segment) => !!segment.length);
}

/**
 * Returns path in the form used by FileSystem: segments are joined by single slashes, without leading and trailing ones.
 * Backslashes are treated as slashes. "." and ".." segments are resolved, and ".." at the root stays at the root, as in
 * POSIX. So all paths, which point to the same entry, are normalized to the same string.
 *
 * @param path
 */
export function normalizePath(path: string): string {
  const normalized: string[] = [];
  for (const segment of pathSegments(path)) {
    if (segment === "..") {
      normalized.pop();
    } else if (segment !== ".") {
      normalized.push(segment);
    }
  }
  return normalized.join("/");
}

/**
 * Returns base name of path string.
 *
 * @param path
 */
export function basename(path: string): string {
  if (!path.length) {
    return "";
  }
  const segments = pathSegments(path);
  return segments[segments.length - 1];
}

/**
 * Returns parent path of given path or null if path is root path.
 *
 * @param path
 */
export function dirname(path: string): string | null {
  const segments = pathSegments(path);
  if (!segments.length) {
    return null;
  }
  segments.pop();
  return segments.join("/");
}

/**
 * Returns true if given 'subPath' is descendant of given 'path'.
 *
 * @param subPath
 * @param path
 */
export function isSubPath(subPath: string, path: string): boolean {
  if (path !== "") {
    path = path.replace(/\/+$/, "") + "/";
  }
  return subPath.startsWith(path);
}

/**
 * Returns relative path of given descendant 'subPath' to given ancestor 'path'.
 * Throws error if given subPath is not descendant of path.
 *
 * @param subPath
 * @param path
 */
export function relativePath(subPath: string, path: string): string {
  if (!isSubPath(subPath, path)) {
    throw new Error(`"${subPath}" is not sub-path of "${path}"`);
  }
  const subPathSegments = pathSegments(subPath);
  const parentPathSegments = pathSegments(path);
  return subPathSegments.slice(parentPathSegments.length).join("/");
}

/**
 * Returns true if given 'childPath' is actually child path of given 'path'.
 *
 * @param childPath
 * @param path
 */
export function isChildPath(childPath: string, path: string): boolean {
  if (!isSubPath(childPath, path)) {
    return false;
  }
  return relativePath(childPath, path).indexOf("/") < 0;
}

/**
 * Options of copyArrayBuffer() function.
 */
export interface CopyArrayBufferOptions {
  /**
   * Start offset (inclusive) of source buffer to copy bytes from.
   */
  sourceStartOffset?: number;
  /**
   * End offset (exclusive) of source buffer to copy bytes to.
   */
  sourceEndOffset?: number;
  /**
   * Start offset (inclusive) of destination buffer to put bytes sequence to.
   */
  destinationOffset?: number;
}

/**
 * Copies contents from one source ArrayBuffer to destination ArrayBuffer.
 *
 * @param source
 * @param destination
 * @param options
 */
export function copyArrayBuffer(
  source: ArrayBufferLike,
  destination: ArrayBufferLike,
  options: CopyArrayBufferOptions = {}
): number {
  const {
    sourceStartOffset = 0,
    sourceEndOffset = source.byteLength,
    destinationOffset = 0,
  } = options;

  if (sourceStartOffset < 0 || sourceStartOffset > source.byteLength) {
    throw new RangeError(
      "Option 'sourceStartOffset' must be between 0 and source ArrayBuffer's byte length."
    );
  }

  if (sourceEndOffset < sourceStartOffset) {
    throw new RangeError(
      "Option 'sourceEndOffset' must be greater than of equal option 'sourceStartOffset'"
    );
  }

  if (destinationOffset < 0 || destinationOffset > destination.byteLength) {
    throw new RangeError(
      "Option 'destinationOffset' must be between 0 and destination ArrayBuffer's byte length."
    );
  }

  const sourceView = new Uint8Array(source);
  const destinationView = new Uint8Array(destination);

  const bytesToWrite = sourceEndOffset - sourceStartOffset;
  const availableMemory = destinationView.byteLength - destinationOffset;
  const sliceEnd =
    bytesToWrite > availableMemory
      ? sourceEndOffset - (bytesToWrite - availableMemory)
      : sourceEndOffset;

  const chunk =
    sourceStartOffset || sliceEnd < source.byteLength
      ? sourceView.slice(sourceStartOffset, sliceEnd)
      : sourceView;

  destinationView.set(chunk, destinationOffset);
  return chunk.byteLength;
}

/**
 * Returns Uint8Array over exactly the same bytes, which are covered by given BufferSource. The bytes are not copied.
 *
 * @param source
 */
export function toUint8Array(source: AllowSharedBufferSource): Uint8Array {
  return ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
}

/**
 * Concatenates multiple BufferSource's into single ArrayBuffer.
 *
 * @param bufferSources
 */
export function concatArrayBuffers(
  bufferSources: AllowSharedBufferSource[]
): ArrayBuffer {
  const chunks = bufferSources.map(toUint8Array);
  const result = new Uint8Array(
    chunks.reduce((total, chunk) => total + chunk.byteLength, 0)
  );
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result.buffer;
}

/**
 * Appends given count of NUL-bytes to the end of given ArrayBuffer and returns new ArrayBuffer.
 *
 * @param buffer
 * @param count
 */
export function appendNullBytes(
  buffer: ArrayBuffer,
  count: number
): ArrayBuffer {
  const nullBytes = new Uint8Array(count).fill(0x00);
  return concatArrayBuffers([buffer, nullBytes]);
}

/**
 * Converts value to integer in the same way as WebIDL does for `unsigned long long` arguments: fractional part is
 * dropped, not finite values become 0 and other values are wrapped modulo 2^64.
 * Throws TypeError if value is not convertible to number.
 *
 * @param value
 */
export function toUnsignedLongLong(value: unknown): number {
  const integer = Math.trunc(+(value as number));
  if (!Number.isFinite(integer)) {
    return 0;
  }
  const modulus = 2 ** 64;
  const remainder = integer % modulus;
  if (remainder < 0) {
    // The last modulo is for small negative values: 2^64 - 1 is not representable and is rounded to 2^64.
    return (remainder + modulus) % modulus;
  }
  // Addition turns -0 into 0.
  return remainder + 0;
}

/**
 * Converts value to integer in the same way as WebIDL does for `[EnforceRange] unsigned long long` arguments: fractional
 * part is dropped, and TypeError is thrown if value is not finite or is out of range from 0 to 2^53 - 1.
 *
 * @param value
 */
export function enforceUnsignedLongLong(value: unknown): number {
  const integer = Math.trunc(+(value as number));
  if (!(integer >= 0 && integer <= Number.MAX_SAFE_INTEGER)) {
    throw new TypeError("Value is outside the 'unsigned long long' range.");
  }
  // Addition turns -0 into 0.
  return integer + 0;
}
