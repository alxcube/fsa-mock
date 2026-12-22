import {
  SyncAccessHandleFactory,
  WritableFileStreamSinkFactory,
  WritableFileStreamFactory,
  FileHandleFactory,
  DirectoryHandleFactory,
  PickersFactory,
  type DirectoryPickerProvider,
  type OpenFilePickerProvider,
  type SaveFilePickerProvider,
} from "./file-system-access-api";
import {
  type EntryNameValidator,
  DefaultEntryNameValidator,
  FileSystem,
} from "./file-system";
import {
  PermissionsManager,
  type PermissionResolvedState,
  type PermissionsProvider,
  type PromptPermissionProvider,
  DefaultPermissionsProvider,
} from "./permissions";

/**
 * Options of bootstrap() function.
 */
export interface BootstrapOptions {
  /**
   * Virtual disk space of local file system.
   * @default Infinity
   */
  diskSize?: number;

  /**
   * Permissions provider.
   * @default DefaultPermissionsProvider instance.
   */
  permissionsProvider?: PermissionsProvider;

  /**
   * Initial permission state for 'read' mode. Ignored if 'permissionProvider' option is set.
   * @default "granted" if 'readwritePermission' is "granted", otherwise "prompt"
   */
  readPermission?: PermissionState;

  /**
   * Initial permission state for 'readwrite' mode. Ignored if 'permissionProvider' option is set. "granted"
   * state grants 'read' too, unless 'readPermission' is set. If 'readPermission' is set to "prompt" or "denied", it is
   * used instead of "granted" for 'readwrite' mode too.
   * @default "prompt"
   */
  readwritePermission?: PermissionState;

  /**
   * Permission state to resolve to on permission request. Ignored if 'permissionProvider' option is set. This also
   * can be overriden by setting PromptPermissionProvider on PermissionsManager.
   * @default "granted"
   */
  resolveToPermission?: PermissionResolvedState;

  /**
   * Callback permission prompt.
   */
  promptPermissionProvider?: PromptPermissionProvider;

  /**
   * Object implementing EntryNameValidator interface, used to validate file and directory names.
   * @default: DefaultEntryNameValidator instance
   */
  entryNameValidator?: EntryNameValidator;

  /**
   * Regular expression for testing directory and file names for containing invalid characters. Will be ignored if
   * 'entryNameValidator' option is set.
   * @default /[\\/:*?"<>|]/
   */
  invalidCharsRegex?: RegExp;

  /**
   * Callback for directory picker.
   */
  directoryPickerProvider?: DirectoryPickerProvider;

  /**
   * Callback for open file picker.
   */
  openFilePickerProvider?: OpenFilePickerProvider;

  /**
   * Callback for close file picker.
   */
  saveFilePickerProvider?: SaveFilePickerProvider;
}

/**
 * File system and services, which work with it.
 */
export interface FileSystemContext {
  fileSystem: FileSystem;
  permissionsManager: PermissionsManager;
  permissionsProvider: PermissionsProvider;
  fileHandleFactory: FileHandleFactory;
  directoryHandleFactory: DirectoryHandleFactory;
  syncAccessHandleFactory: SyncAccessHandleFactory;
  writableFileStreamSinkFactory: WritableFileStreamSinkFactory;
  writableFileStreamFactory: WritableFileStreamFactory;
}

/**
 * Mock context of File System Access API. Own services work with local file system.
 */
export interface GlobalContext extends FileSystemContext {
  pickersFactory: PickersFactory;
  entryNameValidator: EntryNameValidator;

  /**
   * Origin private file system. Permissions for its entries are always granted.
   */
  opfs: FileSystemContext;
}

/**
 * Creates mock context.
 *
 * @param options
 */
export function bootstrap(options: BootstrapOptions = {}): GlobalContext {
  let permissionsProvider: PermissionsProvider;
  if (options.permissionsProvider) {
    permissionsProvider = options.permissionsProvider;
  } else {
    permissionsProvider = new DefaultPermissionsProvider(
      options.readPermission,
      options.readwritePermission,
      options.resolveToPermission
    );
  }

  const entryNameValidator = options.entryNameValidator
    ? options.entryNameValidator
    : new DefaultEntryNameValidator(options.invalidCharsRegex);

  const local = createFileSystemContext(
    new FileSystem(options.diskSize),
    permissionsProvider,
    entryNameValidator
  );
  local.permissionsManager.setPromptPermissionProvider(
    options.promptPermissionProvider
  );

  const opfs = createFileSystemContext(
    new FileSystem(Infinity, true),
    new DefaultPermissionsProvider("granted", "granted"),
    entryNameValidator
  );

  const pickersFactory = new PickersFactory(
    local.fileSystem,
    local.permissionsManager,
    local.directoryHandleFactory,
    local.fileHandleFactory
  );
  pickersFactory.setDirectoryPickerProvider(options.directoryPickerProvider);
  pickersFactory.setOpenFilePickerProvider(options.openFilePickerProvider);
  pickersFactory.setSaveFilePickerProvider(options.saveFilePickerProvider);

  return { ...local, pickersFactory, entryNameValidator, opfs };
}

/**
 * Creates services for given file system.
 *
 * @param fileSystem
 * @param permissionsProvider
 * @param entryNameValidator
 */
function createFileSystemContext(
  fileSystem: FileSystem,
  permissionsProvider: PermissionsProvider,
  entryNameValidator: EntryNameValidator
): FileSystemContext {
  const permissionsManager = new PermissionsManager(
    fileSystem,
    permissionsProvider
  );

  const syncAccessHandleFactory = new SyncAccessHandleFactory(fileSystem);

  const writableFileStreamSinkFactory = new WritableFileStreamSinkFactory(
    syncAccessHandleFactory,
    permissionsManager
  );

  const writableFileStreamFactory = new WritableFileStreamFactory(
    writableFileStreamSinkFactory
  );

  const fileHandleFactory = new FileHandleFactory(
    syncAccessHandleFactory,
    writableFileStreamFactory,
    fileSystem,
    permissionsManager
  );

  const directoryHandleFactory = new DirectoryHandleFactory(
    fileHandleFactory,
    entryNameValidator,
    fileSystem,
    permissionsManager
  );

  return {
    fileSystem,
    permissionsManager,
    permissionsProvider,
    syncAccessHandleFactory,
    writableFileStreamSinkFactory,
    writableFileStreamFactory,
    fileHandleFactory,
    directoryHandleFactory,
  };
}
