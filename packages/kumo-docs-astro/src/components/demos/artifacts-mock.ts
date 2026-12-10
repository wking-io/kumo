/**
 * Made-up Artifacts data for the Artifacts block demos: two namespaces,
 * repositories with branches, tags, nested folders, Markdown and code,
 * a long history by people and agents, tokens, an empty repository and one
 * that fails to open. Everything stays in the browser.
 */
import type {
  ArtifactsAuthor,
  ArtifactsChangedFile,
  ArtifactsCommit,
  ArtifactsCommitDetail,
  ArtifactsCreateRepoInput,
  ArtifactsFile,
  ArtifactsNewToken,
  ArtifactsPage,
  ArtifactsPerson,
  ArtifactsRefs,
  ArtifactsRepo,
  ArtifactsToken,
  ArtifactsTreeEntry,
} from "../kumo/artifacts/artifacts";

// =============================================================================
// People and agents
// =============================================================================

const PEOPLE = {
  maya: { name: "Maya Chen", email: "maya@example.com" },
  devon: { name: "Devon Park", email: "devon@example.com" },
  priya: { name: "Priya Raman", email: "priya@example.com" },
  agent: { name: "workers-ai-agent", email: "agent@example.com" },
  ci: { name: "artifacts-ci", email: "artifacts-ci@example.com" },
  // `[bot]` in the name: the block marks it as an agent with no props.
  deps: { name: "deps[bot]", email: "deps-bot@example.com" },
} satisfies Record<string, ArtifactsPerson>;

const AUTHORS: Record<string, ArtifactsAuthor> = {
  "agent@example.com": { name: "Workers AI agent", agent: true },
  "artifacts-ci@example.com": { name: "Artifacts CI", agent: true },
  "deps-bot@example.com": { name: "Dependency bot", agent: true },
};

/** `getAuthor` for the demos: agents get a robot and a badge, people their initials. */
export const demoGetAuthor = (person: ArtifactsPerson) => AUTHORS[person.email];

/** A made-up photo as an inline SVG, so the demo never fetches an image. */
function fakePhoto(from: string, to: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="25" r="12" fill="#fff" fill-opacity=".85"/><path d="M10 64c2-14 11-21 22-21s20 7 22 21z" fill="#fff" fill-opacity=".85"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** What a user database would know about the demo's people. Priya has no photo. */
const DIRECTORY: Record<string, ArtifactsAuthor> = {
  "maya@example.com": { avatarUrl: fakePhoto("#f97316", "#db2777"), href: "#people/maya" },
  "devon@example.com": { avatarUrl: fakePhoto("#0ea5e9", "#6366f1"), href: "#people/devon" },
  "priya@example.com": { href: "#people/priya" },
};

/** Static map recipe: agents and people from one record you already have. */
export const demoGetAuthorWithPhotos = (person: ArtifactsPerson) => AUTHORS[person.email] ?? DIRECTORY[person.email];

/**
 * Async recipe: a slow lookup (1.5 s) of the people `getAuthor` left open.
 * `onCall` reports each batch, so the demo can show how few calls it makes.
 */
export function createDemoLoadAuthors(onCall: (people: ArtifactsPerson[]) => void) {
  return async ({ people }: { people: ArtifactsPerson[] }, { signal }: { signal: AbortSignal }) => {
    onCall(people);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 1500);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    });
    return Object.fromEntries(people.map((person) => [person.email, DIRECTORY[person.email]]));
  };
}

// =============================================================================
// Files
// =============================================================================

const README = `# agent-checkout-app

A checkout flow for a Workers storefront, built and kept up to date by an
agent. Every run pushes its work to this repository.

## Layout

| Folder | What is in it |
| --- | --- |
| [src/routes](src/routes/) | HTTP routes, one file each |
| [src/lib](src/lib/) | Payments and pricing helpers |
| [docs](docs/) | How it works, for people and agents |

Start with [the architecture notes](docs/architecture.md), then read
[\`src/index.ts\`](src/index.ts).

## Run it

\`\`\`sh
npm install
npx wrangler dev
\`\`\`

> The agent opens a branch per run (\`agent/run-*\`) and a person merges it.

- [x] Cart and checkout routes
- [x] Stripe webhooks
- [ ] Refunds

Raw HTML stays text: <script>alert("hi")</script>
`;

