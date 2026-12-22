import { Handle } from "./Handle";

/**
 * Values of WellKnownDirectory enum.
 */
const wellKnownDirectories = [
  "desktop",
  "documents",
  "downloads",
  "music",
  "pictures",
  "videos",
];

/**
 * Matches valid MIME type. The first group is the part with parameters.
 */
const mimeTypeRegex =
  /^[\t\n\r ]*[\w!#$%&'*+.^`|~-]+\/[\w!#$%&'*+.^`|~-]+[\t\n\r ]*(;.*)?$/s;

/**
 * Matches the part of MIME type with at least one valid parameter. As the MIME Sniffing standard requires, parameters
 * without value are ignored.
 */
const mimeTypeParameterRegex =
  /;[\t\n\r ]*[\w!#$%&'*+.^`|~-]+=("|[\t\n\r ]*[^\t\n\r ;])/;

/**
 * Throws TypeError if options of showOpenFilePicker() or showSaveFilePicker() are invalid.
 *
 * @param options
 */
export function validateFilePickerOptions(options: unknown): void {
  const dictionary = toDictionary(options);
  const { types, excludeAcceptAllOption } = dictionary;
  const acceptTypes = types === undefined ? [] : toArray(types, "types");
  acceptTypes.forEach(validateAcceptType);
  if (excludeAcceptAllOption && !acceptTypes.length) {
    throw new TypeError("Need at least one accepted type.");
  }
  validateStartingDirectory(dictionary);
}

/**
 * Throws TypeError if options of showDirectoryPicker() are invalid.
 *
 * @param options
 */
export function validateDirectoryPickerOptions(options: unknown): void {
  const dictionary = toDictionary(options);
  const { mode } = dictionary;
  if (mode !== undefined && mode !== "read" && mode !== "readwrite") {
    throw new TypeError(
      `The provided value '${mode}' is not a valid enum value of type FileSystemPermissionMode.`
    );
  }
  validateStartingDirectory(dictionary);
}

/**
 * Validates 'id' and 'startIn' options.
 *
 * @param options
 */
function validateStartingDirectory({
  id,
  startIn,
}: Record<string, unknown>): void {
  if (id !== undefined) {
    const idString = `${id}`;
    if (!/^[\w-]*$/.test(idString)) {
      throw new TypeError(`ID '${idString}' contains invalid characters.`);
    }
    if (idString.length > 32) {
      throw new TypeError(
        `ID '${idString}' cannot be longer than 32 characters.`
      );
    }
  }
  if (
    startIn !== undefined &&
    !(startIn instanceof Handle) &&
    !wellKnownDirectories.includes(`${startIn}`)
  ) {
    throw new TypeError(
      `The provided value '${startIn}' is not a valid enum value of type WellKnownDirectory.`
    );
  }
}

/**
 * Validates item of 'types' option.
 *
 * @param type
 */
function validateAcceptType(type: unknown): void {
  const { accept = {} } = toDictionary(type);
  if (!isObject(accept)) {
    throw new TypeError("Only objects can be converted to record<K,V> types.");
  }
  for (const [mimeType, suffixes] of Object.entries(accept)) {
    validateMimeType(mimeType);
    const suffixList =
      isObject(suffixes) && Symbol.iterator in suffixes
        ? toArray(suffixes, "accept")
        : [suffixes];
    suffixList.forEach((suffix) => validateSuffix(`${suffix}`));
  }
}

/**
 * Throws TypeError if given string is not a valid MIME type or if it has parameters.
 *
 * @param mimeType
 */
function validateMimeType(mimeType: string): void {
  const match = mimeTypeRegex.exec(mimeType);
  if (!match || mimeTypeParameterRegex.test(match[1] ?? "")) {
    throw new TypeError(`Invalid type: ${mimeType}`);
  }
}

/**
 * Throws TypeError if given file name suffix is invalid.
 *
 * @param suffix
 */
function validateSuffix(suffix: string): void {
  if (!suffix.startsWith(".")) {
    throw new TypeError(`Extension '${suffix}' must start with '.'.`);
  }
  if (!/^[a-z\d+.]*$/i.test(suffix)) {
    throw new TypeError(`Extension '${suffix}' contains invalid characters.`);
  }
  if (suffix.endsWith(".")) {
    throw new TypeError(`Extension '${suffix}' must not end with '.'.`);
  }
  if (suffix.length > 16) {
    throw new TypeError(
      `Extension '${suffix}' cannot be longer than 16 characters.`
    );
  }
}

/**
 * Converts value to dictionary in the same way as WebIDL does: undefined and null become empty dictionary, and TypeError
 * is thrown for other primitives.
 *
 * @param value
 */
function toDictionary(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) {
    return {};
  }
  if (!isObject(value)) {
    throw new TypeError("The provided value is not an object.");
  }
  return value;
}

/**
 * Converts iterable object to array. Throws TypeError for other values.
 *
 * @param value
 * @param name Name of option for error message.
 */
function toArray(value: unknown, name: string): unknown[] {
  if (!isObject(value) || !(Symbol.iterator in value)) {
    throw new TypeError(
      `Failed to read the '${name}' property: The provided value cannot be converted to a sequence.`
    );
  }
  return [...(value as unknown as Iterable<unknown>)];
}

/**
 * Checks if value is object or function.
 *
 * @param value
 */
function isObject(value: unknown): value is Record<string, unknown> {
  return (
    (typeof value === "object" && value !== null) || typeof value === "function"
  );
}
