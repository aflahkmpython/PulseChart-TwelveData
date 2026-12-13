import { describe, expect, it } from "vitest";
import { packageName } from "../src/index";

describe("scaffold", () => {
  it("exposes the library entry", () => expect(packageName).toBe("pulsechart"));
});