const ARCHITECTURE = `# Architecture

Requests reach [the router](../src/index.ts), which hands each path to a
route in [routes](../src/routes/).

## Payments

Payments go through **Stripe**. The webhook route checks the signature
before it trusts the event, and *never* logs the card.

1. The cart route prices the cart.
2. The checkout route creates a payment intent.
3. The webhook route marks the order paid.

---

Questions go to the #checkout room.
`;

const INDEX_TS = `import { Hono } from "hono";
import { cart } from "./routes/cart";
import { checkout } from "./routes/checkout";
import { webhooks } from "./routes/webhooks";

export interface Env {
  STRIPE_KEY: string;
  ORDERS: KVNamespace;
}

const app = new Hono<{ Bindings: Env }>();

app.route("/cart", cart);
app.route("/checkout", checkout);
app.route("/webhooks", webhooks);

app.get("/", (c) => c.text("checkout is up"));

export default app;
`;

const CART_TS = `import { Hono } from "hono";
import { priceCart, type CartItem } from "../lib/pricing";

export const cart = new Hono();

cart.post("/price", async (c) => {
  const items = await c.req.json<CartItem[]>();
  return c.json(priceCart(items));
});
`;

const CHECKOUT_TS = `import { Hono } from "hono";
import { createPaymentIntent } from "../lib/stripe";

export const checkout = new Hono<{ Bindings: { STRIPE_KEY: string } }>();

checkout.post("/", async (c) => {
  const { amount, currency } = await c.req.json();
  const intent = await createPaymentIntent(c.env.STRIPE_KEY, amount, currency);
  return c.json({ clientSecret: intent.client_secret });
});
`;

const WEBHOOKS_TS = `import { Hono } from "hono";
import { verifySignature } from "../lib/stripe";

export const webhooks = new Hono<{ Bindings: { STRIPE_KEY: string } }>();

webhooks.post("/stripe", async (c) => {
  const body = await c.req.text();
  const ok = await verifySignature(body, c.req.header("stripe-signature"));
  if (!ok) return c.text("bad signature", 400);
  return c.text("ok");
});
`;

const PRICING_TS = `export interface CartItem {
  sku: string;
  quantity: number;
  unitPrice: number;
}

/** Totals in cents. Tax is a flat 8% until the tax service lands. */
export function priceCart(items: CartItem[]) {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const tax = Math.round(subtotal * 0.08);
  return { subtotal, tax, total: subtotal + tax };
}
`;

const STRIPE_TS = `export async function createPaymentIntent(key: string, amount: number, currency: string) {
  const response = await fetch("https://api.stripe.com/v1/payment_intents", {
    method: "POST",
    headers: { Authorization: \`Bearer \${key}\` },
    body: new URLSearchParams({ amount: String(amount), currency }),
  });
  return response.json() as Promise<{ client_secret: string }>;
}

export async function verifySignature(body: string, signature: string | undefined) {
  return Boolean(signature && body);
}
`;

const TEST_TS = `import { describe, expect, it } from "vitest";
import { priceCart } from "../src/lib/pricing";

describe("priceCart", () => {
  it("adds tax", () => {
    expect(priceCart([{ sku: "a", quantity: 2, unitPrice: 500 }])).toEqual({
      subtotal: 1000,
      tax: 80,
      total: 1080,
    });
  });
});
`;

const WRANGLER = `{
  "name": "agent-checkout-app",
  "main": "src/index.ts",
  "compatibility_date": "2026-01-01",
  "kv_namespaces": [{ "binding": "ORDERS", "id": "orders" }]
}
`;

const PACKAGE_JSON = `{
  "name": "agent-checkout-app",
  "private": true,
  "scripts": { "dev": "wrangler dev", "test": "vitest" },
  "dependencies": { "hono": "^4.6.0" },
  "devDependencies": { "vitest": "^3.0.0", "wrangler": "^4.0.0" }
}
`;

const WORKFLOW = `name: test
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test
`;

const ORDERS_CSV = `order,customer,items,total_cents,status
1001,Maya Chen,2,1080,paid
1002,"Ortiz, Sam",1,540,refunded
1003,Lee Park,5,2700,paid
1004,"The ""Big"" Shop",12,6480,pending
`;

