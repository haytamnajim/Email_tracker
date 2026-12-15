import { readFileSync, writeFileSync } from "node:fs";

// Read config
const config = JSON.parse(readFileSync("profile/config.json", "utf8"));

// GitHub GraphQL query for comprehensive data
const QUERY = `
  query($login: String!) {
    user(login: $login) {
      contributionCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              contributionCount
              date
            }
            firstDay
          }
        }
        totalCommits
        totalPullRequests
        totalIssues
        totalStars
        totalRepos
        pullRequestEvents(first: 0) {
          totalCount
        }
        issueCommentEvents(first: 0) {
          totalCount
        }
        starredReversed(first: 100) {
          nodes {
            name
            description
            primaryLanguage {
              name
            }
            url
          }
        }
        repositories(first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
          nodes {
            name
            description
            primaryLanguage {
              name
            }
            url
            updatedAt
            pushEvents(first: 0) { totalCount }
            pullRequestEvents(first: 0) { totalCount }
            issueEvents(first: 0) { totalCount }
          }
        }
        followers {
          totalCount
        }
        following {
          totalCount
        }
      }
      name
      bio
      location
      diskUsage
      createdAt
    }
  }
`;

// Simple fallback sample data when no token
const SAMPLE_DATA = {
  contributionCalendar: {
    totalContributions: 127,
    weeks: [
      { firstDay: "2024-01-01", contributionDays: [
        { contributionCount: 3, date: "2024-12-16" }, { contributionCount: 0, date: "2024-12-15" },
        { contributionCount: 1, date: "2024-12-14" }, { contributionCount: 0, date: "2024-12-13" },
        { contributionCount: 2, date: "2024-12-12" }, { contributionCount: 0, date: "2024-12-11" },
        { contributionCount: 0, date: "2024-12-10" }
      ] },
      // ... more weeks simplified
    ]
  },
  totalCommits: 842,
  totalPullRequests: 23,
  totalIssues: 15,
  totalStars: 18,
  totalRepos: 22,
  repositories: [
    { name: "Email-Tacker", description: "Track email opens", primaryLanguage: { name: "TypeScript" }, updatedAt: "2024-12-01" },
    { name: "GitHub Profile Builder", description: "Animated SVG profile", primaryLanguage: { name: "JavaScript" }, updatedAt: "2024-11-15" }
  ],
  followers: { totalCount: 3 },
  name: "Haitam Najim",
  bio: "Full-Stack Developer & AI Workflow Automation Builder",
  location: "Casablanca, Morocco",
  diskUsage: null,
  createdAt: "2023-12-30T20:45:29Z"
};

// Read GitHub token if available
let token = "";
try {
  const tokenContent = readFileSync(".env", "utf8").trim();
  if (tokenContent) token = tokenContent;
} catch (e) {
  // No .env file, that's fine
}

// If no token, use sample data and print message
if (!token) {
  console.log("No GITHUB_TOKEN found. Using sample data. Set GITHUB_TOKEN in .env for real data.");
  writeFileSync("profile/data/github.json", JSON.stringify({ ...SAMPLE_DATA, sample: true }, null, 2), "utf8");
  process.exit(0);
}

// Otherwise, fetch from GitHub API
async function fetchData() {
  const url = "https://api.github.com/graphql";
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { login: config.username }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error("GitHub API error:", response.status, errText);
    // Fallback to sample data
    writeFileSync("profile/data/github.json", JSON.stringify({ ...SAMPLE_DATA, sample: true, error: response.status }, null, 2), "utf8");
    return;
  }

  const result = await response.json();
  
  if (result.errors) {
    console.error("GraphQL errors:", result.errors);
    writeFileSync("profile/data/github.json", JSON.stringify({ ...SAMPLE_DATA, sample: true, graphql: result.errors }, null, 2), "utf8");
    return;
  }

  const data = result.data.user;
  if (!data) {
    console.error("No user data found");
    writeFileSync("profile/data/github.json", JSON.stringify({ ...SAMPLE_DATA, sample: true }, null, 2), "utf8");
    return;
  }

  writeFileSync("profile/data/github.json", JSON.stringify(data, null, 2), "utf8");
  console.log("GitHub data fetched successfully.");
}

fetchData().catch(err => {
  console.error("Fetch failed:", err);
  writeFileSync("profile/data/github.json", JSON.stringify({ ...SAMPLE_DATA, sample: true, error: err.message }, null, 2), "utf8");
});
