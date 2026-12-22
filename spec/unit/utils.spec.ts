import { describe, it, expect, beforeEach } from "vitest";
import {
  appendNullBytes,
  basename,
  concatArrayBuffers,
  enforceUnsignedLongLong,
  toUint8Array,
  toUnsignedLongLong,
  copyArrayBuffer,
  dirname,
  isChildPath,
  isSubPath,
  normalizePath,
  pathSegments,
  relativePath,
} from "../../src";

describe("Utility functions", () => {
  describe("pathSegments() function", () => {
    it("should split path into segments by directory separator", () => {
      const path = "path/to/file.txt";
      const segments = pathSegments(path);
      expect(segments.length).toBe(3);
      expect(segments[0]).toBe("path");
      expect(segments[2]).toBe("file.txt");
    });

    it("should split path into segments by backslash", () => {
      const path = "path\\to\\file.txt";
      const segments = pathSegments(path);
      expect(segments.length).toBe(3);
      expect(segments[0]).toBe("path");
      expect(segments[2]).toBe("file.txt");
    });
  });

  describe("normalizePath() function", () => {
    it.each([
      ["", ""],
      ["/", ""],
      ["\\", ""],
      ["path/to/file", "path/to/file"],
      ["/path/to/file", "path/to/file"],
      ["path/to/dir//", "path/to/dir"],
      ["path//to///file", "path/to/file"],
      ["\\path\\to/file\\", "path/to/file"],
      ["./path/./to/file/.", "path/to/file"],
      ["path/from/../to/file", "path/to/file"],
      ["path/..", ""],
      ["../../path", "path"],
      ["path/.hidden/..dots/...", "path/.hidden/..dots/..."],
    ])("should normalize '%s' to '%s'", (path, expected) => {
      expect(normalizePath(path)).toBe(expected);
    });
  });

  describe("basename() function", () => {
    it("should return base name from path", () => {
      expect(basename("path/to/file.txt")).toBe("file.txt");
      expect(basename("path/to/directory")).toBe("directory");
      expect(basename("")).toBe("");
    });
  });

  describe("dirname() function", () => {
    it("should return dir name of path or null if path is empty string", () => {
      expect(dirname("some/long/path")).toBe("some/long");
      expect(dirname("some/long")).toBe("some");
      expect(dirname("some")).toBe("");
      expect(dirname("")).toBe(null);
    });
  });

  describe("isSubPath() function", () => {
    it("should return true if first argument is sub-path of second argument", () => {
      expect(isSubPath("some/long/path", "")).toBe(true);
      expect(isSubPath("some/long/path", "some")).toBe(true);
      expect(isSubPath("some/long/path", "some/long/")).toBe(true);
      expect(isSubPath("some/long/path", "some/long/path")).toBe(false);
      expect(isSubPath("some/long/path", "some/long/path/more")).toBe(false);
      expect(isSubPath("some/long/path", "some/lon")).toBe(false);
    });
  });

  describe("relativePath() function", () => {
    it("should return part of sub-path without parent path", () => {
      expect(relativePath("some/long/path", "some/long")).toBe("path");
      expect(relativePath("some/long/path", "some")).toBe("long/path");
      expect(relativePath("some/long/path", "")).toBe("some/long/path");
    });

    it("should throw error when first argument is not sub-path of second argument", () => {
      expect(() => relativePath("some/long/path", "some/l")).toThrow();
    });
  });

  describe("isChildPath() function", () => {
    it("should return true if path is child path of another path and false otherwise", () => {
      expect(isChildPath("nested/path/deeper", "nested/path")).toBe(true);
      expect(isChildPath("nested/path/deeper", "nested")).toBe(false);
      expect(isChildPath("nested/path/deeper", "")).toBe(false);
      expect(isChildPath("nested", "")).toBe(true);
    });
  });

  describe("copyArrayBuffer() function", () => {
    let target: ArrayBuffer;
    let targetView: DataView;
    beforeEach(() => {
      target = new ArrayBuffer(10);
      targetView = new DataView(target);
    });

    it("should copy data from source buffer to target buffer and return count of copied bytes", () => {
      const writtenBytes = copyArrayBuffer(
        new Uint8Array([1, 2, 3]).buffer,
        target
      );
      expect(writtenBytes).toBe(3);
      expect(targetView.getUint8(0)).toBe(1);
      expect(targetView.getUint8(1)).toBe(2);
      expect(targetView.getUint8(2)).toBe(3);
    });

    it("should copy data from source between given offset", () => {
      const writtenBytes = copyArrayBuffer(
        new Uint8Array([1, 2, 3, 4]).buffer,
        target,
        { sourceStartOffset: 1, sourceEndOffset: 3 }
      );
      expect(writtenBytes).toBe(2);
      expect(targetView.getUint8(0)).toBe(2);
      expect(targetView.getUint8(1)).toBe(3);
      expect(targetView.getUint8(2)).toBe(0);
    });

    it("should copy data to target buffer at specified offset", () => {
      copyArrayBuffer(new Uint8Array([1, 2]).buffer, target, {
        destinationOffset: 8,
      });
      expect(targetView.getUint8(8)).toBe(1);
      expect(targetView.getUint8(9)).toBe(2);
    });

    it("should throw RangeError when 'sourceStartOffset' option is less than 0 or greater than source's byte length", () => {
      expect(() =>
        copyArrayBuffer(new ArrayBuffer(1), target, { sourceStartOffset: -1 })
      ).toThrow(RangeError);
      expect(() =>
        copyArrayBuffer(new ArrayBuffer(1), target, { sourceStartOffset: 2 })
      ).toThrow(RangeError);
    });

    it("should throw RangeError when 'sourceEndOffset' option is less than 'sourceStartOffset' option", () => {
      expect(() =>
        copyArrayBuffer(new ArrayBuffer(10), target, {
          sourceStartOffset: 1,
          sourceEndOffset: 0,
        })
      ).toThrow(RangeError);
    });

    it("should throw RangeError when 'destinationOffsetOption is less than 0 of greater than destination buffer's byte length", () => {
      const source = new ArrayBuffer(1);
      expect(() =>
        copyArrayBuffer(source, target, { destinationOffset: -1 })
      ).toThrow(RangeError);
      expect(() =>
        copyArrayBuffer(source, target, {
          destinationOffset: target.byteLength + 1,
        })
      ).toThrow(RangeError);
    });
  });

  describe("concatArrayBuffers() function", () => {
    it("should concat BufferSource's into single ArrayBuffer", () => {
      const uint8 = new Uint8Array([1, 2, 3]);
      const int8 = new Int8Array([4, 5]);
      const result = concatArrayBuffers([uint8, int8, uint8.buffer]);
      expect(new Uint8Array(result)).toEqual(
        new Uint8Array([1, 2, 3, 4, 5, 1, 2, 3])
      );
    });

    it("should respect offset and length of views", () => {
      const bytes = new Uint8Array([1, 2, 3, 4, 5]);
      const result = concatArrayBuffers([
        bytes.subarray(1, 3),
        new DataView(bytes.buffer, 4, 1),
      ]);
      expect(new Uint8Array(result)).toEqual(new Uint8Array([2, 3, 5]));
    });

    describe("appendNullBytes() function", () => {
      it("should append Null bytes to given ArrayBuffer and return new ArrayBuffer", () => {
        const str = "Test";
        const encodedStr = new TextEncoder().encode(str);
        const appended = appendNullBytes(encodedStr.buffer, 3);
        const decodedStr = new TextDecoder().decode(appended);
        expect(decodedStr).toBe("Test\x00\x00\x00");
      });
    });
  });

  describe("toUint8Array() function", () => {
    it("should return view of exactly the bytes covered by given buffer source", () => {
      const { buffer } = new Uint8Array([1, 2, 3, 4, 5, 6]);
      expect(toUint8Array(buffer)).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6]));
      expect(toUint8Array(new Uint16Array(buffer, 2, 1))).toEqual(
        new Uint8Array([3, 4])
      );
      expect(toUint8Array(new DataView(buffer, 1, 3))).toEqual(
        new Uint8Array([2, 3, 4])
      );
    });
  });

  describe("toUnsignedLongLong() function", () => {
    it.each([
      [1.9, 1],
      [-0.5, 0],
      ["2", 2],
      [null, 0],
      [undefined, 0],
      [NaN, 0],
      [Infinity, 0],
      [-Infinity, 0],
      [-1, 0], // 2^64 - 1 is not representable, Chrome's native stream uses 0 too
      [-4096, 2 ** 64 - 4096],
      [2 ** 64 + 4096, 4096],
    ])("should convert %s to %s", (value, expected) => {
      expect(toUnsignedLongLong(value)).toBe(expected);
    });

    it("should throw TypeError when value is not convertible to number", () => {
      expect(() => toUnsignedLongLong(BigInt(1))).toThrow(TypeError);
      expect(() => toUnsignedLongLong(Symbol())).toThrow(TypeError);
    });
  });

  describe("enforceUnsignedLongLong() function", () => {
    it.each([
      [1.9, 1],
      [-0.5, 0],
      ["2", 2],
      [null, 0],
      [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    ])("should convert %s to %s", (value, expected) => {
      expect(enforceUnsignedLongLong(value)).toBe(expected);
    });

    it.each([-1, NaN, undefined, Infinity, -Infinity, 2 ** 53, BigInt(1)])(
      "should throw TypeError for %s",
      (value) => {
        expect(() => enforceUnsignedLongLong(value)).toThrow(TypeError);
      }
    );
  });
});