const REGIONS_TSV = "region\tcurrency\ttax_rate\nUS\tUSD\t0.08\nEU\tEUR\t0.20\nJP\tJPY\t0.10\n";

const PRICES_JSON = `{
  "currency": "USD",
  "updated": "2026-01-01",
  "skus": [
    { "sku": "mug", "unitPrice": 500, "tags": ["kitchen", "gift"] },
    { "sku": "tee", "unitPrice": 2400, "sizes": { "s": true, "m": true, "l": false } }
  ],
  "discounts": null
}
`;

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="96" viewBox="0 0 160 96">
  <rect width="160" height="96" rx="16" fill="#f6821f"/>
  <text x="80" y="58" font-family="sans-serif" font-size="28" font-weight="700" fill="#fff" text-anchor="middle">checkout</text>
</svg>
`;

/** A 48 px orange dot, as a data URL standing in for a raw-file URL. */
const DOT_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAl0lEQVR42u3ayw2AMAwE0XRCrxTNFSpACeRj72YscZ93A5tSGKO5zuNueSSj02F6w8Mgo8OXQmbHT0OsCp8CiYofgoiO70ZIA7LE/0Jki/+MkAZkjW9GSAOyx1cRACIBKvGvCAAAAAAAAEAawLsQgE2+Cfw/KdlKsBsy3M7tu9yVX69bHDgsTkw2Rz6LM6vNodvmVwOmcx5oqXAyP2ogxgAAAABJRU5ErkJggg==";

/** A file's text, or a binary file's size and, when it can be shown, its raw URL. */
type FileMap = Record<string, string | { binary: number; url?: string }>;

const CHECKOUT_MAIN: FileMap = {
  "README.md": README,
  "package.json": PACKAGE_JSON,
  "wrangler.jsonc": WRANGLER,
  ".github/workflows/test.yml": WORKFLOW,
  "docs/architecture.md": ARCHITECTURE,
  "docs/runbook.txt": "If checkout is down, roll back the last deploy.\n",
  "src/index.ts": INDEX_TS,
  "src/routes/cart.ts": CART_TS,
  "src/routes/checkout.ts": CHECKOUT_TS,
  "src/lib/pricing.ts": PRICING_TS,
  "src/lib/stripe.ts": STRIPE_TS,
  "tests/pricing.test.ts": TEST_TS,
  "assets/receipt.png": { binary: 48_213 },
  "assets/dot.png": { binary: 208, url: DOT_PNG },
  "assets/logo.svg": LOGO_SVG,
  "data/orders.csv": ORDERS_CSV,
  "data/regions.tsv": REGIONS_TSV,
  "data/prices.json": PRICES_JSON,
};

const CHECKOUT_FEATURE: FileMap = {
  ...CHECKOUT_MAIN,
  "src/routes/webhooks.ts": WEBHOOKS_TS,
};

// =============================================================================
// Repositories
// =============================================================================

interface DemoRepo {
  info: ArtifactsRepo;
  /** Files per branch or tag. The first is the default branch. */
  refs: Record<string, FileMap>;
  tags?: string[];
  commits: ArtifactsCommit[];
  tokens: ArtifactsToken[];
  /** Opening it fails with this message. */
  fails?: string;
}

const NOW = Date.now();
const hoursAgo = (hours: number) =>
  new Date(NOW - hours * 3_600_000).toISOString();

/** A stable 40-character hash from a seed. */
function hashOf(seed: string) {
  let h = 2166136261;
  let out = "";
  for (let round = 0; out.length < 40; round++) {
    for (const ch of `${seed}:${round}`)
      h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out.slice(0, 40);
}

const MESSAGES: [keyof typeof PEOPLE, string][] = [
  [
    "agent",
    "Add Stripe webhook route\n\nThe run verified signatures against the test key and added a route\nfor checkout.session.completed.",
  ],
  ["ci", "Record test results for run 42"],
  ["maya", "Explain the payment flow in the architecture notes"],
  ["deps", "Bump hono from 4.5.11 to 4.6.0"],
  ["agent", "Price carts in cents to avoid rounding errors"],
  ["devon", "Add the checkout route"],
  ["priya", "Add a runbook"],
  ["agent", "Split routes into one file each"],
  ["ci", "Record test results for run 41"],
  ["maya", "Write the README"],
];

function history(repo: string, count: number): ArtifactsCommit[] {
  const commits: ArtifactsCommit[] = [];
  // Each repository last saw a push at a different time.
  const start = parseInt(hashOf(repo).slice(0, 4), 16) % 200;
  for (let i = 0; i < count; i++) {
    const [who, message] = MESSAGES[i % MESSAGES.length];
    const hash = hashOf(`${repo}/${i}`);
    commits.push({
      hash,
      message:
        i < MESSAGES.length ? message : `${message.split("\n")[0]} (earlier)`,
      author: PEOPLE[who],
      committer: PEOPLE[who],
      parents: i === count - 1 ? [] : [hashOf(`${repo}/${i + 1}`)],
      committedAt: hoursAgo(1 + start * 0.7 + i * 7),
    });
  }
  return commits;
}

function tokens(repo: string): ArtifactsToken[] {
  return [
    {
      id: `tok_${hashOf(`${repo}a`).slice(0, 12)}`,
      scope: "read",
      state: "active",
      created_at: hoursAgo(3),
      expires_at: hoursAgo(-0.9),
    },
    {
      id: `tok_${hashOf(`${repo}b`).slice(0, 12)}`,
      scope: "write",
      state: "active",
      created_at: hoursAgo(20),
      expires_at: hoursAgo(-4),
    },
    {
      id: `tok_${hashOf(`${repo}c`).slice(0, 12)}`,
      scope: "read",
      state: "expired",
      created_at: hoursAgo(80),
      expires_at: hoursAgo(79),
    },
    {
      id: `tok_${hashOf(`${repo}d`).slice(0, 12)}`,
      scope: "write",
      state: "revoked",
      created_at: hoursAgo(200),
      expires_at: hoursAgo(190),
    },
  ];
}

const remote = (ns: string, repo: string) =>
  `https://demo-account.artifacts.cloudflare.net/git/${ns}/${repo}.git`;

