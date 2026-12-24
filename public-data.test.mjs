import test from "node:test";
import assert from "node:assert/strict";
import { publicDataClient, languageCount, evaluate } from "./public-data.mjs";

test("packaged catalog and evaluator work without credentials", async () => {
  assert.equal(languageCount, 1689);
  assert.equal(
    evaluate({
      repositories: 0,
      stars: 0,
      publicCommits: 0,
      languageBytes: { Go: 1, Elixir: 1 },
    }).total,
    4,
  );
  let requests = 0;
  const client = publicDataClient(" ", () => requests++);
  assert.equal(client.configured, false);
  await assert.rejects(client.repositoryPage("tester"), /unavailable/);
  assert.equal(requests, 0);
});
test("only public owned fields leave the client, including on mixed pages", async () => {
  const row = {
    id: 1,
    name: "visible",
    owner: { login: "Tester" },
    private: false,
    visibility: "public",
    fork: false,
    stargazers_count: 7,
    description: "not needed",
  };
  const hidden = { ...row, name: "restricted", private: true };
  const client = publicDataClient("mock-data-token", async (url, options) => {
    assert.equal(
      url.origin + url.pathname,
      "https://api.github.com/users/tester/repos",
    );
    assert.equal(url.searchParams.get("page"), "2");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer mock-data-token");
    return Response.json([
      row,
      { ...hidden, private: false, visibility: "internal" },
      { ...hidden, private: undefined },
      { ...hidden, private: false, owner: { login: "Other" } },
      ...Array(96).fill(hidden),
    ]);
  });
  assert.deepEqual(await client.repositoryPage("tester", 2), {
    repositories: [{ id: 1, name: "visible", fork: false, stars: 7 }],
    nextPage: 3,
  });
  assert(!JSON.stringify(client).includes("mock-data-token"));
  await assert.rejects(client.repositoryPage("../user"), RangeError);
});
test("provider errors expose only status and rate limit timing", async () => {
  const client = publicDataClient(
    "fixture",
    async () =>
      new Response("sensitive body", {
        status: 429,
        headers: { "retry-after": "60" },
      }),
  );
  await assert.rejects(
    client.repositoryPage("tester"),
    (e) =>
      e.status === 429 &&
      e.retryAfter === "60" &&
      !e.message.includes("sensitive"),
  );
});

function repository(id, name, stars, overrides = {}) {
  return {
    id,
    name,
    owner: { login: "Alice" },
    private: false,
    visibility: "public",
    fork: false,
    stargazers_count: stars,
    ...overrides,
  };
}

