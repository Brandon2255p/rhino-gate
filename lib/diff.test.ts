import { describe, expect, it } from "vitest";
import { commentableLines, folderOf, parsePatch } from "./diff";

const PATCH = "@@ -1,4 +1,5 @@\n+import x from \"x\";\n \n export default function Shop() {\n-  return <p>Soon</p>;\n+  return <Pay />;\n }";

describe("parsePatch", () => {
  it("numbers old and new lines", () => {
    const rows = parsePatch(PATCH);
    expect(rows[0]).toEqual({ kind: "hunk", text: "@@ -1,4 +1,5 @@" });
    expect(rows.slice(1).map((r) => (r.kind === "hunk" ? r.kind : [r.kind, r.oldLine, r.newLine]))).toEqual([
      ["add", null, 1],
      ["ctx", 1, 2],
      ["ctx", 2, 3],
      ["del", 3, null],
      ["add", null, 4],
      ["ctx", 4, 5],
    ]);
  });

  it("follows several hunks and drops the no-newline marker", () => {
    const rows = parsePatch("@@ -10,2 +10,2 @@\n a\n-b\n+c\n\\ No newline at end of file\n@@ -40 +40,2 @@\n z\n+y");
    const lines = rows.filter((r) => r.kind === "add").map((r) => (r.kind === "add" ? r.newLine : 0));
    expect(lines).toEqual([11, 41]);
    expect(rows.some((r) => r.text.startsWith("\\"))).toBe(false);
  });

  it("handles an empty patch", () => {
    expect(parsePatch("")).toEqual([]);
  });
});

describe("commentableLines", () => {
  it("is every new-file line the diff shows", () => {
    expect([...commentableLines(PATCH)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("folderOf", () => {
  it("splits off the file name", () => {
    expect(folderOf("app/api/route.ts")).toBe("app/api");
    expect(folderOf("README.md")).toBe("");
  });
});