function simpleRepo(
  ns: string,
  name: string,
  description: string,
  files: FileMap,
  extra: Partial<ArtifactsRepo> = {},
  commits = 3,
): DemoRepo {
  const log = history(name, commits);
  return {
    info: {
      name,
      namespace: ns,
      description,
      default_branch: "main",
      last_push_at: log[0]?.committedAt as string,
      remote: remote(ns, name),
      source: null,
      ...extra,
    },
    refs: { main: files },
    commits: log,
    tokens: tokens(name),
  };
}

/** The API's limits, as `maxLength` in `POST /repos`. */
const NAME_MAX = 256;
const DESCRIPTION_MAX = 1024;
const pad = (start: string, filler: string, length: number) =>
  (start + filler.repeat(Math.ceil(length / filler.length))).slice(0, length);
const LONGEST_NAME = pad(
  "agent-run-0207-checkout-flow-rewrite-with-stripe-webhooks-and-tax",
  "-retry-after-review",
  NAME_MAX,
);
const LONGEST_DESCRIPTION = pad(
  "Scratch work from agent run 207: a rewrite of the checkout flow with Stripe webhooks, tax by region and a retry queue. ",
  "The agent kept a running log of what it tried, what failed and what it changed next, so this description goes on for a while. ",
  DESCRIPTION_MAX,
);

