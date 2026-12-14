/// <reference types="node" />
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it, onTestFinished } from "vite-plus/test";
import { getBlockFiles } from "../../scripts/component-registry/utils";
import { hashRegistryInputs } from "../../scripts/component-registry/cache";
import type { ComponentRegistry } from "../../src/registry/types";

it("excludes tooling from installs and invalidates metadata for part and example edits", () => {
  const root = mkdtempSync(join(tmpdir(), "kumo-block-source-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "example");
  mkdirSync(dir);
  for (const file of [
    "index.ts",
    "example.tsx",
    "part.ts",
    "example.stories.tsx",
    "example.test.tsx",
    "example.visual.browser.test.tsx",
  ]) {
    writeFileSync(join(dir, file), "original");
  }
  const files = getBlockFiles(root, "example");
  expect(files).toEqual(["example/example.tsx", "example/part.ts"]);
  const before = hashRegistryInputs(root, files, ["first"]);
  expect(hashRegistryInputs(root, files, ["second"])).not.toBe(before);
  writeFileSync(join(dir, "part.ts"), "updated");
  expect(hashRegistryInputs(root, files, ["first"])).not.toBe(before);
});

// The PR and React compatibility jobs both run this suite with the built package.
it("installs the packed block without init and compiles the CLI, SDK and docs examples in a strict consumer", () => {
  const cwd = mkdtempSync(join(tmpdir(), "kumo-artifacts-"));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  const modules = join(cwd, "node_modules");
  const pkg = join(modules, "@cloudflare/kumo");
  mkdirSync(pkg, { recursive: true });
  execFileSync("npm", [
    "pack",
    "--ignore-scripts",
    "--loglevel=error",
    "--cache",
    join(cwd, ".npm"),
    "--pack-destination",
    cwd,
  ]);
  const tarball = readdirSync(cwd).find((file) => file.endsWith(".tgz"))!;
  execFileSync("tar", [
    "-xzf",
    join(cwd, tarball),
    "-C",
    pkg,
    "--strip-components=1",
  ]);
  // Use the CI matrix's pinned peers. No network or workspace source imports.
  const manifest = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  for (const dep of [
    ...Object.keys(manifest.dependencies),
    "react",
    "react-dom",
    "@types/react",
    "@types/react-dom",
    "@phosphor-icons/react",
  ]) {
    const path = join(modules, dep);
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(realpathSync(resolve("node_modules", dep)), path, "junction");
  }
  const cli = (...args: string[]) =>
    execFileSync(process.execPath, [join(pkg, "bin/kumo.js"), ...args], {
      cwd,
      input: "\n",
      encoding: "utf8",
    });
  const installed = cli("add", "artifacts");
  expect(readdirSync(cwd)).not.toContain("kumo.json");
  expect(installed).toContain(
    'import { Artifacts } from "./components/kumo/artifacts/artifacts"',
  );
  const registry: ComponentRegistry = JSON.parse(
    readFileSync(join(pkg, "ai/component-registry.json"), "utf8"),
  );
  const block = registry.blocks!.Artifacts;
  expect(block.installCommand).toBe("kumo add Artifacts");
  expect(block.importPath).toBe("artifacts/artifacts");
  expect(block.files.length).toBeGreaterThan(1);
  const files = readdirSync(join(cwd, "src/components/kumo/artifacts"));
  expect(files.map((file) => "artifacts/" + file).sort()).toEqual(
    [...block.files].sort(),
  );
  expect(files.some((file) => /\.(test|stories)\.|^index\./.test(file))).toBe(
    false,
  );
  writeFileSync(join(cwd, "kumo.json"), JSON.stringify({ blocksDir: "ui" }));
  cli("add", "PageHeader");
  expect(readdirSync(join(cwd, "ui/page-header"))).toContain("page-header.tsx");
  expect(block.props).not.toHaveProperty("searchRepos");
  for (const read of [
    "repos",
    "repo",
    "refs",
    "tree",
    "paths",
    "file",
    "commits",
    "commit",
  ]) {
    expect(block.props[read].required).toBe(true);
  }
  expect(block.props.file.type).toContain("ArtifactsLoader");
  expect(block.props).not.toHaveProperty("previews");
  expect(block.props).not.toHaveProperty("readme");
  for (const action of [
    "onForkRepo",
    "onDeleteRepo",
    "onCreateToken",
    "onRevokeToken",
  ]) {
    expect(block.props[action].type).toContain("ArtifactsRepoTarget");
  }
  expect(Object.keys(block.subComponents ?? {})).toEqual([]);
  expect(cli("docs")).toContain("kumo add Artifacts");
  const examples = [
    ...cli("doc", "artifacts").matchAll(/```tsx\n([\s\S]*?)\n```/g),
  ].map((m) => m[1].trim());
  expect(examples).toEqual(block.examples.map((code) => code.trim()));
  expect(examples).toHaveLength(3);
  examples.forEach((code, i) =>
    writeFileSync(join(cwd, "src", `Example${i}.tsx`), code),
  );
  // The SDK is unreleased. Compile the actual handoff examples against its
  // independent proposed declarations, without adding it as a dependency.
  const brief = readFileSync("src/blocks/artifacts/SDK.md", "utf8");
  const declarations = brief.match(/```ts\n([\s\S]*?)\n```/)?.[1];
  const sdkExamples = [...brief.matchAll(/```tsx\n([\s\S]*?)\n```/g)];
  expect(declarations).toBeDefined();
  expect(sdkExamples).toHaveLength(2);
  writeFileSync(join(cwd, "src/sdk-react.ts"), declarations!);
  writeFileSync(join(cwd, "src/Repositories.tsx"), sdkExamples[0][1]);
  writeFileSync(join(cwd, "src/App.tsx"), sdkExamples[1][1]);
  // JSX spread permits extra keys. Check that every loader is still a prop.
  writeFileSync(
    join(cwd, "src/compatibility.ts"),
    `import type { ArtifactsLoaders } from "@cloudflare/artifacts-sdk/react";
     import type { ArtifactsProps } from "./components/kumo/artifacts/artifacts";
     declare const loaders: ArtifactsLoaders;
     const props: ArtifactsProps = loaders;
     declare const incomplete: Omit<ArtifactsLoaders,"file">;
     // @ts-expect-error a file route must always have its reader
     const invalid: ArtifactsProps = incomplete;`,
  );
  // Compile the docs page's TS and TSX fences too, except ```tsx partial
  // fragments. A leading `// name.tsx` comment names the file to import.
  const fences = [
    ...readFileSync(
      "../kumo-docs-astro/src/pages/blocks/artifacts.mdx",
      "utf8",
    ).matchAll(/```(tsx?)(.*)\n([\s\S]*?)\n```/g),
  ].filter(([, , meta]) => !/\bpartial\b/.test(meta));
  expect(fences.length).toBeGreaterThan(0);
  fences.forEach(([, lang, , code], i) => {
    const name = /^\/\/ ([\w-]+\.tsx?)\n/.exec(code)?.[1];
    writeFileSync(join(cwd, "src", name ?? `docs-${i}.${lang}`), code);
  });
  // Third-party modules the fences import, typed only where a fence needs it.
  writeFileSync(
    join(cwd, "src/docs-modules.d.ts"),
    `declare module "@cloudflare/artifacts-sdk/server" {
       export type ArtifactsWorkerBinding = unknown;
       export function handleArtifacts(request: Request, options: object): Promise<Response>;
     }
     declare module "next/link";
     declare module "next/navigation";
     declare module "react-router";
     declare module "yaml";
     declare module "smol-toml";
     declare module "mermaid" {
       const mermaid: {
         initialize(config: object): void;
         render(id: string, text: string): Promise<{ svg: string }>;
       };
       export default mermaid;
     }`,
  );
  writeFileSync(
    join(cwd, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        paths: {
          "@cloudflare/artifacts-sdk/react": ["./src/sdk-react.ts"],
          "@/*": ["./src/*"],
        },
        jsx: "react-jsx",
        noEmit: true,
        skipLibCheck: true,
        strict: true,
        noUncheckedIndexedAccess: true,
        exactOptionalPropertyTypes: true,
        verbatimModuleSyntax: true,
      },
      include: ["src"],
    }),
  );
  execFileSync(
    process.execPath,
    [resolve("node_modules/typescript/bin/tsc"), "--pretty", "false"],
    { cwd, stdio: "inherit" },
  );
}, 45000);