test("two pages count distinct public originals, special repos and byte shares", async () => {
  const first = repository(1, "ALICE", 4);
  const pages = [
    [
      first,
      repository(2, "fork", 500, { fork: true }),
      repository(3, "private", 700, { private: true, visibility: "private" }),
      ...Array.from({ length: 97 }, (_, i) =>
        repository(i + 10, "fork" + i, 90, { fork: true }),
      ),
    ],
    [first, repository(4, "Alice.GitHub.io", 6), repository(5, "tool", 1)],
  ];
  const usage = {
    ALICE: { Go: 10, HTML: 100 },
    "Alice.GitHub.io": { Go: 30, Elixir: 60, CSS: 40 },
    tool: { Go: 50, Markdown: 20, JSON: 80, Python: 0 },
  };
  const seen = [];
  const client = publicDataClient("fixture", async (url, options) => {
    assert.equal(url.origin, "https://api.github.com");
    assert.equal(options.redirect, "error");
    if (url.pathname === "/users/alice/repos") {
      assert.equal(url.searchParams.get("per_page"), "100");
      return Response.json(pages[Number(url.searchParams.get("page")) - 1]);
    }
    const [, name] = url.pathname.match(/^\/repos\/alice\/([^/]+)\/languages$/);
    seen.push(name);
    return Response.json(usage[name]);
  });
  const snapshot = await client.collectRepositories("alice");
  const { languages, ...summary } = snapshot;
  assert.deepEqual(seen, ["ALICE", "Alice.GitHub.io", "tool"]);
  assert.deepEqual(summary, {
    repositories: 3,
    stars: 11,
    hasProfile: true,
    hasPages: true,
    languageBytes: { Go: 90, Elixir: 60 },
  });
  assert.deepEqual(
    languages.map(({ name, share }) => [name, share]),
    [
      ["Go", 0.6],
      ["Elixir", 0.4],
    ],
  );
  const result = evaluate({ ...snapshot, publicCommits: 0 });
  assert.equal(result.xp.languages, 4);
  assert.equal(result.total, 284);
});
test("each language keeps the latest push of the repositories that use it", async () => {
  const pushed = (day) => ({ pushed_at: `2026-0${day}-01T00:00:00Z` });
  const repos = [
    repository(1, "old", 0, pushed(1)),
    repository(2, "new", 0, pushed(5)),
    repository(3, "mid", 0, pushed(3)),
    repository(4, "undated", 0, { pushed_at: null }),
  ];
  const usage = {
    old: { Go: 900 },
    new: { Elixir: 5 },
    mid: { Go: 5 },
    undated: { Ruby: 5 },
  };
  const client = publicDataClient("fixture", async (url) => {
    const name = url.pathname.match(/([^/]+)\/languages$/)?.[1];
    return Response.json(name ? usage[name] : repos);
  });
  const { languages } = await client.collectRepositories("alice");
  assert.deepEqual(
    Object.fromEntries(languages.map((l) => [l.name, l.usedAt])),
    {
      Go: Date.UTC(2026, 2, 1),
      Elixir: Date.UTC(2026, 4, 1),
      Ruby: undefined,
    },
  );
});
test("no false special bonuses, programming languages absent from the atlas still earn XP", async () => {
  const client = publicDataClient("fixture", async (url) =>
    Response.json(
      url.pathname.endsWith("/languages")
        ? { Bicep: 17 }
        : [
            repository(1, "alice.github.io-demo", 0),
            repository(2, "Alice", 1, { fork: true }),
          ],
    ),
  );
  const snapshot = await client.collectRepositories("Alice");
  assert(!snapshot.hasProfile && !snapshot.hasPages);
  assert.equal(snapshot.languages[0].source, null);
  const result = evaluate({ ...snapshot, publicCommits: 0 });
  assert.equal(result.xp.languages, 2);
  assert.deepEqual(result.traits.types, { neutral: 1 });
});
test("empty accounts return zero usage; interrupted language queries reject the entire snapshot", async () => {
  const empty = await publicDataClient("fixture", async () =>
    Response.json([]),
  ).collectRepositories("alice");
  assert.deepEqual(empty.languages, []);
  assert.equal(empty.stars, 0);
  for (const failure of [
    () => new Response("", { status: 429 }),
    () => Response.json({ Go: -1 }),
    () => Response.json(null),
  ]) {
    const client = publicDataClient("fixture", async (url) =>
      url.pathname.endsWith("/languages")
        ? failure()
        : Response.json([repository(1, "tool", 1)]),
    );
    await assert.rejects(client.collectRepositories("Alice"));
  }
});
test("unique atlas aliases resolve after Linguist classification", async () => {
  const client = publicDataClient("fixture", async (url) =>
    Response.json(
      url.pathname.endsWith("/languages")
        ? { GLSL: 100 }
        : [repository(1, "graphics", 0)],
    ),
  );
  const snapshot = await client.collectRepositories("alice");
  assert.equal(snapshot.languages[0].name, "OpenGL Shading Language");
  assert.equal(snapshot.languages[0].share, 1);
  assert.equal(evaluate({ ...snapshot, publicCommits: 0 }).xp.languages, 2);
});

