import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { attachLinks, buildContexts, loadProject } from "../../src/context/index.js";
import { getChangedFiles } from "../../src/git/diff.js";
import type { FileContext } from "../../src/types.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

describe("attachLinks (temp repo)", () => {
  let repo: TempRepo;
  let contexts: FileContext[];
  const linksOf = (path: string) => contexts.find((c) => c.path === path)?.linkedFiles;

  beforeAll(async () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    repo = createTempRepo();
    repo.write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@/*": ["src/*"] } } }),
    );
    repo.write("src/api/client.ts", "export const get = () => 1;\n");
    repo.write("src/api/index.ts", 'export * from "./client";\n');
    repo.write("src/util.ts", "export const u = 1;\n");
    repo.write("src/screen.ts", "export const s = 0;\n");
    repo.write("src/other.ts", "export const o = 0;\n");
    repo.commit("base");
    repo.git("switch", "--quiet", "-c", "feature");
    repo.write("src/api/client.ts", "export const get = () => 2;\n");
    repo.write("src/api/index.ts", 'export * from "./client";\nexport const v = 2;\n');
    repo.write(
      "src/screen.ts",
      'import { get } from "@/api";\nimport { u } from "./util";\nexport const s = get() + u;\n',
    );
    repo.write("src/other.ts", "export const o = 1;\n");
    repo.commit("feature");

    const files = await getChangedFiles(repo.dir, "main", "feature");
    const reviewProject = loadProject(repo.dir);
    contexts = attachLinks(
      reviewProject,
      await buildContexts({ repoDir: repo.dir, headRef: "feature", files, reviewProject }),
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
    repo.cleanup();
  });

  it("lists changed files imported through a tsconfig alias and a barrel", () => {
    // ./util is imported but unchanged, so it is not a link.
    expect(linksOf("src/screen.ts")).toEqual(["src/api/index.ts"]);
    expect(linksOf("src/api/index.ts")).toEqual(["src/api/client.ts"]);
  });

  it("files with no changed imports have no links", () => {
    expect(linksOf("src/other.ts")).toEqual([]);
    expect(linksOf("src/api/client.ts")).toEqual([]);
  });
});
