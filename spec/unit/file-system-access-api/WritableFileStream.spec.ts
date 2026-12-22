import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  WritableFileStream,
  WritableFileStreamSink,
  FileDescriptor,
  FileSystem,
  TemporaryFile,
  PermissionsManager,
  DefaultPermissionsProvider,
  Permission,
  SyncAccessHandleFactory,
  WritableFileStreamFactory,
  WritableFileStreamSinkFactory,
} from "../../../src";

describe("WritableFileStream class", () => {
  let stream: WritableFileStream;
  let sink: WritableFileStreamSink;
  let temporaryFile: TemporaryFile;
  let fs: FileSystem;
  let permissionsManager: PermissionsManager;
  let descriptor: FileDescriptor;
  let permissionsProvider: DefaultPermissionsProvider;
  const DISK_SIZE = 1024;
  const filePath = "path/to/file.txt";

  const getTextContents = () =>
    new TextDecoder().decode(fs.readFile(descriptor));

  beforeEach(() => {
    fs = new FileSystem(DISK_SIZE);
    permissionsProvider = new DefaultPermissionsProvider(
      "granted",
      "granted",
      "granted"
    );
    permissionsManager = new PermissionsManager(fs, permissionsProvider);
    descriptor = fs.createFile(filePath);
    temporaryFile = new TemporaryFile(descriptor, fs, true);
    sink = new WritableFileStreamSink(
      temporaryFile,
      descriptor,
      permissionsManager
    );
    stream = new WritableFileStream(sink);
  });

  describe("write() method", () => {
    it("should write contents to file sequentially", async () => {
      await stream.write("Test text data");
      await stream.write({ type: "write", data: " string" });
      await stream.close();
      expect(getTextContents()).toBe("Test text data string");
    });
  });

  describe("seek() method", () => {
    it("should change internal file cursor position", async () => {
      await stream.write("Replace this content");
      await stream.seek(7);
      await stream.write("d with new content");
      await stream.close();
      expect(getTextContents()).toBe("Replaced with new content");
    });
  });

  describe("truncate() method", () => {
    it("should truncate file content to given length", async () => {
      await stream.write("Trimmed string content");
      await stream.truncate(7);
      await stream.close();
      expect(getTextContents()).toBe("Trimmed");
    });
  });

  describe("stream created by factory", () => {
    const encoder = new TextEncoder();
    let factory: WritableFileStreamFactory;

    const setContents = (text: string) =>
      fs.writeFile(descriptor, encoder.encode(text));

    beforeEach(() => {
      factory = new WritableFileStreamFactory(
        new WritableFileStreamSinkFactory(
          new SyncAccessHandleFactory(fs),
          permissionsManager
        )
      );
      setContents("original");
      stream = factory.create(descriptor, true);
    });

    describe("atomicity", () => {
      it("should not change file until close()", async () => {
        await stream.write("new");
        await stream.truncate(3);
        expect(getTextContents()).toBe("original");
        expect(descriptor.size).toBe(8);
        await stream.close();
        expect(getTextContents()).toBe("new");
        expect(descriptor.size).toBe(3);
      });

      it("should not change file when existing content is not kept", async () => {
        stream = factory.create(descriptor);
        expect(getTextContents()).toBe("original");
        await stream.write("new");
        expect(getTextContents()).toBe("original");
        await stream.close();
        expect(getTextContents()).toBe("new");
      });

      it("should not change file after abort()", async () => {
        await stream.write("new");
        await stream.abort();
        expect(getTextContents()).toBe("original");
        await expect(stream.write("x")).rejects.toBeUndefined();
        await expect(stream.close()).rejects.toThrow(TypeError);
        expect(getTextContents()).toBe("original");
      });

      it("should not see changes made to the file after stream was created", async () => {
        setContents("changed outside");
        await stream.write("O");
        await stream.close();
        expect(getTextContents()).toBe("Original");
      });
    });

    describe("written data", () => {
      it("should write only bytes covered by views", async () => {
        const bytes = encoder.encode("hello world");
        await stream.truncate(0);
        await stream.write(bytes.subarray(0, 5));
        await stream.write(new DataView(bytes.buffer, 5, 2));
        await stream.write({ type: "write", data: bytes.subarray(9) });
        await stream.close();
        expect(getTextContents()).toBe("hello wld");
      });

      it("should not depend on written buffer after write()", async () => {
        const bytes = encoder.encode("ORIG");
        await stream.write(bytes);
        bytes.fill(0);
        await stream.close();
        expect(getTextContents()).toBe("ORIGinal");
      });
    });

    describe("chunk conversion", () => {
      const createSharedView = () =>
        new Uint8Array(
          new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true })
            .buffer,
          0,
          3
        );

      it.each<[string, () => unknown]>([
        ["object without type", () => ({})],
        ["array", () => [1, 2]],
        ["null", () => null],
        ["undefined", () => undefined],
        ["function", () => () => {}],
        ["String object", () => new String("a")],
        ["symbol", () => Symbol()],
        ["command of unknown type", () => ({ type: "bogus" })],
        ["command with symbol", () => ({ type: "write", data: Symbol() })],
        ["command with BigInt", () => ({ type: "seek", position: BigInt(1) })],
        ["view of shared memory", createSharedView],
        [
          "command with view of shared memory",
          () => ({ type: "write", data: createSharedView() }),
        ],
      ])(
        "should reject with TypeError and stay usable when chunk is %s",
        async (_, createChunk) => {
          await stream.truncate(0);
          await expect(
            stream.write(createChunk() as FileSystemWriteChunkType)
          ).rejects.toThrow(TypeError);
          await stream.write("z");
          await stream.close();
          expect(getTextContents()).toBe("z");
        }
      );

      it("should write chunks convertible to string or to command", async () => {
        const chunks = [
          5,
          true,
          BigInt(7),
          { type: "write", data: {} },
          { type: "write", data: [1, 2] },
          Object.create({ type: "write", data: "p" }),
        ];
        await stream.truncate(0);
        for (const chunk of chunks) {
          await stream.write(chunk as FileSystemWriteChunkType);
        }
        await stream.close();
        expect(getTextContents()).toBe("5true7[object Object]1,2p");
      });

      it("should error the stream when required member of command is missing", async () => {
        await expect(stream.write({ type: "seek" })).rejects.toThrow(TypeError);
        await expect(stream.write("z")).rejects.toThrow(TypeError);
        await expect(stream.close()).rejects.toThrow(TypeError);
        expect(getTextContents()).toBe("original");
      });

      it("should reject invalid chunks written by writer and pipeTo()", async () => {
        const writer = stream.getWriter();
        writer.closed.catch(() => {});
        await expect(
          writer.write({} as FileSystemWriteChunkType)
        ).rejects.toThrow(TypeError);

        const source = new ReadableStream({
          start(controller) {
            controller.enqueue([1, 2]);
            controller.close();
          },
        });
        await expect(source.pipeTo(factory.create(descriptor))).rejects.toThrow(
          TypeError
        );
        expect(getTextContents()).toBe("original");
      });
    });

    describe("position", () => {
      it.each([undefined, null])(
        "should write at current cursor when 'position' is %s",
        async (position) => {
          await stream.write("OR");
          await stream.write({
            type: "write",
            data: "IG",
            position,
          } as WriteParams);
          await stream.close();
          expect(getTextContents()).toBe("ORIGinal");
        }
      );

      it("should truncate fractional values", async () => {
        await stream.write({ type: "write", data: "R", position: 1.9 });
        await stream.write("I");
        await stream.seek(3.5);
        await stream.write("G");
        await stream.truncate(6.7);
        await stream.close();
        expect(getTextContents()).toBe("oRIGin");
      });

      it("should not count fractional part of position in file size", async () => {
        await stream.seek(DISK_SIZE - 0.5);
        await stream.seek(DISK_SIZE - 1.5);
        await stream.write("ab");
        await stream.close();
        expect(descriptor.size).toBe(DISK_SIZE);
      });

      it("should convert not finite values to 0", async () => {
        await stream.write("OR");
        await stream.seek(NaN);
        await stream.write("a");
        await stream.write({ type: "write", data: "b", position: Infinity });
        await stream.close();
        expect(getTextContents()).toBe("bRiginal");
      });

      it("should reject without breaking the stream when argument is missing or not convertible", async () => {
        const seek = stream.seek.bind(stream) as (arg?: unknown) => unknown;
        const truncate = stream.truncate.bind(stream) as typeof seek;
        await expect(seek()).rejects.toThrow(TypeError);
        await expect(truncate()).rejects.toThrow(TypeError);
        await expect(seek(BigInt(1))).rejects.toThrow(TypeError);
        await stream.write("O");
        await stream.close();
        expect(getTextContents()).toBe("Original");
      });
    });

    describe("writer", () => {
      const onUnhandled = vi.fn((event: PromiseRejectionEvent) =>
        event.preventDefault()
      );

      beforeEach(() => {
        window.addEventListener("unhandledrejection", onUnhandled);
      });

      afterEach(() => {
        window.removeEventListener("unhandledrejection", onUnhandled);
      });

      it("should queue operations called without awaiting", async () => {
        const operations = [
          stream.write("a"),
          stream.write(new Blob(["b"])),
          stream.seek(1),
          stream.write("c"),
          stream.truncate(4),
        ];
        expect(stream.locked).toBe(false);
        await stream.close();
        await Promise.all(operations);
        expect(getTextContents()).toBe("acig");
      });

      it("should reject when stream is locked by another writer", async () => {
        const writer = stream.getWriter();
        await expect(stream.write("a")).rejects.toThrow(TypeError);
        await expect(stream.seek(1)).rejects.toThrow(TypeError);
        await expect(stream.truncate(1)).rejects.toThrow(TypeError);
        writer.releaseLock();
        await stream.write("O");
        await stream.close();
        expect(getTextContents()).toBe("Original");
      });

      it("should not stay locked after failed write", async () => {
        const quotaError = { name: "QuotaExceededError" };
        await expect(stream.truncate(DISK_SIZE + 1)).rejects.toMatchObject(
          quotaError
        );
        expect(stream.locked).toBe(false);
        await expect(stream.write("a")).rejects.toMatchObject(quotaError);
        expect(stream.locked).toBe(false);
        await expect(stream.close()).rejects.toThrow(TypeError);
        expect(getTextContents()).toBe("original");
      });

      it("should not produce unhandled rejections besides returned promises", async () => {
        await stream.truncate(DISK_SIZE + 1).catch(() => {});
        await stream.write("a").catch(() => {});
        await stream.seek(0).catch(() => {});
        // 'unhandledrejection' is dispatched in separate task.
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(onUnhandled).not.toHaveBeenCalled();
      });
    });

    describe("quota", () => {
      it("should reject with QuotaExceededError when disk has no room on close()", async () => {
        await stream.write(new Uint8Array(100));
        fs.createFile("other", { size: DISK_SIZE - 50 });
        const error = await stream.close().catch((e) => e);
        expect(error).toBeInstanceOf(DOMException);
        expect(error.name).toBe("QuotaExceededError");
        expect(getTextContents()).toBe("original");
        expect(descriptor.size).toBe(8);
      });

      it("should check disk space only when stream data grows", async () => {
        await stream.write(new Uint8Array(100));
        fs.createFile("other", { size: DISK_SIZE - 50 });
        await stream.write({ type: "write", data: "a", position: 0 });
        await stream.truncate(60);
        await stream.truncate(1);
        await stream.close();
        expect(getTextContents()).toBe("a");
      });

      it("should reject with QuotaExceededError when size can't be allocated on unlimited disk", async () => {
        fs.setTotalDiskSpace(Infinity);
        await stream.seek(2 ** 60);
        await expect(stream.write("a")).rejects.toMatchObject({
          name: "QuotaExceededError",
        });
      });
    });

    describe("removed file", () => {
      it.each(["write", "close"] as const)(
        "should check permission before existence on %s()",
        async (method) => {
          fs.remove(filePath);
          permissionsManager.setState(filePath, "readwrite", "denied");
          const operation =
            method === "write" ? stream.write("a") : stream.close();
          await expect(operation).rejects.toMatchObject({
            name: "NotAllowedError",
          });
        }
      );

      it("should reject with NotFoundError on write()", async () => {
        fs.remove(filePath);
        const error = await stream.write("a").catch((e) => e);
        expect(error).toBeInstanceOf(DOMException);
        expect(error.name).toBe("NotFoundError");
      });

      it("should reject with NotFoundError on close()", async () => {
        await stream.write("a");
        fs.remove(filePath);
        const error = await stream.close().catch((e) => e);
        expect(error).toBeInstanceOf(DOMException);
        expect(error.name).toBe("NotFoundError");
        expect(fs.exists(filePath)).toBe(false);
      });
    });

    it("should not add permission subscribers", async () => {
      await stream.write("a");
      const spy = vi.spyOn(Permission.prototype, "subscribe");
      await stream.write("b");
      await stream.close();
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });
});
