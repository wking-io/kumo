import { FileIcon } from "@phosphor-icons/react";
import { cn } from "@cloudflare/kumo";
import { fileExtensions, fileGlyphs, fileNames } from "./artifacts-file-glyphs";
import { baseName } from "./artifacts-utils";

// A named file (vite.config.ts) wins over a compound suffix (test.ts),
// which in turn wins over a single extension (ts).
export function fileKind(path: string) {
  const name = baseName(path).toLowerCase();
  const exact = fileNames.get(name);
  if (exact) return exact;
  for (
    let dot = name.indexOf(".");
    dot >= 0;
    dot = name.indexOf(".", dot + 1)
  ) {
    const kind = fileExtensions.get(name.slice(dot + 1));
    if (kind) return kind;
  }
  return undefined;
}

export function ArtifactsFileIcon({
  path,
  className,
}: {
  path: string;
  className?: string;
}) {
  const kind = fileKind(path);
  if (!kind) {
    return (
      <FileIcon
        aria-hidden
        className={cn("shrink-0 text-kumo-subtle", className)}
      />
    );
  }
  const glyph = fileGlyphs[kind];
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-artifacts-file-icon={kind}
      viewBox={glyph.viewBox}
      width="16"
      height="16"
      className={cn("shrink-0 text-kumo-subtle", className)}
    >
      {glyph.paths}
    </svg>
  );
}