function seedRepos(): Record<string, Record<string, DemoRepo>> {
  const agents: Record<string, DemoRepo> = {
    "agent-checkout-app": {
      ...simpleRepo(
        "acme-agents",
        "agent-checkout-app",
        "Checkout flow for the storefront, built by an agent",
        CHECKOUT_MAIN,
        {},
        46,
      ),
      refs: {
        main: CHECKOUT_MAIN,
        "feature/stripe-webhooks": CHECKOUT_FEATURE,
        "agent/run-42": CHECKOUT_FEATURE,
        "v1.0.0": CHECKOUT_MAIN,
        "v1.1.0": CHECKOUT_MAIN,
      },
      tags: ["v1.0.0", "v1.1.0"],
    },
    "docs-starter": simpleRepo(
      "acme-agents",
      "docs-starter",
      "An imported starter for docs sites",
      {
        "README.md":
          "# Docs starter\n\nImported from GitHub. Edit `content/` and push.\n",
        "content/index.md": "# Welcome\n\nThis is the home page.\n",
        "content/guides/install.md": "# Install\n\nRun `npm install`.\n",
        "astro.config.mjs": "export default {};\n",
      },
      { source: "https://github.com/example/docs-starter" },
    ),
    "agent-run-0193": simpleRepo(
      "acme-agents",
      "agent-run-0193",
      "Scratch work from agent run 193",
      {
        "notes.md":
          "# Run 193\n\nThe agent tried three fixes; the second one passed.\n",
        "patch.diff": "--- a/src/lib/pricing.ts\n+++ b/src/lib/pricing.ts\n",
      },
    ),
    "empty-repo": {
      ...simpleRepo(
        "acme-agents",
        "empty-repo",
        "Created, not pushed to yet",
        {},
        {},
        0,
      ),
      info: {
        name: "empty-repo",
        namespace: "acme-agents",
        description: "Created, not pushed to yet",
        default_branch: "main",
        last_push_at: null,
        remote: remote("acme-agents", "empty-repo"),
      },
    },
    // The API's limits (maxLength in POST /repos): a 256-character name and a
    // 1,024-character description, and the shortest name with no description.
    [LONGEST_NAME]: simpleRepo(
      "acme-agents",
      LONGEST_NAME,
      LONGEST_DESCRIPTION,
      {
        "README.md":
          "# The longest name\n\n256 characters of name and 1,024 of description, the API's limits.\n",
      },
    ),
    x: simpleRepo("acme-agents", "x", "", {
      "README.md": "# x\n\nThe shortest name, and no description.\n",
    }),
    "locked-repo": {
      ...simpleRepo(
        "acme-agents",
        "locked-repo",
        "You can see it in the list, but not open it",
        { "README.md": "secret" },
      ),
      fails: "403 Forbidden: your token can't read locked-repo.",
    },
  };
  const sites: Record<string, DemoRepo> = {
    "marketing-site": simpleRepo(
      "acme-sites",
      "marketing-site",
      "The public marketing site",
      {
        "README.md": "# Marketing site\n\nPages live in `src/pages`.\n",
        "src/pages/index.astro":
          "---\nconst title = 'Acme';\n---\n<h1>{title}</h1>\n",
        "src/pages/pricing.astro": "<h1>Pricing</h1>\n",
        "public/favicon.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>\n",
      },
      {},
      12,
    ),
    blog: simpleRepo(
      "acme-sites",
      "blog",
      "Posts, one Markdown file each",
      {
        "README.md": "# Blog\n\nOne post per file in [posts](posts/).\n",
        "posts/hello.md": "# Hello\n\nThe first post.\n",
        "posts/launch.md": "# We launched\n\n**It went well.**\n",
      },
      {},
      5,
    ),
  };
  return { "acme-agents": agents, "acme-sites": sites };
}

// =============================================================================
// The demo API: async loaders the block calls
// =============================================================================

/** How the demo API behaves. */
export type DemoMode = "normal" | "slow" | "fails" | "older-fail";

export const DEMO_NAMESPACES = ["acme-agents", "acme-sites"] as const;

export interface DemoApiOptions {
  namespace: string;
  mode?: DemoMode;
}

let store = seedRepos();

/** Puts the made-up repositories back as they started. */
export function resetDemoData() {
  store = seedRepos();
}

function treeAt(files: FileMap, folder: string): ArtifactsTreeEntry[] {
  const prefix = folder ? `${folder}/` : "";
  const entries = new Map<string, ArtifactsTreeEntry>();
  for (const path of Object.keys(files)) {
    if (!path.startsWith(prefix)) continue;
    const [name, ...rest] = path.slice(prefix.length).split("/");
    if (!entries.has(name))
      entries.set(name, { name, type: rest.length ? "tree" : "blob" });
  }
  // Folders first, then files, each by name, like most file browsers.
  return [...entries.values()].toSorted((a, b) =>
    a.type === b.type
      ? a.name.localeCompare(b.name)
      : a.type === "tree"
        ? -1
        : 1,
  );
}

