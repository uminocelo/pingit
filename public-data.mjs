import { readFileSync } from "node:fs";
import {
  createEvaluator,
  createLanguageRanker,
} from "./evolution/progression.mjs";

export const catalog = JSON.parse(
  readFileSync(new URL("./evolution/languages.json", import.meta.url), "utf8"),
);
const rankLanguages = createLanguageRanker(catalog);
export const evaluate = createEvaluator(catalog, rankLanguages);
export const languageCount = catalog.languages.length;

const linguist = JSON.parse(
  readFileSync(new URL("./evolution/linguist.json", import.meta.url), "utf8"),
);
const programming = new Map(
  linguist.programming.map((name) => [name.toLowerCase(), name]),
);

const commitQuery = `query Commits($id:ID!,$from:DateTime!,$to:DateTime!){
  node(id:$id){... on User{
    contributionsCollection(from:$from,to:$to){
      startedAt endedAt totalCommitContributions totalRepositoriesWithContributedCommits
      commitContributionsByRepository(maxRepositories:100){
        repository{id visibility}
        contributions(first:100){pageInfo{hasNextPage} nodes{commitCount}}
      }
    }
  }}
}`;

// Keep the deployment credential separate from browser login and OAuth exchanges.
// Only expose specific public operations. Never accept an arbitrary URL.
export function publicDataClient(token, request = fetch) {
  const credential = token?.trim();
  // Unverified previews stop at a fifth of GitHub's allowance, leaving the
  // rest for verified players. REST and GraphQL have separate allowances.
  const quota = new Map();
  function reserve(expectedId, resource) {
    const seen = quota.get(resource);
    if (
      !expectedId &&
      seen &&
      seen.remaining < seen.limit / 5 &&
      seen.reset * 1000 > Date.now()
    )
      throw Object.assign(Error("GitHub allowance reserved"), {
        reserved: true,
        resetAt: seen.reset,
      });
  }
  async function get(url, options) {
    const response = await request(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: "application/vnd.github+json",
        ...(options ? { "Content-Type": "application/json" } : {}),
        Authorization: "Bearer " + credential,
        "User-Agent": "Pingit-public-data",
      },
    });
    const [limit, remaining, reset] = ["limit", "remaining", "reset"].map(
      (name) => Number(response.headers.get("x-ratelimit-" + name) ?? NaN),
    );
    if ([limit, remaining, reset].every(Number.isFinite))
      quota.set(url.pathname === "/graphql" ? "graphql" : "core", {
        limit,
        remaining,
        reset,
      });
    const body = response.ok ? await response.json() : null;
    const limited = body?.errors?.some(
      (e) => e.type === "RATE_LIMITED" || e.extensions?.code === "RATE_LIMITED",
    );
    if (!response.ok || limited)
      throw Object.assign(Error("GitHub public data unavailable"), {
        status: limited ? 429 : response.status,
        retryAfter: response.headers.get("retry-after"),
        resetAt:
          response.headers.get("x-ratelimit-remaining") === "0"
            ? response.headers.get("x-ratelimit-reset")
            : null,
      });
    return body;
  }
  async function repositoryPage(login, page = 1, expectedId = null) {
    if (!credential) throw Error("GitHub data sync unavailable");
    if (
      typeof login !== "string" ||
      !/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(login) ||
      !Number.isSafeInteger(page) ||
      page < 1
    )
      throw RangeError("Invalid public repository query");
    const url = new URL("https://api.github.com/users/" + login + "/repos");
    url.search = new URLSearchParams({
      type: "owner",
      sort: "full_name",
      direction: "asc",
      per_page: 100,
      page,
    });
    const rows = await get(url);
    if (!Array.isArray(rows)) throw Error("Unexpected repository response");
    if (expectedId && rows.some((row) => row?.owner?.id !== expectedId))
      throw Error("Account changed during sync");
    // Use the original page size for pagination, even when records are dropped.
    const repositories = rows
      .filter(
        (row) =>
          row?.private === false &&
          row.visibility === "public" &&
          typeof row.owner?.login === "string" &&
          row.owner.login.toLowerCase() === login.toLowerCase(),
      )
      .map((row) => {
        if (
          !Number.isSafeInteger(row.id) ||
          typeof row.name !== "string" ||
          !/^[a-z0-9_.-]+$/i.test(row.name) ||
          row.name === "." ||
          row.name === ".." ||
          typeof row.fork !== "boolean" ||
          !Number.isSafeInteger(row.stargazers_count) ||
          row.stargazers_count < 0
        )
          throw Error("Incomplete public repository");
        return {
          id: row.id,
          name: row.name,
          fork: row.fork,
          stars: row.stargazers_count,
          ...(Number.isFinite(Date.parse(row.pushed_at))
            ? { pushedAt: Date.parse(row.pushed_at) }
            : {}),
        };
      });
    return { repositories, nextPage: rows.length === 100 ? page + 1 : null };
  }

  async function collectRepositories(login, expectedId = null, cache = null) {
    if (typeof login !== "string" || !login)
      throw Error("Provide a GitHub username");
    const owner = login.toLowerCase();
    const originals = new Map();
    const totals = new Map();
    const lastUsed = new Map();
    let stars = 0,
      hasPages = false,
      hasProfile = false;
    let page = 1;
    while (page !== null) {
      reserve(expectedId, "core");
      const { repositories, nextPage } = await repositoryPage(
        login,
        page,
        expectedId,
      );
      for (const repo of repositories) {
        if (repo.fork || originals.has(repo.id)) continue;
        originals.set(repo.id, repo);
        stars += repo.stars;
        const name = repo.name.toLowerCase();
        hasPages ||= name === owner + ".github.io";
        hasProfile ||= name === owner;
      }
      page = nextPage;
    }
    // The listing is complete, so anything missing from it is no longer public.
    cache?.keep([...originals.keys()]);
    for (const repo of originals.values()) {
      let languages = repo.pushedAt && cache?.get(repo.id, repo.pushedAt);
      if (!languages) {
        reserve(expectedId, "core");
        // Only follow names validated on the owner's public listing. A failed
        // language lookup invalidates this collection instead of losing XP.
        const usage = await get(
          new URL(
            "https://api.github.com/repos/" +
              login +
              "/" +
              repo.name +
              "/languages",
          ),
        );
        if (!usage || typeof usage !== "object" || Array.isArray(usage))
          throw Error("Unexpected languages response");
        languages = {};
        for (const [label, bytes] of Object.entries(usage)) {
          if (!Number.isSafeInteger(bytes) || bytes < 0)
            throw Error("Invalid language bytes");
          const canonical = programming.get(label.toLowerCase());
          if (!canonical || !bytes) continue;
          languages[canonical] = (languages[canonical] || 0) + bytes;
        }
        if (repo.pushedAt) cache?.set(repo.id, repo.pushedAt, languages);
      }
      for (const [label, bytes] of Object.entries(languages)) {
        const total = (totals.get(label) || 0) + bytes;
        if (!Number.isSafeInteger(total))
          throw Error("Language total out of range");
        totals.set(label, total);
        // The last push is the closest public date for a language's use.
        if (repo.pushedAt) {
          const [{ name }] = rankLanguages({ [label]: 1 });
          lastUsed.set(name, Math.max(lastUsed.get(name) ?? 0, repo.pushedAt));
        }
      }
    }
    // Profile-repository XP is independent of the optional README badge.
    let hasReadme = false;
    if (hasProfile && expectedId) {
      try {
        const file = await get(
          new URL(
            "https://api.github.com/repos/" +
              owner +
              "/" +
              owner +
              "/contents/README.md",
          ),
        );
        hasReadme =
          file?.type === "file" && file.path === "README.md" && file.size > 0;
      } catch (error) {
        if (error.status === 429 || error.resetAt || error.retryAfter)
          throw error;
        // Missing or unavailable metadata must never qualify as evidence.
        hasReadme = error.status === 404 ? false : null;
      }
    }
    const languageBytes = Object.fromEntries(totals);
    const languages = rankLanguages(languageBytes).map((language) =>
      lastUsed.has(language.name)
        ? { ...language, usedAt: lastUsed.get(language.name) }
        : language,
    );
    return {
      repositories: originals.size,
      stars,
      hasPages,
      hasProfile,
      ...(expectedId ? { hasReadme } : {}),
      languageBytes,
      languages,
    };
  }
  async function graphql(query, variables) {
    if (!credential) throw Error("GitHub data sync unavailable");
    const result = await get(new URL("https://api.github.com/graphql"), {
      method: "POST",
      body: JSON.stringify({ query, variables }),
    });
    if (result.errors?.length || !result.data)
      throw Error("Incomplete GitHub contribution response");
    return result.data;
  }

  async function collectCommits(login, now = Date.now(), expectedId = null) {
    if (
      typeof login !== "string" ||
      !/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(login)
    )
      throw Error("Invalid GitHub username");
    reserve(expectedId, "graphql");
    const { user } = await graphql(
      "query Account($login:String!){user(login:$login){id databaseId createdAt}}",
      { login },
    );
    const created = Date.parse(user?.createdAt);
    const end = Math.floor(now / 1000) * 1000;
    if (
      !user?.id ||
      (expectedId && user.databaseId !== expectedId) ||
      !Number.isFinite(created) ||
      created % 1000 !== 0 ||
      !Number.isFinite(end) ||
      created > end
    )
      throw Error("Invalid GitHub account history");
    const iso = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");
    const check = (value) => {
      if (!value) throw Error("Incomplete GitHub commit coverage");
    };
    async function windowCounts(start, stop) {
      reserve(expectedId, "graphql");
      const { node } = await graphql(commitQuery, {
        id: user.id,
        from: iso(start),
        to: iso(stop),
      });
      const c = node?.contributionsCollection;
      check(
        c &&
          Date.parse(c.startedAt) === start &&
          Date.parse(c.endedAt) === stop,
      );
      const groups = c.commitContributionsByRepository;
      const total = c.totalCommitContributions;
      const size = c.totalRepositoriesWithContributedCommits;
      check(
        Number.isSafeInteger(total) &&
          total >= 0 &&
          Number.isSafeInteger(size) &&
          size >= 0 &&
          Array.isArray(groups),
      );
      // Retain repository identities only while reconciling this year's
      // subwindows. A matching total alone can hide missing or swapped repos.
      check(groups.length === Math.min(size, 100));
      const repos = new Map();
      let counted = 0,
        publicCount = 0,
        truncated = size > 100;
      for (const group of groups) {
        const repo = group?.repository,
          days = group?.contributions;
        check(
          typeof repo?.id === "string" &&
            repo.id &&
            !repos.has(repo.id) &&
            ["PUBLIC", "PRIVATE", "INTERNAL"].includes(repo.visibility) &&
            typeof days?.pageInfo?.hasNextPage === "boolean" &&
            Array.isArray(days.nodes) &&
            days.nodes.length,
        );
        const record = {
          visibility: repo.visibility,
          count: 0,
          partial: days.pageInfo.hasNextPage,
        };
        repos.set(repo.id, record);
        truncated ||= days.pageInfo.hasNextPage;
        for (const item of days.nodes) {
          check(
            Number.isSafeInteger(item?.commitCount) && item.commitCount > 0,
          );
          record.count += item.commitCount;
          counted += item.commitCount;
          if (repo.visibility === "PUBLIC") publicCount += item.commitCount;
        }
      }
      if (!truncated) {
        check(counted === total);
        return { total, publicCount, repos };
      }
      // Inclusive, second-resolution bounds. Choose a UTC midnight inside
      // the interval even when the first and last calendar days are partial.
      const day = 86400000;
      const firstDay = Math.floor(start / day),
        lastDay = Math.floor(stop / day);
      check(firstDay < lastDay);
      const mid = Math.ceil((firstDay + lastDay) / 2) * day;
      const left = await windowCounts(start, mid - 1000);
      const right = await windowCounts(mid, stop);
      check(left.total + right.total === total);
      for (const [id, record] of right.repos) {
        const earlier = left.repos.get(id);
        if (!earlier) left.repos.set(id, record);
        else {
          check(earlier.visibility === record.visibility);
          earlier.count += record.count;
        }
      }
      check(left.repos.size === size);
      for (const [id, record] of repos) {
        const combined = left.repos.get(id);
        check(combined?.visibility === record.visibility);
        check(
          record.partial
            ? combined.count > record.count
            : combined.count === record.count,
        );
      }
      return {
        total,
        publicCount: left.publicCount + right.publicCount,
        repos: left.repos,
      };
    }
    const years = [];
    for (let start = created; start <= end;) {
      const year = new Date(start).getUTCFullYear();
      const stop = Math.min(end, Date.UTC(year + 1, 0, 1) - 1000);
      const { publicCount } = await windowCounts(start, stop);
      years.push({ year, commits: publicCount });
      start = stop + 1000;
    }
    return {
      publicCommits: years.reduce((n, y) => n + y.commits, 0),
      years,
      created,
      asOf: iso(end),
    };
  }

  return {
    collectCommits,
    configured: Boolean(credential),
    repositoryPage,
    collectRepositories,
  };
}

// Operator preview only. Do not infer lifetime commits or award partial XP.
if (import.meta.main) {
  try {
    const client = publicDataClient(process.env.GITHUB_DATA_TOKEN);
    const login = process.argv[2];
    const history = await client.collectCommits(login);
    const snapshot = {
      ...history,
      ...(await client.collectRepositories(login)),
    };
    const { xp, total, stage, remaining } = evaluate(snapshot);
    const languages = snapshot.languages.map(({ name, bytes, share }) => ({
      name,
      bytes,
      share,
    }));
    console.log(
      JSON.stringify(
        { ...snapshot, languages, xp, total, stage, remaining },
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(
      "Public repository preview failed:",
      error.status || error.message,
    );
    process.exitCode = 1;
  }
}