function historyClient(createCollection, createdAt = "2024-12-31T23:59:58Z") {
  return publicDataClient("fixture", async (url, options) => {
    assert.equal(url.href, "https://api.github.com/graphql");
    assert.equal(options.method, "POST");
    const { query, variables } = JSON.parse(options.body);
    if (query.includes("query Account"))
      return Response.json({ data: { user: { id: "account", createdAt } } });
    assert.equal(variables.id, "account");
    const { from, to } = variables;
    const c = createCollection(from, to);
    return Response.json({
      data: {
        node: {
          contributionsCollection: { startedAt: from, endedAt: to, ...c },
        },
      },
      errors: c.errors,
    });
  });
}
function group(id, count, visibility = "PUBLIC") {
  return {
    repository: { id, visibility },
    contributions: {
      pageInfo: { hasNextPage: false },
      nodes: [{ commitCount: count }],
    },
  };
}
function collection(...groups) {
  return {
    totalRepositoriesWithContributedCommits: groups.length,
    totalCommitContributions: groups.reduce(
      (n, g) => n + g.contributions.nodes[0].commitCount,
      0,
    ),
    commitContributionsByRepository: groups,
  };
}
const cutoff = Date.parse("2025-01-01T00:00:00.987Z");
test("public commit windows include other owners, excluding non-public work and non-commit contributions", async () => {
  const windows = [];
  const client = historyClient((from, to) => {
    windows.push([from, to]);
    return {
      ...collection(
        group("other/repo", windows.length),
        group("own/private", 30, "PRIVATE"),
        group("internal", 9, "INTERNAL"),
      ),
      restrictedContributionsCount: 400,
      totalIssueContributions: 8,
    };
  });
  const history = await client.collectCommits("alice", cutoff);
  assert.deepEqual(windows, [
    ["2024-12-31T23:59:58Z", "2024-12-31T23:59:59Z"],
    ["2025-01-01T00:00:00Z", "2025-01-01T00:00:00Z"],
  ]);
  assert.equal(history.publicCommits, 3);
  assert.deepEqual(history.years, [
    { year: 2024, commits: 1 },
    { year: 2025, commits: 2 },
  ]);
});
test("partial coverage and provider errors reject the entire lifetime snapshot", async () => {
  for (const bad of [
    { endedAt: "2023-01-01T00:00:00Z" },
    { errors: [{ message: "partial" }] },
    { totalCommitContributions: 2 },
    { totalRepositoriesWithContributedCommits: 3 },
    collection(group("x", 1), group("x", 1)),
    collection(group("x", 1, "UNKNOWN")),
  ]) {
    const client = historyClient((from) =>
      from.startsWith("2024") ? collection() : { ...collection(), ...bad },
    );
    await assert.rejects(client.collectCommits("alice", cutoff), /Incomplete/);
  }
  assert.equal(
    (await historyClient(() => collection()).collectCommits("alice", cutoff))
      .publicCommits,
    0,
  );
});
test("busy windows split at midnight and reconcile against the original total", async () => {
  let calls = 0;
  const client = historyClient((from, to) => {
    calls++;
    if (calls === 1) {
      const repo = group("a", 100);
      repo.contributions.pageInfo.hasNextPage = true;
      return { ...collection(repo), totalCommitContributions: 101 };
    }
    return collection(group("a", calls === 2 ? 51 : 50));
  }, "2024-01-01T00:00:00Z");
  assert.equal(
    (await client.collectCommits("alice", Date.parse("2024-12-31T23:59:59Z")))
      .publicCommits,
    101,
  );
  assert.equal(calls, 3);
});

test("partial contribution pages must reconcile to additional commits", async () => {
  let calls = 0;
  const client = historyClient(() => {
    if (++calls === 1) {
      const repo = group("a", 100);
      repo.contributions.pageInfo.hasNextPage = true;
      return collection(repo);
    }
    return collection(group("a", 50));
  }, "2024-01-01T00:00:00Z");
  await assert.rejects(
    client.collectCommits("alice", Date.parse("2024-12-31T23:59:59Z")),
    /Incomplete/,
  );
  assert.equal(calls, 3);
});

