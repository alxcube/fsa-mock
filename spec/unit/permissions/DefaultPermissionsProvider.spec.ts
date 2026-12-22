import { describe, it, expect } from "vitest";
import {
  DefaultPermissionsProvider,
  FileSystem,
  PermissionResolvedState,
} from "../../../src";

describe("DefaultPermissionsProvider class", () => {
  const createProvider = (
    read?: PermissionState,
    readwrite?: PermissionState,
    resolveTo?: PermissionResolvedState
  ) => new DefaultPermissionsProvider(read, readwrite, resolveTo);

  describe("initial() method", () => {
    it("should return 'prompt' for 'read' mode and 'prompt' for 'readwrite' mode when constructor args wasn't passed", () => {
      const provider = createProvider();
      expect(provider.initial()).toEqual({
        read: "prompt",
        readwrite: "prompt",
      });
    });

    it("should return permissions passed to constructor", () => {
      const denyAll = createProvider("denied", "denied");
      const promptAll = createProvider("prompt", "prompt");
      const grantAll = createProvider("granted", "granted");

      expect(denyAll.initial()).toEqual({
        read: "denied",
        readwrite: "denied",
      });
      expect(promptAll.initial()).toEqual({
        read: "prompt",
        readwrite: "prompt",
      });
      expect(grantAll.initial()).toEqual({
        read: "granted",
        readwrite: "granted",
      });
    });
  });

  describe("initial() method without 'read' state", () => {
    it.each([
      ["granted", "granted"],
      ["prompt", "prompt"],
      ["denied", "prompt"],
    ] as const)(
      "should return for 'readwrite' %s 'read' %s",
      (readwrite, read) => {
        expect(createProvider(undefined, readwrite).initial()).toEqual({
          read,
          readwrite,
        });
      }
    );
  });

  describe("initial() method with path", () => {
    it("should return states only for the root", () => {
      const provider = createProvider("granted", "denied");
      const fs = new FileSystem();
      expect(provider.initial(fs, "")).toEqual({
        read: "granted",
        readwrite: "denied",
      });
      expect(provider.initial(fs, "path")).toBeUndefined();
    });
  });

  describe("prompt() method", () => {
    it("should return 'granted' when constructor args wasn't passed", () => {
      const provider = createProvider();
      expect(provider.prompt()).toBe("granted");
    });

    it("should return same value as was passed to constructor's 'resolveTo' argument", () => {
      const denyAll = createProvider("prompt", "prompt", "denied");
      const grantAll = createProvider("prompt", "prompt", "granted");

      expect(denyAll.prompt()).toBe("denied");
      expect(grantAll.prompt()).toBe("granted");
    });
  });
});
