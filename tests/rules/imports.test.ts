import { describe, expect, it } from "vitest";
import { extractImports } from "../../src/rules/imports.js";

describe("extractImports", () => {
  it("finds JS/TS imports, including multi-line ones", () => {
    const source = [
      'import React from "react";',
      "import {",
      "  useNavigation,",
      "  useRoute,",
      "} from '@react-navigation/native';",
      'import "./polyfills";',
      'export { client } from "./api/client";',
      'const axios = require("axios");',
      'const lazy = import("./screens/Profile");',
      "",
      "export function f() { return 1; }",
    ].join("\n");
    expect(extractImports(source).sort()).toEqual(
      [
        'import React from "react"',
        "import {\n  useNavigation,\n  useRoute,\n} from '@react-navigation/native'",
        'import "./polyfills"',
        'export { client } from "./api/client"',
        'require("axios")',
        'import("./screens/Profile")',
      ].sort(),
    );
  });

  it("finds Swift, Kotlin, Java and Python imports", () => {
    const source = [
      "import UIKit",
      "import android.os.Bundle",
      "import java.util.*;",
      "from django.http import HttpResponse",
    ].join("\n");
    expect(extractImports(source)).toEqual(
      expect.arrayContaining([
        "import UIKit",
        "import android.os.Bundle",
        "import java.util.*;",
        "from django.http import HttpResponse",
      ]),
    );
  });

  it("ignores code that is not an import", () => {
    const source = [
      "export const a = 1;",
      "export function important() {}",
      "const importer = load();",
    ].join("\n");
    expect(extractImports(source)).toEqual([]);
  });

  it("does not run away across code without semicolons", () => {
    const filler = "const x = 1\n".repeat(100);
    const source = `export const big = {\n${filler}}\nimport z from "z"\n`;
    expect(extractImports(source)).toEqual(['import z from "z"']);
  });

  it("returns nothing for an empty file", () => {
    expect(extractImports("")).toEqual([]);
  });
});
