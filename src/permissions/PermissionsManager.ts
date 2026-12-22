import { Permission } from "./Permission";
import type { FileSystem } from "../file-system";
import { FileSystemPermissionStatus } from "./FileSystemPermissionStatus";
import { dirname, isSubPath, normalizePath } from "../utils";
import type {
  PermissionsProvider,
  PromptPermissionProvider,
} from "./PermissionsProvider";

/**
 * Permissions manager class. Path, which has no state of its own, has the state of its nearest ancestor. The paths may not
 * exist in file system.
 */
export class PermissionsManager {
  /**
   * Permissions storage. Keys are normalized paths in file system and values are Permission objects.
   * @private
   */
  private permissions: Map<string, Permission>;

  /**
   * Permission prompts, which are not answered yet. Keys are normalized paths, values are promises, which never reject.
   * @private
   */
  private openPrompts: Map<string, Promise<void>>;

  /**
   * Prompt permission callback.
   * @private
   */
  private promptPermissionProvider: PromptPermissionProvider | undefined;

  /**
   * PermissionsManager constructor.
   *
   * @param fileSystem
   * @param permissionsProvider
   */
  constructor(
    private fileSystem: FileSystem,
    private permissionsProvider: PermissionsProvider
  ) {
    this.permissions = new Map();
    this.openPrompts = new Map();
  }

  /**
   * Returns FileSystemPermissionStatus object for given path and mode.
   *
   * @param path
   * @param mode
   */
  getStatus(
    path: string,
    mode: FileSystemPermissionMode
  ): FileSystemPermissionStatus {
    this.ensureIsValidMode(mode);
    const permission = this.getPermission(path);
    return new FileSystemPermissionStatus(permission, mode);
  }

  /**
   * Returns current permission state for given path and mode, creating new permission for given path if it doesn't exist.
   *
   * @param path
   * @param mode
   */
  getState(path: string, mode: FileSystemPermissionMode): PermissionState {
    this.ensureIsValidMode(mode);
    const permission = this.getPermission(path);
    return permission.get(mode);
  }

  /**
   * Sets permission state for given path and mode, creating new permission for given path if it doesn't exist. When the
   * state is changed, it is also set for all descendants of the path.
   *
   * @param path
   * @param mode
   * @param state
   */
  setState(
    path: string,
    mode: FileSystemPermissionMode,
    state: PermissionState
  ) {
    this.ensureIsValidMode(mode);
    this.changeState(normalizePath(path), mode, state, false);
  }

  /**
   * Grants permission for given path and mode without prompt, as a result of user's choice. "readwrite" mode includes
   * "read". Unlike setState(), doesn't change "denied" states of the path and of its descendants.
   *
   * @param path
   * @param mode
   */
  grant(path: string, mode: FileSystemPermissionMode) {
    this.ensureIsValidMode(mode);
    path = normalizePath(path);
    this.changeState(path, "read", "granted", true);
    if (mode === "readwrite") {
      this.changeState(path, "readwrite", "granted", true);
    }
  }

  /**
   * Requests permission for given mode and path if current permission state is "prompt". If there is unanswered prompt
   * for the same path, waits for it first, so the user is not asked twice. State, which was set while the prompt was
   * open, has priority over the answer.
   *
   * @param path
   * @param mode
   */
  async requestPermission(
    path: string,
    mode: FileSystemPermissionMode
  ): Promise<PermissionState> {
    this.ensureIsValidMode(mode);
    path = normalizePath(path);
    while (this.openPrompts.has(path)) {
      await this.openPrompts.get(path);
    }
    const permission = this.getPermission(path);
    if (permission.get(mode) === "prompt") {
      const prompt = this.promptPermission(path, mode);
      const ignoreResult = () => {};
      this.openPrompts.set(path, prompt.then(ignoreResult, ignoreResult));
      try {
        const state = await prompt;
        if (permission.get(mode) === "prompt") {
          if (state === "granted") {
            this.grant(path, mode);
          } else {
            this.setState(path, mode, state);
          }
        }
      } finally {
        this.openPrompts.delete(path);
      }
    }
    return permission.get(mode);
  }

  /**
   * Sets prompt permission callback.
   *
   * @param provider
   */
  setPromptPermissionProvider(provider?: PromptPermissionProvider) {
    this.promptPermissionProvider = provider;
  }

  /**
   * Returns Permission object for given path, creating it if it doesn't exist. New permission has states returned by
   * permissions provider, or states of the parent.
   *
   * @param path
   * @private
   */
  private getPermission(path: string): Permission {
    path = normalizePath(path);
    let permission = this.permissions.get(path);
    if (!permission) {
      let states = this.permissionsProvider.initial(this.fileSystem, path);
      const parentPath = dirname(path);
      if (!states && parentPath !== null) {
        const parent = this.getPermission(parentPath);
        states = { read: parent.getRead(), readwrite: parent.getReadwrite() };
      }
      permission = new Permission(states?.read, states?.readwrite);
      this.permissions.set(path, permission);
    }
    return permission;
  }

  /**
   * Sets permission state for given path. If it is changed, sets it for all descendants of the path too.
   *
   * @param path Normalized path.
   * @param mode
   * @param state
   * @param keepDenied Don't change "denied" states.
   * @private
   */
  private changeState(
    path: string,
    mode: FileSystemPermissionMode,
    state: PermissionState,
    keepDenied: boolean
  ) {
    const permission = this.getPermission(path);
    if (keepDenied && permission.get(mode) === "denied") {
      return;
    }
    const read = permission.getRead();
    const readwrite = permission.getReadwrite();
    permission.set(mode, state);

    // Change of one mode can change the other.
    const changedModes: FileSystemPermissionMode[] = [];
    if (permission.getRead() !== read) {
      changedModes.push("read");
    }
    if (permission.getReadwrite() !== readwrite) {
      changedModes.push("readwrite");
    }
    for (const changedMode of changedModes) {
      const newState = permission.get(changedMode);
      for (const [otherPath, descendant] of this.permissions) {
        if (
          otherPath !== path &&
          isSubPath(otherPath, path) &&
          !(keepDenied && descendant.get(changedMode) === "denied")
        ) {
          descendant.set(changedMode, newState);
        }
      }
    }
  }

  /**
   * Performs permission prompt, using either PermissionsProvider, of PromptPermissionProvider callback if it was set.
   *
   * @param path
   * @param mode
   * @private
   */
  private async promptPermission(
    path: string,
    mode: FileSystemPermissionMode
  ): Promise<PermissionState> {
    if (this.promptPermissionProvider) {
      const provider = this.promptPermissionProvider;
      return provider(mode, this.fileSystem, path);
    }
    return this.permissionsProvider.prompt(mode, this.fileSystem, path);
  }

  /**
   * Throws TypeError if given string is not one of allowed permission modes.
   *
   * @param mode
   * @private
   */
  private ensureIsValidMode(mode: string) {
    if (mode !== "read" && mode !== "readwrite") {
      throw new TypeError("Invalid mode.");
    }
  }
}