/** Files at a branch or tag; a commit hash shows the default branch. */
function filesAt(repo: DemoRepo, ref: string) {
  const refs = Object.keys(repo.refs);
  const byName = repo.refs[ref || refs[0]];
  if (byName) return byName;
  // A commit hash: the default branch's files, for the demo.
  if (repo.commits.some((c) => c.hash === ref)) return repo.refs[refs[0]];
  throw new Error(`There is no branch, tag or commit named ${ref}.`);
}

/** Files a commit touched: made up, but stable per commit. */
function touched(repo: DemoRepo, index: number): ArtifactsChangedFile[] {
  const paths = Object.keys(repo.refs[Object.keys(repo.refs)[0]] ?? {});
  if (paths.length === 0) return [];
  const statuses: ArtifactsChangedFile["status"][] = [
    "modified",
    "added",
    "modified",
    "deleted",
  ];
  const count = 1 + (index % 4);
  return Array.from({ length: Math.min(count, paths.length) }, (_, n) => ({
    path: paths[(index + n * 3) % paths.length],
    status:
      index === repo.commits.length - 1
        ? "added"
        : statuses[(index + n) % statuses.length],
  }));
}

/**
 * Async loaders shaped for the Artifacts block's data props. Each reads the
 * namespace from its arguments; `namespace` is the one to use when they have none.
 */
