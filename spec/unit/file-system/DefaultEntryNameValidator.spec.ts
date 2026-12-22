import { beforeEach, describe, it, expect } from "vitest";
import { DefaultEntryNameValidator } from "../../../src";

describe("DefaultEntryNameValidator class", () => {
  let validator: DefaultEntryNameValidator;

  beforeEach(() => {
    validator = new DefaultEntryNameValidator();
  });

  describe("isValidEntryName() method", () => {
    it("should return false if file or directory name is invalid and true otherwise", () => {
      expect(validator.isValidName(".")).toBe(false);
      expect(validator.isValidName("..")).toBe(false);
      expect(validator.isValidName("nested/name")).toBe(false);
      expect(validator.isValidName("nested\\name")).toBe(false);
      expect(validator.isValidName("asterisk*name")).toBe(false);
      expect(validator.isValidName("name?")).toBe(false);
      expect(validator.isValidName('"name"')).toBe(false);
      expect(validator.isValidName("")).toBe(false);
      expect(validator.isValidName("file.txt")).toBe(true);
      expect(validator.isValidName("directory.with.dots")).toBe(true);
    });

    it.each(["g", "y", "gy", "gi"])(
      "should return stable result when regular expression has '%s' flags",
      (flags) => {
        const custom = new RegExp("[?x]", flags);
        custom.lastIndex = 1;
        validator = new DefaultEntryNameValidator(custom);
        for (let i = 0; i < 4; i++) {
          expect(validator.isValidName("?name")).toBe(false);
          expect(validator.isValidName("name?")).toBe(false);
          expect(validator.isValidName("name")).toBe(true);
          expect(validator.isValidName("X")).toBe(!flags.includes("i"));
        }
        expect(custom.lastIndex).toBe(1);
        expect(custom.flags).toBe(flags);
      }
    );
  });
});
