import { throwQuotaExceededError } from "../errorHelpers";
import { toUint8Array } from "../utils";

/**
 * Returns copy of file contents, resized to given size. Added bytes are filled with NUL-bytes.
 * Throws 'QuotaExceededError' DOMException if contents grow over available space or can't be allocated. Given
 * contents are never modified.
 *
 * @param contents
 * @param size
 * @param availableSpace
 */
export function resizeContents(
  contents: ArrayBuffer,
  size: number,
  availableSpace: number
): ArrayBuffer {
  if (size > contents.byteLength && size > availableSpace) {
    throwQuotaExceededError();
  }
  let resized: ArrayBuffer;
  try {
    resized = new ArrayBuffer(size);
  } catch {
    // The disk may be unlimited, but the memory is not.
    throwQuotaExceededError();
  }
  const keptBytes = Math.min(size, contents.byteLength);
  new Uint8Array(resized).set(new Uint8Array(contents, 0, keptBytes));
  return resized;
}

/**
 * Returns copy of file contents with given data written at given position. If position is larger than contents size, the
 * gap is filled with NUL-bytes.
 * Throws 'QuotaExceededError' DOMException if contents grow over available space or can't be allocated. Given
 * contents are never modified.
 *
 * @param contents
 * @param data
 * @param position
 * @param availableSpace
 */
export function writeToContents(
  contents: ArrayBuffer,
  data: AllowSharedBufferSource,
  position: number,
  availableSpace: number
): ArrayBuffer {
  const bytes = toUint8Array(data);
  const newSize = Math.max(contents.byteLength, position + bytes.byteLength);
  const newContents = resizeContents(contents, newSize, availableSpace);
  new Uint8Array(newContents).set(bytes, position);
  return newContents;
}