test("a profile repository alone cannot earn the README badge", async () => {
  for (const [file, expected] of [
    [
      {
        type: "file",
        path: "README.md",
        size: 4,
        content: "private-test-string",
      },
      true,
    ],
    [{ type: "file", path: "README.md", size: 0 }, false],
    [{ type: "file", path: "docs/README.md", size: 1 }, false],
    [404, false],
    [503, null],
  ]) {
    const client = publicDataClient("fixture", async (url) => {
      if (url.pathname === "/users/Alice/repos")
        return Response.json([
          repository(1, "Alice", 0, { owner: { login: "alice", id: 42 } }),
        ]);
      if (url.pathname.endsWith("/languages")) return Response.json({});
      assert.equal(url.pathname, "/repos/alice/alice/contents/README.md");
      return typeof file === "number"
        ? new Response(null, { status: file })
        : Response.json(file);
    });
    const result = await client.collectRepositories("Alice", 42);
    assert.equal(result.hasProfile, true);
    assert.equal(result.hasReadme, expected);
    assert.ok(!JSON.stringify(result).includes("private-test-string"));
  }
});

test("leap day split preserves the single second before midnight and every repo", async () => {
  const from = "2024-02-29T23:59:59Z",
    mid = "2024-03-01T00:00:00Z",
    to = "2024-03-01T00:02:00Z";
  const rows = Array.from({ length: 101 }, (_, i) =>
    group("repo-" + i, 1, i === 100 ? "PRIVATE" : "PUBLIC"),
  );
  const windows = [];
  const client = historyClient((start, end) => {
    windows.push([start, end]);
    if (start === from && end === to)
      return {
        ...collection(...rows),
        commitContributionsByRepository: rows.slice(0, 100),
      };
    return start === from ? collection(rows[0]) : collection(...rows.slice(1));
  }, from);
  const result = await client.collectCommits("alice", Date.parse(to) + 999);
  assert.deepEqual(windows, [
    [from, to],
    [from, from],
    [mid, to],
  ]);
  assert.deepEqual(result, {
    created: Date.parse(from),
    asOf: to,
    publicCommits: 100,
    years: [{ year: 2024, commits: 100 }],
  });
});

test("reject an unsplittable day or conflicting child coverage even when the overall count matches", async () => {
  const from = "2024-01-01T00:00:00Z",
    end = "2024-01-02T00:00:00Z";
  const busy = group("a", 3);
  busy.contributions.pageInfo.hasNextPage = true;
  for (const child of [
    group("b", 2),
    group("a", 2, "PRIVATE"),
    group("a", 1),
  ]) {
    const client = historyClient((start, stop) => {
      if (start === from && stop === end) return collection(busy);
      return collection(start === from ? group("a", 1) : child);
    }, from);
    await assert.rejects(
      client.collectCommits("alice", Date.parse(end)),
      /Incomplete/,
    );
  }
  let calls = 0;
  const client = historyClient(() => {
    calls++;
    return collection(busy);
  }, from);
  await assert.rejects(
    client.collectCommits("alice", Date.parse(end) - 1000),
    /Incomplete/,
  );
  assert.equal(calls, 1);
});

test("whole leap year and leading and trailing one-second windows are contiguous", async () => {
  const windows = [];
  const first = "2023-12-31T23:59:59Z",
    last = "2025-01-01T00:00:00Z";
  const result = await historyClient((start, end) => {
    windows.push([start, end]);
    return collection(group("public", 1));
  }, first).collectCommits("alice", Date.parse(last));
  assert.deepEqual(windows, [
    [first, first],
    ["2024-01-01T00:00:00Z", "2024-12-31T23:59:59Z"],
    [last, last],
  ]);
  assert.equal(result.publicCommits, 3);
});

test("matching totals cannot hide counts shifting between public and private groups", async () => {
  let calls = 0;
  const client = historyClient(() => {
    if (++calls === 1) {
      const busy = group("public", 1);
      busy.contributions.pageInfo.hasNextPage = true;
      return {
        ...collection(busy, group("private", 3, "PRIVATE")),
        totalCommitContributions: 6,
      };
    }
    return collection(group("public", 2), group("private", 1, "PRIVATE"));
  }, "2024-01-01T00:00:00Z");
  await assert.rejects(
    client.collectCommits("alice", Date.parse("2024-01-02T00:00:00Z")),
    /Incomplete/,
  );
  assert.equal(calls, 3);
});
