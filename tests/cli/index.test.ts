import { describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/index.js";

describe("runCli (scaffold)", () => {
  it("exits 0", () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    expect(runCli([])).toBe(0);
    write.mockRestore();
  });
});
