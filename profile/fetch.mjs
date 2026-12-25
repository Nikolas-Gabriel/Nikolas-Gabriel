import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('GITHUB_TOKEN is missing. Skipping GitHub data fetch.');
  process.exit(0);
}

async function graphql(query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'user-agent': 'profile-cards'
    },
    body: JSON.stringify({ query, variables })
  });
  if (!response.ok) throw new Error(`GitHub GraphQL returned HTTP ${response.status}`);
  const result = await response.json();
  if (result.errors) throw new Error(result.errors.map(error => error.message).join('; '));
  return result.data;
}

const query = `query Profile($login: String!, $cursor: String) {
  user(login: $login) {
    followers { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        stargazerCount
        languages(first: 100, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
      }
    }
  }
}`;

const repositories = [];
let cursor = null;
let user;
do {
  const result = await graphql(query, { login: config.username, cursor });
  user = result.user;
  if (!user) throw new Error('GitHub user was not found.');
  repositories.push(...user.repositories.nodes);
  cursor = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
} while (cursor);

const languages = {};
let stars = 0;
for (const repository of repositories) {
  stars += repository.stargazerCount;
  for (const edge of repository.languages.edges) {
    languages[edge.node.name] = (languages[edge.node.name] ?? 0) + edge.size;
  }
}

const contributions = user.contributionsCollection;
const data = {
  fetchedAt: new Date().toISOString(),
  username: config.username,
  commits: contributions.totalCommitContributions,
  pullRequests: contributions.totalPullRequestContributions,
  issues: contributions.totalIssueContributions,
  totalContributions: contributions.contributionCalendar.totalContributions,
  days: contributions.contributionCalendar.weeks.flatMap(week => week.contributionDays),
  repos: repositories.length,
  stars,
  followers: user.followers.totalCount,
  languages
};
const directory = new URL('./data/', import.meta.url);
await mkdir(directory, { recursive: true });
const temporary = new URL('./data/github.json.tmp', import.meta.url);
const destination = new URL('./data/github.json', import.meta.url);
await writeFile(temporary, JSON.stringify(data, null, 2) + '\n');
await rename(temporary, destination);
console.log(`Saved GitHub data to ${fileURLToPath(destination)}`);
