import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  FileDescriptor,
  FileSystem,
  PermissionsManager,
  DefaultPermissionsProvider,
  FileSystemPermissionStatus,
  PermissionsLiteral,
  PromptPermissionProvider,
} from "../../../src";

describe("PermissionsManager class", () => {
  let fs: FileSystem;
  let permissionsProvider: DefaultPermissionsProvider;
  let manager: PermissionsManager;
  let descriptor: FileDescriptor;
  const path = "path/to/file.txt";

  beforeEach(() => {
    fs = new FileSystem();
    permissionsProvider = new DefaultPermissionsProvider();
    manager = new PermissionsManager(fs, permissionsProvider);
    descriptor = fs.createFile(path);
  });

  describe("getStatus() method", () => {
    it("should return FileSystemPermissionStatus instance", () => {
      const status = manager.getStatus(descriptor.fullPath, "readwrite");
      expect(status).toBeInstanceOf(FileSystemPermissionStatus);
    });

    it("should return status for path, which doesn't exist", () => {
      fs.remove(descriptor.fullPath);
      expect(manager.getStatus(descriptor.fullPath, "read").state).toBe(
        "prompt"
      );
    });

    it("should throw TypeError when mode is neither 'read' nor 'readwrite'", () => {
      expect(() =>
        manager.getStatus(
          descriptor.fullPath,
          "write" as FileSystemPermissionMode
        )
      ).toThrow(TypeError);
    });
  });

  describe("setState() method", () => {
    it("should set permission state for given path", () => {
      const read = manager.getStatus(descriptor.fullPath, "read");
      const readWrite = manager.getStatus(descriptor.fullPath, "readwrite");
      expect(read.state).toBe("prompt");
      expect(readWrite.state).toBe("prompt");

      manager.setState(descriptor.fullPath, "readwrite", "denied");
      expect(read.state).toBe("prompt");
      expect(readWrite.state).toBe("denied");

      manager.setState(descriptor.fullPath, "read", "granted");
      expect(read.state).toBe("granted");
    });

    it("should also update descendant permissions", () => {
      const ancestorDescriptor = fs.getDirectoryDescriptor("path")!;
      const parentDescriptor = fs.getDirectoryDescriptor("path/to")!;
      const status = manager.getStatus(descriptor.fullPath, "readwrite");
      const parentStatus = manager.getStatus(
        parentDescriptor.fullPath,
        "readwrite"
      );
      const ancestorStatus = manager.getStatus(
        ancestorDescriptor.fullPath,
        "readwrite"
      );

      expect(status.state).toBe("prompt");
      expect(parentStatus.state).toBe("prompt");
      expect(ancestorStatus.state).toBe("prompt");

      manager.setState(ancestorDescriptor.fullPath, "readwrite", "granted");

      expect(status.state).toBe("granted");
      expect(parentStatus.state).toBe("granted");
      expect(ancestorStatus.state).toBe("granted");
    });

    it("should set state for path, which doesn't exist", () => {
      fs.remove(descriptor.fullPath);
      manager.setState(descriptor.fullPath, "read", "denied");
      expect(manager.getState(descriptor.fullPath, "read")).toBe("denied");
    });

    it("should throw TypeError when mode is neither 'read' nor 'readwrite'", () => {
      expect(() =>
        manager.setState(
          descriptor.fullPath,
          "write" as FileSystemPermissionMode,
          "prompt"
        )
      ).toThrow(TypeError);
    });
  });

  describe("requestPermission() method", () => {
    it("should return promise of PermissionState", async () => {
      const state = await manager.requestPermission(
        descriptor.fullPath,
        "readwrite"
      );
      expect(["denied", "granted", "prompt"].includes(state)).toBe(true);
    });

    it("should call permissionProvider's prompt method", async () => {
      const spy = vi.spyOn(permissionsProvider, "prompt");
      await manager.requestPermission(descriptor.fullPath, "readwrite");
      expect(spy).toHaveBeenCalledWith("readwrite", fs, descriptor.fullPath);
    });

    it("should call onPrompt callback instead permissionsProvider.prompt() when callback was set", async () => {
      const callback = vi.fn();
      const promptSpy = vi.spyOn(permissionsProvider, "prompt");
      manager.setPromptPermissionProvider(callback);
      await manager.requestPermission(descriptor.fullPath, "readwrite");
      expect(callback).toHaveBeenCalledWith(
        "readwrite",
        fs,
        descriptor.fullPath
      );
      expect(promptSpy).not.toHaveBeenCalled();
    });

    it("should not call prompt provider at all if current permission is not 'prompt'", async () => {
      manager.setState(descriptor.fullPath, "read", "granted");
      const spy = vi.spyOn(permissionsProvider, "prompt");
      await manager.requestPermission(descriptor.fullPath, "read");
      expect(spy).not.toHaveBeenCalled();
    });

    it("should also update permissions in descendant paths", async () => {
      const ancestorDescriptor = fs.getDirectoryDescriptor("path")!;
      const parentDescriptor = fs.getDirectoryDescriptor("path/to")!;
      const status = manager.getStatus(descriptor.fullPath, "readwrite");
      const parentStatus = manager.getStatus(
        parentDescriptor.fullPath,
        "readwrite"
      );
      const ancestorStatus = manager.getStatus(
        ancestorDescriptor.fullPath,
        "readwrite"
      );

      expect(status.state).toBe("prompt");
      expect(parentStatus.state).toBe("prompt");
      expect(ancestorStatus.state).toBe("prompt");

      manager.setPromptPermissionProvider(() => "denied");

      await manager.requestPermission(ancestorDescriptor.fullPath, "readwrite");

      expect(status.state).toBe("denied");
      expect(parentStatus.state).toBe("denied");
      expect(ancestorStatus.state).toBe("denied");
    });

    it("should request permission for path, which doesn't exist", async () => {
      fs.remove(descriptor.fullPath);
      expect(await manager.requestPermission(descriptor.fullPath, "read")).toBe(
        "granted"
      );
    });

    it("should reject with TypeError when mode is neither 'read' nor 'readwrite'", async () => {
      await expect(() =>
        manager.requestPermission(
          descriptor.fullPath,
          "write" as FileSystemPermissionMode
        )
      ).rejects.toThrow(TypeError);
    });
  });

  describe("setPromptPermissionProvider() method", () => {
    it("should set callback which will be called when permission is prompted", async () => {
      manager.setState(descriptor.fullPath, "read", "prompt");
      expect(manager.getStatus(descriptor.fullPath, "read").state).toBe(
        "prompt"
      );
      expect(manager.getStatus(descriptor.fullPath, "readwrite").state).toBe(
        "prompt"
      );

      manager.setPromptPermissionProvider((mode) =>
        mode === "read" ? "granted" : "denied"
      );
      expect(await manager.requestPermission(descriptor.fullPath, "read")).toBe(
        "granted"
      );
      expect(
        await manager.requestPermission(descriptor.fullPath, "readwrite")
      ).toBe("denied");
    });

    it("should accept callback that returns Promise", async () => {
      manager.setState(descriptor.fullPath, "readwrite", "prompt");
      const onPrompt = vi.fn(
        () =>
          new Promise<"denied">((resolve) =>
            setTimeout(() => resolve("denied"), 0)
          )
      );
      manager.setPromptPermissionProvider(onPrompt);
      expect(
        await manager.requestPermission(descriptor.fullPath, "readwrite")
      ).toBe("denied");
      expect(onPrompt).toHaveBeenCalled();
    });
  });

  describe("paths normalization", () => {
    it("should use the same permission for all forms of path", async () => {
      manager.setState("/path//to\\file.txt/", "read", "granted");
      expect(manager.getState(path, "read")).toBe("granted");
      expect(manager.getStatus("\\path/to/file.txt", "read").state).toBe(
        "granted"
      );
    });

    it("should pass normalized path to providers", async () => {
      const initial = vi.spyOn(permissionsProvider, "initial");
      const prompt = vi.fn(() => "granted" as const);
      manager.setPromptPermissionProvider(prompt);
      await manager.requestPermission("/path/to/file.txt", "read");
      expect(initial).toHaveBeenCalledWith(fs, path);
      expect(prompt).toHaveBeenCalledWith("read", fs, path);
      expect(manager.getState(path, "read")).toBe("granted");
    });
  });

  describe("paths without entries", () => {
    it("should prepare state of entry, which doesn't exist yet", () => {
      manager.setState("path/to/new/file", "readwrite", "denied");
      expect(fs.exists("path/to/new")).toBe(false);
      fs.createFile("path/to/new/file");
      expect(manager.getState("path/to/new/file", "readwrite")).toBe("denied");
      expect(manager.getState("path/to/new", "readwrite")).toBe("prompt");
    });

    it("should inherit state of the nearest ancestor", () => {
      manager.setState("path", "read", "granted");
      expect(manager.getState("path/no/such/entry", "read")).toBe("granted");
    });

    it("should keep state of removed entry", () => {
      manager.setState(path, "read", "granted");
      fs.remove(path);
      expect(manager.getState(path, "read")).toBe("granted");
    });
  });

  describe("initial states", () => {
    const createManager = (
      states: Record<string, PermissionsLiteral | undefined>
    ) =>
      new PermissionsManager(fs, {
        initial: (_, path) => states[path],
        prompt: () => "granted",
      });
    const getStates = (manager: PermissionsManager, path: string) => [
      manager.getState(path, "read"),
      manager.getState(path, "readwrite"),
    ];

    it("should be used for any path the provider returns them for, and be inherited by the rest", () => {
      const manager = createManager({
        "": { read: "granted", readwrite: "prompt" },
        "path/to": { read: "denied", readwrite: "denied" },
        [path]: { read: "granted", readwrite: "granted" },
      });
      expect(getStates(manager, path)).toEqual(["granted", "granted"]);
      expect(getStates(manager, "path/to/other")).toEqual(["denied", "denied"]);
      expect(getStates(manager, "path/to")).toEqual(["denied", "denied"]);
      expect(getStates(manager, "path")).toEqual(["granted", "prompt"]);
    });

    it("should be 'prompt' when the provider returns nothing for the root", () => {
      expect(getStates(createManager({}), path)).toEqual(["prompt", "prompt"]);
    });

    it("should be changed together with state of the parent", () => {
      const manager = createManager({
        [path]: { read: "granted", readwrite: "granted" },
      });
      expect(getStates(manager, path)).toEqual(["granted", "granted"]);
      manager.setState("path", "read", "denied");
      expect(getStates(manager, path)).toEqual(["denied", "denied"]);
    });

    it("should not have granted 'readwrite' without granted 'read'", () => {
      const manager = createManager({
        "": { read: "prompt", readwrite: "granted" },
        path: { read: "denied", readwrite: "granted" },
      });
      expect(getStates(manager, "")).toEqual(["prompt", "prompt"]);
      expect(getStates(manager, "path")).toEqual(["denied", "denied"]);
    });
  });

  describe("own states of descendants", () => {
    it("should be overwritten when state of ancestor is set", () => {
      manager.setState(path, "read", "denied");
      manager.setState("path", "read", "granted");
      expect(manager.getState(path, "read")).toBe("granted");
      manager.setState(path, "readwrite", "granted");
      manager.setState("path", "read", "prompt");
      expect(manager.getState(path, "readwrite")).toBe("prompt");
    });

    it("should not affect ancestors and siblings", () => {
      fs.createFile("path/to/file.txt2");
      manager.setState(path, "readwrite", "granted");
      expect(manager.getState("path/to", "read")).toBe("prompt");
      expect(manager.getState("path/to/file.txt2", "read")).toBe("prompt");
    });

    it("should stay 'denied' when request for ancestor is granted", async () => {
      manager.setState(path, "readwrite", "denied");
      manager.setState("path/secret", "read", "denied");
      expect(await manager.requestPermission("path", "readwrite")).toBe(
        "granted"
      );
      expect(manager.getState(path, "read")).toBe("granted");
      expect(manager.getState(path, "readwrite")).toBe("denied");
      expect(manager.getState("path/secret", "read")).toBe("denied");
      expect(manager.getState("path/secret", "readwrite")).toBe("denied");
      expect(manager.getState("path/to", "readwrite")).toBe("granted");
    });
  });

  describe("grant() method", () => {
    it("should grant permission without prompt", () => {
      const prompt = vi.fn(() => "denied" as const);
      manager.setPromptPermissionProvider(prompt);
      manager.grant(path, "read");
      expect(manager.getState(path, "read")).toBe("granted");
      expect(manager.getState(path, "readwrite")).toBe("prompt");
      manager.grant(path, "readwrite");
      expect(manager.getState(path, "readwrite")).toBe("granted");
      expect(prompt).not.toHaveBeenCalled();
    });

    it("should keep 'denied' state", () => {
      manager.setState(path, "readwrite", "denied");
      manager.grant(path, "readwrite");
      expect(manager.getState(path, "read")).toBe("granted");
      expect(manager.getState(path, "readwrite")).toBe("denied");
      manager.setState(path, "read", "denied");
      manager.grant(path, "readwrite");
      expect(manager.getState(path, "read")).toBe("denied");
      expect(manager.getState(path, "readwrite")).toBe("denied");
    });
  });

  describe("requests", () => {
    it("should grant 'read' together with 'readwrite'", async () => {
      expect(await manager.requestPermission(path, "readwrite")).toBe(
        "granted"
      );
      expect(manager.getState(path, "read")).toBe("granted");
    });

    it("should not prompt for 'readwrite' when 'read' is denied", async () => {
      const prompt = vi.fn(() => "granted" as const);
      manager.setPromptPermissionProvider(prompt);
      manager.setState(path, "read", "denied");
      manager.setState(path, "readwrite", "prompt");
      expect(await manager.requestPermission(path, "readwrite")).toBe("denied");
      expect(prompt).not.toHaveBeenCalled();
      expect(manager.getState(path, "read")).toBe("denied");
    });

    it.each(["granted", "denied"] as const)(
      "should prompt once for simultaneous requests, when the answer is '%s'",
      async (answer) => {
        const prompt = vi
          .fn<PromptPermissionProvider>()
          .mockResolvedValueOnce(answer)
          .mockResolvedValue(answer === "granted" ? "denied" : "granted");
        manager.setPromptPermissionProvider(prompt);
        expect(
          await Promise.all([
            manager.requestPermission(path, "readwrite"),
            manager.requestPermission(`/${path}`, "readwrite"),
            manager.requestPermission(path, "readwrite"),
          ])
        ).toEqual([answer, answer, answer]);
        expect(prompt).toHaveBeenCalledOnce();
      }
    );

    it("should use answer for 'readwrite' in simultaneous request for 'read'", async () => {
      const prompt = vi.fn(async () => "granted" as const);
      manager.setPromptPermissionProvider(prompt);
      expect(
        await Promise.all([
          manager.requestPermission(path, "readwrite"),
          manager.requestPermission(path, "read"),
        ])
      ).toEqual(["granted", "granted"]);
      expect(prompt).toHaveBeenCalledOnce();
    });

    it("should prompt separately for different paths at the same time", async () => {
      const paths: string[] = [];
      let answer = (_: "granted") => {};
      const answered = new Promise<"granted">((resolve) => (answer = resolve));
      manager.setPromptPermissionProvider((_mode, _fs, path) => {
        paths.push(path);
        return answered;
      });
      const requests = ["a", "b"].map((p) =>
        manager.requestPermission(p, "read")
      );
      await Promise.resolve();
      expect(paths).toEqual(["a", "b"]);
      answer("granted");
      expect(await Promise.all(requests)).toEqual(["granted", "granted"]);
    });

    it("should keep state, which is set while the prompt is open", async () => {
      manager.setPromptPermissionProvider(async () => {
        manager.setState(path, "readwrite", "denied");
        return "granted" as const;
      });
      expect(await manager.requestPermission(path, "readwrite")).toBe("denied");
      expect(manager.getState(path, "readwrite")).toBe("denied");
    });

    it("should prompt again after rejected prompt", async () => {
      manager.setPromptPermissionProvider(async () => {
        throw new Error("prompt error");
      });
      const failed = manager.requestPermission(path, "read");
      const waiting = manager.requestPermission(path, "read");
      await expect(failed).rejects.toThrow("prompt error");
      await expect(waiting).rejects.toThrow("prompt error");
      manager.setPromptPermissionProvider();
      expect(await manager.requestPermission(path, "read")).toBe("granted");
    });
  });
});