export function createDemoApi({
  namespace: fallback,
  mode = "normal",
}: DemoApiOptions) {
  const wait = (ms = 220) =>
    new Promise<void>((resolve) =>
      setTimeout(resolve, mode === "slow" ? 2500 : ms + Math.random() * 180),
    );
  const outage = () => {
    if (mode === "fails")
      throw new Error("503 Service Unavailable: the demo API is switched off.");
  };
  const ns = (namespace?: string) => store[namespace || fallback] ?? {};
  const repoNamed = (name: string, namespace?: string) => {
    const repo = ns(namespace)[name];
    if (!repo)
      throw new Error(`404 Not Found: there is no repository named ${name}.`);
    if (repo.fails) throw new Error(repo.fails);
    return repo;
  };
  return {
    repos: async ({
      namespaces,
      offset,
    }: {
      namespaces: string[];
      offset: number;
    }): Promise<ArtifactsPage<ArtifactsRepo>> => {
      await wait();
      outage();
      const all = (namespaces.length ? namespaces : [fallback]).flatMap(
        (name) => Object.values(ns(name)).map((r) => r.info),
      );
      // Across namespaces, newest push first, as a merged list would come back.
      if (namespaces.length > 1) {
        all.sort((a, b) =>
          String(b.last_push_at ?? "").localeCompare(
            String(a.last_push_at ?? ""),
          ),
        );
      }
      const page = all.slice(offset, offset + 4);
      return {
        items: page,
        hasMore: offset + 4 < all.length,
        totalCount: all.length,
      };
    },
    repo: async ({
      namespace,
      repo,
    }: {
      namespace: string;
      repo: string;
    }): Promise<ArtifactsRepo> => {
      await wait(120);
      outage();
      return repoNamed(repo, namespace).info;
    },
    refs: async ({
      namespace,
      repo,
    }: {
      namespace: string;
      repo: string;
    }): Promise<ArtifactsRefs> => {
      await wait(120);
      outage();
      const found = repoNamed(repo, namespace);
      const names = Object.keys(found.refs);
      const tags = found.tags ?? [];
      const hashFor = (name: string) => hashOf(`${repo}@${name}`);
      return {
        defaultBranch: found.commits.length ? names[0] : null,
        branches: names
          .filter((n) => !tags.includes(n))
          .map((name) => ({ name, hash: hashFor(name) })),
        tags: tags.map((name) => ({ name, hash: hashFor(name) })),
      };
    },
    tree: async ({
      namespace,
      repo,
      ref,
      path,
    }: {
      namespace: string;
      repo: string;
      ref: string;
      path: string;
    }) => {
      await wait();
      outage();
      const files = filesAt(repoNamed(repo, namespace), ref);
      const entries = treeAt(files, path);
      if (path && entries.length === 0)
        throw new Error(`404 Not Found: there is no folder ${path}.`);
      return entries;
    },
    file: async ({
      namespace,
      repo,
      ref,
      path,
    }: {
      namespace: string;
      repo: string;
      ref: string;
      path: string;
    }): Promise<ArtifactsFile> => {
      await wait();
      outage();
      const value = filesAt(repoNamed(repo, namespace), ref)[path];
      if (value === undefined)
        throw new Error(`404 Not Found: there is no file ${path}.`);
      if (typeof value !== "string")
        return {
          path,
          file: { contents: "" },
          isBinary: true,
          size: value.binary,
          url: value.url,
        };
      return { path, file: { contents: value }, size: new Blob([value]).size };
    },
    paths: async ({
      namespace,
      repo,
      ref,
    }: {
      namespace: string;
      repo: string;
      ref: string;
    }) => {
      await wait(400);
      outage();
      return Object.keys(filesAt(repoNamed(repo, namespace), ref)).toSorted();
    },
    commits: async ({
      namespace,
      repo,
      offset,
    }: {
      namespace: string;
      repo: string;
      ref: string;
      offset: number;
    }) => {
      await wait();
      outage();
      if (mode === "older-fail" && offset > 0) {
        throw new Error("504 Gateway Timeout: older commits took too long.");
      }
      const log = repoNamed(repo, namespace).commits;
      return {
        items: log.slice(offset, offset + 10),
        hasMore: offset + 10 < log.length,
      };
    },
    commit: async ({
      namespace,
      repo,
      hash,
    }: {
      namespace: string;
      repo: string;
      hash: string;
    }): Promise<ArtifactsCommitDetail> => {
      await wait();
      outage();
      const found = repoNamed(repo, namespace);
      const index = found.commits.findIndex((c) => c.hash === hash);
      if (index < 0)
        throw new Error(`404 Not Found: no commit ${hash.slice(0, 7)}.`);
      return { commit: found.commits[index], files: touched(found, index) };
    },
    tokens: async ({
      namespace,
      repo,
    }: {
      namespace: string;
      repo: string;
    }) => {
      await wait();
      outage();
      return repoNamed(repo, namespace).tokens;
    },

    // Actions
    createRepo: async (input: ArtifactsCreateRepoInput) => {
      await wait(600);
      const namespace = input.namespace || fallback;
      if (ns(namespace)[input.name])
        throw new Error(`409 Conflict: ${input.name} already exists.`);
      const files: FileMap =
        input.mode === "import"
          ? { "README.md": `# ${input.name}\n\nImported from ${input.url}.\n` }
          : {};
      ns(namespace)[input.name] = {
        ...simpleRepo(
          namespace,
          input.name,
          input.description ?? "",
          files,
          {
            source: input.url ?? null,
          },
          input.mode === "import" ? 1 : 0,
        ),
      };
      if (input.mode !== "import")
        ns(namespace)[input.name].info.last_push_at = null;
      return { name: input.name };
    },
    forkRepo: async (source: string, name: string, namespace = fallback) => {
      await wait(600);
      if (ns(namespace)[name])
        throw new Error(`409 Conflict: ${name} already exists.`);
      const from = repoNamed(source, namespace);
      ns(namespace)[name] = {
        ...from,
        info: {
          ...from.info,
          name,
          source: `${namespace}/${source}`,
          remote: remote(namespace, name),
        },
        tokens: [],
      };
      return { name };
    },
    deleteRepo: async (name: string, namespace = fallback) => {
      await wait(600);
      delete ns(namespace)[name];
    },
    /** Demo only: a fake token, never a real one. */
    createToken: async (
      repo: string,
      scope: "read" | "write",
      namespace = fallback,
    ): Promise<ArtifactsNewToken> => {
      await wait(400);
      const token: ArtifactsNewToken = {
        plaintext: `art_v2_demo_${hashOf(`${repo}${Date.now()}`).slice(0, 24)}`,
        scope,
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      };
      repoNamed(repo, namespace).tokens.unshift({
        id: `tok_${token.plaintext.slice(12, 24)}`,
        scope,
        state: "active",
        created_at: new Date().toISOString(),
        expires_at: token.expires_at,
      });
      return token;
    },
    revokeToken: async (repo: string, id: string, namespace = fallback) => {
      await wait(300);
      const token = repoNamed(repo, namespace).tokens.find((t) => t.id === id);
      if (token) token.state = "revoked";
    },
  };
}

export type DemoApi = ReturnType<typeof createDemoApi>;
