// Fetches live GitHub metrics into profile/data/github.json.
// Uses GraphQL when GITHUB_TOKEN is available (GitHub Actions);
// falls back to public REST + contributions endpoints when run locally.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const { username } = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const UA = { 'user-agent': 'nakunaruzeno-profile-cards' };

async function fetchViaGraphQL() {
  async function gql(query, variables) {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { authorization: `bearer ${token}`, ...UA },
      body: JSON.stringify({ query, variables }),
    });
    const body = await res.json();
    if (!res.ok || body.errors) {
      throw new Error(`GitHub GraphQL ${res.status}: ${JSON.stringify(body.errors ?? body.message)}`);
    }
    return body.data;
  }

  const { user } = await gql(
    `query($login: String!) {
      user(login: $login) {
        createdAt
        followers { totalCount }
        pullRequests { totalCount }
        issues { totalCount }
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks { contributionDays { date contributionCount contributionLevel } }
          }
        }
      }
    }`,
    { login: username },
  );

  let repos = 0;
  let stars = 0;
  const languages = {};
  const repoStars = {};

  for (let cursor = null, more = true; more; ) {
    const data = await gql(
      `query($login: String!, $cursor: String) {
        user(login: $login) {
          repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
            totalCount
            pageInfo { hasNextPage endCursor }
            nodes {
              name
              stargazerCount
              languages(first: 20) { edges { size node { name } } }
            }
          }
        }
      }`,
      { login: username, cursor },
    );
    const page = data.user.repositories;
    repos = page.totalCount;
    for (const repo of page.nodes) {
      stars += repo.stargazerCount;
      repoStars[repo.name] = repo.stargazerCount;
      for (const { size, node } of repo.languages.edges) {
        languages[node.name] = (languages[node.name] ?? 0) + size;
      }
    }
    more = page.pageInfo.hasNextPage;
    cursor = page.pageInfo.endCursor;
  }

  let commits = 0;
  const now = new Date();
  for (let year = new Date(user.createdAt).getUTCFullYear(); year <= now.getUTCFullYear(); year++) {
    const data = await gql(
      `query($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          contributionsCollection(from: $from, to: $to) {
            totalCommitContributions
            restrictedContributionsCount
          }
        }
      }`,
      { login: username, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` },
    );
    const cc = data.user.contributionsCollection;
    commits += cc.totalCommitContributions + cc.restrictedContributionsCount;
  }

  const calendar = user.contributionsCollection.contributionCalendar;
  return {
    stats: {
      commits,
      pullRequests: user.pullRequests.totalCount,
      issues: user.issues.totalCount,
      stars,
      repos,
      followers: user.followers.totalCount,
    },
    repoStars,
    languages,
    total: calendar.totalContributions,
    weeks: calendar.weeks.map((w) =>
      w.contributionDays.map((d) => ({
        date: d.date,
        count: d.contributionCount,
        level: ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'].indexOf(d.contributionLevel),
      })),
    ),
  };
}

async function fetchViaPublicFallback() {
  const userRes = await fetch(`https://api.github.com/users/${username}`, { headers: UA });
  const user = await userRes.json();

  const reposRes = await fetch(`https://api.github.com/users/${username}/repos?per_page=100`, { headers: UA });
  const reposList = await reposRes.json();
  const ownRepos = Array.isArray(reposList) ? reposList.filter((r) => !r.fork) : [];

  let stars = 0;
  const languages = {};
  const repoStars = {};

  for (const r of ownRepos) {
    stars += r.stargazers_count || 0;
    repoStars[r.name] = r.stargazers_count || 0;
    if (r.languages_url) {
      const lRes = await fetch(r.languages_url, { headers: UA });
      if (lRes.ok) {
        const lObj = await lRes.json();
        for (const [lang, bytes] of Object.entries(lObj)) {
          languages[lang] = (languages[lang] ?? 0) + bytes;
        }
      }
    }
  }

  // Parse public contributions calendar HTML
  const contribRes = await fetch(`https://github.com/users/${username}/contributions`, { headers: UA });
  const html = await contribRes.text();
  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const total = totalMatch ? parseInt(totalMatch[1].replace(/,/g, ''), 10) : 0;

  // Extract dates + levels + tooltip counts
  const tooltipCounts = new Map();
  for (const m of html.matchAll(/for="([^"]+)"[^>]*>([^<]+)</g)) {
    const id = m[1];
    const text = m[2].trim();
    const numMatch = text.match(/^(\d+)\s+contribution/i);
    tooltipCounts.set(id, numMatch ? parseInt(numMatch[1], 10) : 0);
  }

  const days = [];
  for (const m of html.matchAll(/<td[^>]*>/g)) {
    const tag = m[0];
    const dateM = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
    const levelM = tag.match(/data-level="(\d)"/);
    if (!dateM || !levelM) continue;
    const idM = tag.match(/id="([^"]+)"/);
    const level = parseInt(levelM[1], 10);
    const count = (idM && tooltipCounts.has(idM[1])) ? tooltipCounts.get(idM[1]) : level > 0 ? level : 0;
    days.push({ date: dateM[1], count, level });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  // Group sorted days into Sunday-aligned weeks
  const weeks = [];
  let currentWeek = [];
  for (const d of days) {
    const dow = new Date(`${d.date}T00:00:00Z`).getUTCDay();
    if (dow === 0 && currentWeek.length) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
    currentWeek.push(d);
  }
  if (currentWeek.length) weeks.push(currentWeek);

  // Pull PR & issue counts via public search API
  let pullRequests = 0;
  let issues = 0;
  try {
    const prRes = await fetch(`https://api.github.com/search/issues?q=author:${username}+type:pr`, { headers: UA });
    if (prRes.ok) pullRequests = (await prRes.json()).total_count || 0;
    const issRes = await fetch(`https://api.github.com/search/issues?q=author:${username}+type:issue`, { headers: UA });
    if (issRes.ok) issues = (await issRes.json()).total_count || 0;
  } catch {
    // ignore rate limits
  }

  return {
    stats: {
      commits: total,
      pullRequests,
      issues,
      stars,
      repos: ownRepos.length,
      followers: user.followers || 0,
    },
    repoStars,
    languages,
    total,
    weeks,
  };
}

const out = token ? await fetchViaGraphQL() : await fetchViaPublicFallback();
const dir = new URL('./data/', import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL('github.json', dir), JSON.stringify(out, null, 2));
console.log(
  `Saved live data (${token ? 'GraphQL' : 'public fallback'}): ${out.stats.commits} commits/contribs, ${out.stats.repos} repos, ${out.stats.stars} stars, ${out.total} yearly contributions.`,
);
