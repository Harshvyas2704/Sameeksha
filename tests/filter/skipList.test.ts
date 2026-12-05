import { describe, expect, it } from "vitest";
import { applySkipList, type SkipListInput } from "../../src/filter/skipList.js";
import type { ChangedFile, SkipReason } from "../../src/types.js";

/** A text file with one added line, unless overridden. */
function changed(path: string, overrides: Partial<ChangedFile> = {}): ChangedFile {
  return {
    path,
    status: "modified",
    binary: false,
    hunks: [
      {
        oldStart: 0,
        oldLines: 0,
        newStart: 1,
        newLines: 1,
        added: [{ line: 1, text: "x" }],
        removed: [],
      },
    ],
    addedLines: new Set([1]),
    ...overrides,
  };
}

const NO_EXTRAS: SkipListInput = { ignore: [], generatedPaths: new Set() };

function reasonFor(path: string, input: SkipListInput = NO_EXTRAS): SkipReason | null {
  const result = applySkipList([changed(path)], input);
  return result.skipped[0]?.reason ?? null;
}

describe("applySkipList: built-in globs (D3)", () => {
  it.each([
    // Lockfiles
    "package-lock.json",
    "apps/web/package-lock.json",
    "npm-shrinkwrap.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "bun.lock",
    "bun.lockb",
    "ios/Podfile.lock",
    "Gemfile.lock",
    "go.sum",
    // Build output
    "build/index.js",
    "android/app/build/generated/R.java",
    "dist/index.js",
    "packages/ui/dist/button.js",
    "out/main.js",
    "coverage/lcov-report/index.html",
    ".next/server/page.js",
    "ios/Pods/Alamofire/Source/Request.swift",
    "ios/MyApp.xcodeproj/project.pbxproj",
    // Minified, maps, snapshots
    "public/vendor.min.js",
    "styles/site.min.css",
    "dist-ish/app.js.map",
    "src/__snapshots__/Button.test.tsx.snap",
    "src/Button.snap",
    // Assets
    "assets/logo.png",
    "assets/LOGO.PNG",
    "assets/photo.jpeg",
    "assets/icon.svg",
    "assets/fonts/Inter.woff2",
    "assets/fonts/Inter.ttf",
    "assets/intro.mp4",
    "assets/intro.MOV",
    // Generated
    "src/api/schema.generated.ts",
  ])("skips %s", (path) => {
    expect(reasonFor(path)).toBe("built-in");
  });

  it.each([
    "src/build.ts", // a file named build, not a build/ folder
    "src/builder/index.ts",
    "src/distance.ts",
    "src/output/format.ts",
    "src/lock.ts",
    "src/minify.ts",
    "src/map.ts",
    "src/snapshot.ts",
    "README.md",
    ".github/workflows/ci.yml",
  ])("keeps %s", (path) => {
    expect(reasonFor(path)).toBeNull();
  });
});

describe("applySkipList: AndroidManifest.xml and Info.plist are always reviewed (D3)", () => {
  it.each(["android/app/src/main/AndroidManifest.xml", "ios/MyApp/Info.plist", "Info.plist"])(
    "keeps %s",
    (path) => {
      expect(reasonFor(path)).toBeNull();
    },
  );

  it("keeps them even inside a built-in skipped folder", () => {
    expect(reasonFor("android/app/build/AndroidManifest.xml")).toBeNull();
    expect(reasonFor("ios/Pods/Target/Info.plist")).toBeNull();
  });

  it("keeps them even when config ignore or linguist-generated would skip them", () => {
    const path = "android/app/src/main/AndroidManifest.xml";
    expect(reasonFor(path, { ignore: ["**/*.xml"], generatedPaths: new Set() })).toBeNull();
    expect(reasonFor(path, { ignore: [], generatedPaths: new Set([path]) })).toBeNull();
  });

  it("matches the exact file name only", () => {
    expect(reasonFor("docs/AndroidManifest.xml.png")).toBe("built-in");
    expect(reasonFor("build/androidmanifest.xml")).toBe("built-in");
  });
});

describe("applySkipList: config ignore", () => {
  const ignoreOnly = (...ignore: string[]): SkipListInput => ({
    ignore,
    generatedPaths: new Set(),
  });

  it("skips files matching a glob with a folder", () => {
    const input = ignoreOnly("src/generated/**");
    expect(reasonFor("src/generated/api.ts", input)).toBe("config-ignore");
    expect(reasonFor("src/generated/deep/api.ts", input)).toBe("config-ignore");
    expect(reasonFor("lib/src/generated/api.ts", input)).toBeNull();
    expect(reasonFor("src/api.ts", input)).toBeNull();
  });

  it("matches a glob without a slash against the file name in any folder", () => {
    const input = ignoreOnly("*.pb.ts");
    expect(reasonFor("user.pb.ts", input)).toBe("config-ignore");
    expect(reasonFor("src/api/user.pb.ts", input)).toBe("config-ignore");
    expect(reasonFor("src/api/user.ts", input)).toBeNull();
  });

  it("is added to the built-in list, never replaces it", () => {
    const input = ignoreOnly("legacy/**");
    expect(reasonFor("yarn.lock", input)).toBe("built-in");
    expect(reasonFor("legacy/old.ts", input)).toBe("config-ignore");
  });

  it("matches dot folders", () => {
    expect(reasonFor(".storybook/main.ts", ignoreOnly(".storybook/**"))).toBe("config-ignore");
  });
});

describe("applySkipList: linguist-generated", () => {
  it("skips paths marked generated", () => {
    const input = { ignore: [], generatedPaths: new Set(["src/proto/user.ts"]) };
    expect(reasonFor("src/proto/user.ts", input)).toBe("linguist-generated");
    expect(reasonFor("src/proto/other.ts", input)).toBeNull();
  });
});

describe("applySkipList: .env files (S5)", () => {
  it("skips a .env file that reaches it, before any other check", () => {
    expect(reasonFor("config/.env.prod")).toBe("env-file");
    expect(reasonFor(".env.example")).toBe("env-file");
  });
});

describe("applySkipList: nothing to comment on", () => {
  it("skips binary files", () => {
    const result = applySkipList(
      [changed("assets/data.bin", { binary: true, hunks: [], addedLines: new Set() })],
      NO_EXTRAS,
    );
    expect(result.skipped).toEqual([{ path: "assets/data.bin", reason: "binary" }]);
  });

  it("skips files with no added lines, even a manifest", () => {
    const deleted = changed("android/app/src/main/AndroidManifest.xml", {
      status: "deleted",
      hunks: [],
      addedLines: new Set(),
    });
    expect(applySkipList([deleted], NO_EXTRAS).skipped).toEqual([
      { path: deleted.path, reason: "no-added-lines" },
    ]);
  });
});

describe("applySkipList: result", () => {
  it("keeps diff order and returns the same file objects", () => {
    const files = [changed("b.ts"), changed("yarn.lock"), changed("a.ts"), changed("gen.ts")];
    const result = applySkipList(files, { ignore: ["gen.ts"], generatedPaths: new Set() });
    expect(result.reviewable).toEqual([files[0], files[2]]);
    expect(result.reviewable[0]).toBe(files[0]);
    expect(result.skipped).toEqual([
      { path: "yarn.lock", reason: "built-in" },
      { path: "gen.ts", reason: "config-ignore" },
    ]);
  });

  it("handles an empty list", () => {
    expect(applySkipList([], NO_EXTRAS)).toEqual({ reviewable: [], skipped: [] });
  });
});
