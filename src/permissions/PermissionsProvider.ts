import type { FileSystem } from "../file-system";

/**
 * Permissions object literal.
 */
export interface PermissionsLiteral {
  read: PermissionState;
  readwrite: PermissionState;
}

/**
 * Permission state except "prompt".
 */
export type PermissionResolvedState = "granted" | "denied";

/**
 * Prompt permission provider.
 */
export interface PromptPermissionProvider {
  /**
   * Callback function which will be called when permission is in "prompt" state, and request for that permission was
   * made.
   *
   * @param mode
   * @param fs
   * @param path
   */
  (
    mode: FileSystemPermissionMode,
    fs: FileSystem,
    path: string
  ): PermissionResolvedState | Promise<PermissionResolvedState>;
}

/**
 * Permissions provider.
 */
export interface PermissionsProvider {
  /**
   * Called when permission for given path is used first time. The path may not exist in file system. Returned states are
   * used for this path, and are inherited by its descendants. If nothing is returned, the path inherits states of its
   * parent, and the root gets "prompt" states. If "read" state is not "granted", "readwrite" can't be "granted" too.
   *
   * @param fs
   * @param path
   */
  initial(fs: FileSystem, path: string): PermissionsLiteral | undefined;

  /**
   * Called when permission is requested.
   */
  prompt: PromptPermissionProvider;
}
