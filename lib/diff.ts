// Turning a unified diff (GitHub's per-file "patch") into rows the code view can draw. Pure, tested.

export type DiffRow =
  | { kind: "hunk"; text: string }
  | { kind: "add" | "del" | "ctx"; text: string; oldLine: number | null; newLine: number | null };

/** Rows of a patch, with line numbers in the old and new file. "\ No newline at end of file" is dropped. */
export function parsePatch(patch: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let oldLine = 0;
  let newLine = 0;
  for (const raw of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(raw);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      rows.push({ kind: "hunk", text: raw });
    } else if (raw.startsWith("+")) {
      rows.push({ kind: "add", text: raw.slice(1), oldLine: null, newLine: newLine++ });
    } else if (raw.startsWith("-")) {
      rows.push({ kind: "del", text: raw.slice(1), oldLine: oldLine++, newLine: null });
    } else if (raw.startsWith(" ")) {
      // unchanged lines always start with a space, blank ones too; a bare empty line is the patch's final newline
      rows.push({ kind: "ctx", text: raw.slice(1), oldLine: oldLine++, newLine: newLine++ });
    }
  }
  return rows;
}

/** New-file line numbers GitHub accepts review comments on: added and unchanged lines shown in the diff. */
export function commentableLines(patch: string): Set<number> {
  const lines = new Set<number>();
  for (const r of parsePatch(patch)) if (r.kind !== "hunk" && r.newLine !== null) lines.add(r.newLine);
  return lines;
}

/** The folder part of a path, for grouping the file list. */
export function folderOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}
