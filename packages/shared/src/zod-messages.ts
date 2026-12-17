import { z } from "zod";

/**
 * Plain-language validation messages for every schema that doesn't give its own (live test 17 Dec:
 * "Too small: expected number to be >=1", "Invalid input: expected number, received NaN" reached users).
 * Imported first by the package index, so the API and the web app share it. A message written on a schema wins.
 */
z.config({
  customError: (iss) => {
    const n = (v: unknown) => (typeof v === "bigint" ? Number(v) : (v as number));
    switch (iss.code) {
      case "invalid_type":
        if (iss.input === undefined || iss.input === null || iss.input === "") return "This field is required";
        if (iss.expected === "number" || iss.expected === "int") return "Enter a number";
        if (iss.expected === "date") return "Enter a valid date";
        return "Check this value";
      case "too_small": {
        const min = n(iss.minimum);
        if (iss.origin === "number" || iss.origin === "int" || iss.origin === "bigint") {
          if (iss.inclusive === false) return min === 0 ? "Must be more than 0" : `Must be more than ${min}`;
          return min === 0 ? "Can't be negative" : `Must be at least ${min}`;
        }
        if (iss.origin === "string") return min <= 1 ? "This field is required" : `Use at least ${min} characters`;
        if (iss.origin === "array" || iss.origin === "set") return min <= 1 ? "Choose at least one" : `Choose at least ${min}`;
        if (iss.origin === "date") return "This date is too early";
        return undefined;
      }
      case "too_big": {
        const max = n(iss.maximum);
        if (iss.origin === "number" || iss.origin === "int" || iss.origin === "bigint") return `Must be ${max} or less`;
        if (iss.origin === "string") return `Use ${max} characters or fewer`;
        if (iss.origin === "array" || iss.origin === "set") return `Choose up to ${max}`;
        if (iss.origin === "date") return "This date is too late";
        return undefined;
      }
      case "invalid_format":
        if (iss.format === "email") return "Enter a valid email address";
        if (iss.format === "url") return "Enter a valid link";
        return "Check the format";
      case "not_multiple_of":
        return "Enter a whole number";
      case "invalid_value":
        return "Choose one of the options";
      default:
        return undefined;
    }
  },
});
