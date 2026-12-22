import type { FileSystem } from "../file-system";
import type {
  PermissionResolvedState,
  PermissionsLiteral,
  PermissionsProvider,
} from "./PermissionsProvider";

/**
 * Default permissions provider. Returns predefined states for permissions.
 */
export class DefaultPermissionsProvider implements PermissionsProvider {
  /**
   * Predefined 'read' permission state.
   * @private
   */
  private readonly read: PermissionState;

  /**
   * DefaultPermissionsProvider constructor.
   *
   * @param read Predefined 'read' permission state. By default, it is "granted" if 'readwrite' is "granted", otherwise
   * it is "prompt".
   * @param readwrite Predefined 'readwrite' permission state.
   * @param resolveTo Permission state to resolve to when requested.
   */
  constructor(
    read?: PermissionState,
    private readwrite: PermissionState = "prompt",
    private resolveTo: PermissionResolvedState = "granted"
  ) {
    this.read = read ?? (readwrite === "granted" ? "granted" : "prompt");
  }

  /**
   * {@inheritDoc}
   */
  prompt(): PermissionResolvedState {
    return this.resolveTo;
  }

  /**
   * Returns predefined states for the root, which are inherited by all other paths.
   *
   * @param _fs
   * @param path
   */
  initial(_fs?: FileSystem, path = ""): PermissionsLiteral | undefined {
    if (path === "") {
      return { read: this.read, readwrite: this.readwrite };
    }
  }
}
