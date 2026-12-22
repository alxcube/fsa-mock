import type { EntryNameValidator } from "./EntryNameValidator.ts";

/**
 * Default entry name validator. Forbids ".", ".." and empty string as file or directory names.
 * Uses Regular Expression to test for invalid chars.
 * Default RegExp forbids to use "\", "/", ":", "*", "?", "<", ">", "|" and '"' chars in entry names.
 */
export class DefaultEntryNameValidator implements EntryNameValidator {
  /**
   * Regular Expression for invalid characters check.
   * @private
   */
  private readonly invalidCharsRegex: RegExp;

  /**
   * DefaultEntryNameValidator constructor.
   *
   * @param invalidCharsRegex Regular Expression for invalid characters check
   */
  constructor(invalidCharsRegex = /[\\/:*?"<>|]/) {
    // With "g" and "y" flags result of test() depends on previous call, so the copy without them is used.
    this.invalidCharsRegex = new RegExp(
      invalidCharsRegex.source,
      invalidCharsRegex.flags.replace(/[gy]/g, "")
    );
  }

  /**
   * {@inheritDoc}
   */
  isValidName(name: string): boolean {
    if (name === "." || name === ".." || !name.length) {
      return false;
    }
    return !this.invalidCharsRegex.test(name);
  }
}
