import { createContext, type ComponentType } from "react";
import { cn } from "@cloudflare/kumo";
import type { ArtifactsRenderCodeInput } from "./artifacts-types";

/** Replace the default code view here to add syntax highlighting. */
export function ArtifactsPlainCode({
  lines,
  className,
}: {
  lines: string[];
  className?: string;
}) {
  return (
    <table
      className={cn(
        "min-w-full border-collapse font-mono text-xs leading-5",
        className,
      )}
    >
      <tbody>
        {lines.map((line, index) => (
          <tr key={index}>
            <td className="w-px py-0 pr-4 pl-4 text-right align-top text-kumo-subtle select-none">
              {index + 1}
            </td>
            <td
              className="py-0 pr-4 align-top whitespace-pre text-kumo-default"
              // Inline too: Kumo's standalone CSS has no `whitespace-pre`.
              style={{ whiteSpace: "pre" }}
            >
              {line}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const CodeView =
  createContext<ComponentType<ArtifactsRenderCodeInput>>(ArtifactsPlainCode);
