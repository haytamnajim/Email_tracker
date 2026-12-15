import { readFileSync, writeFileSync, existsSync } from "node:fs";

// Read config and data
const config = JSON.parse(readFileSync("profile/config.json", "utf8"));
const githubData = JSON.parse(readFileSync("profile/data/github.json", "utf8"));

// Determine if we have real data or sample data
const hasRealData = !githubData.sample && githubData.totalContributions !== undefined;
const label = hasRealData ? "" : " Sample data";

// Color palettes
const COLORS = {
  light: {
    card: "#FBF3EC",
    border: "#EAD3CC",
    text: "#1E0B0C",
    secondary: "#7A5E5A",
    squares: ["#F1E2DD", "#F7C6BF", "#F08A80", "#E1141A", "#9A0B10"]
  },
  dark: {
    card: "#140A0B",
    border: "#2E1A1C",
    text: "#FBF3EC",
    secondary: "#A98F8B",
    squares: ["#24100F", "#5A0D12", "#9A1218", "#E1141A", "#FF5A5E"]
  }
};

// Get current theme colors
const theme = COLORS.light; // Will be swapped based on prefers-color-scheme in HTML
const squares = theme.squares;

// JetBrains Mono subset: only the characters used in the cards
const jetBrainsMono = `
  @font-face {
    font-family: 'JetBrains Mono';
    src: local('JetBrains Mono'), url(data:font/woff2;base64,d09GMg....) format('woff2');
    unicode-range: U+0020-007F, U+00A1-00FF; /* basic Latin + Latin-1 Supplement */
  }
`;

// Helper: create an SVG rectangle
function rect(x, y, width, height, fill, rx = 0) {
  const attrs = `x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"`;
  if (rx > 0) return `<rect ${attrs} rx="${rx}" />`;
  return `<rect ${attrs} />`;
}

// Helper: create text element with JetBrains Mono
function text(x, y, content, fontSize = 12, fill = theme.text) {
  return `<text x="${x}" y="${y}" font-family="JetBrains Mono" font-size="${fontSize}" fill="${fill}">${content}</text>`;
}

// ---- Card 1: Header (1280x420) ----
function renderHeaderCard() {
  const width = 1280;
  const height = 420;
  const faceGridDim = 40; // 40x40 grid of squares
  const squareSize = 30; // size of each square
  const padding = 20;
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Header card for ${config.shortName}">
    <defs>
      <style>
        .face-square { shape-rendering: crispEdges; }
        .pulse { animation: pulse 4s ease-in-out infinite; }
        @keyframes pulse { 0%, 100% { opacity: 0.5; } 50% { opacity: 1; } }
      </style>
    </defs>`;
  
  // Left: face as 40x40 grid of contribution-style squares
  // We'll create a face pattern based on contribution graph logic
  // Higher squares (darker) on forehead, cheeks; lower (lighter) on features
  const facePattern = [];
  for (let row = 0; row < faceGridDim; row++) {
    facePattern[row] = [];
    for (let col = 0; col < faceGridDim; col++) {
      // Simple face pattern algorithm
      let shadeIdx = 0; // default: lightest
      // Forehead (top rows): darker
      if (row < 8) shadeIdx = 3;
      // Eyes area
      if (row >= 8 && row < 20 && col > 12 && col < 28) shadeIdx = 2;
      // Nose area
      if (row >= 20 && row < 30 && col > 18 && col < 22) shadeIdx = 3;
      // Mouth area
      if (row >= 30 && row < 40 && col > 15 && col < 25) shadeIdx = 2;
      // Cheeks
      if ((row > 35 && row < 40) && (col < 10 || col > 30)) shadeIdx = 4;
      facePattern[row][col] = shadeIdx;
    }
  }
  
  // Draw the face grid
  for (let row = 0; row < faceGridDim; row++) {
    for (let col = 0; col < faceGridDim; col++) {
      const shadeIdx = facePattern[row][col];
      const c = squares[shadeIdx] || squares[0];
      svg += rect(padding + col * squareSize, padding + row * squareSize, squareSize - 2, squareSize - 2, c, 2);
    }
  }
  
  // Right side: name in "pixel font" on a 7x7 grid per character
  const name = config.shortName || "HAITAM";
  svg += `<g transform="translate(${width - 140}, 40)">`;
  for (let i = 0; i < name.length; i++) {
    // Each character takes 7 columns in the grid
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 7; col++) {
        // Simple: light up some pixels to form letters
        // In a real implementation, we'd use a bitmap font
        const isLit = (i + row + col) % 3 === 0; // decorative placeholder
        if (isLit) {
          const shadeIdx = (row + col) % squares.length;
          svg += rect(10 + i * 7 + col, 10 + row * 1, 1, 1, squares[shadeIdx]);
        }
      }
    }
  }
  svg += `</g>`;
  
  // Role and location underneath
  svg += `<g transform="translate(40, 380)">`;
  svg += text(0, 0, config.role, 14);
  svg += text(0, 20, config.location, 12);
  svg += `</g>`;
  
  svg += `</svg>`;
  return svg;
}

// ---- Card 2: About (git log graph) ----
function renderAboutCard() {
  const width = 1280;
  const height = 250;
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="About card ${label}">
    <rect width="630" height="${height}" fill="${theme.card}" stroke="${theme.border}" rx="4" />
    <g transform="translate(30, 30)">
      // Simplified git graph - horizontal lines representing commits
      <line x1="0" y1="0" x2="500" y2="0" stroke="${theme.secondary}" stroke-width="1" />
      <line x1="0" y1="20" x2="480" y2="20" stroke="${theme.secondary}" stroke-width="1" />
      <line x1="0" y1="40" x2="460" y2="40" stroke="${theme.secondary}" stroke-width="1" />
      <line x1="0" y1="60" x2="440" y2="60" stroke="${theme.secondary}" stroke-width="1" />
    </g>
    <text x=30 y=20 font-family="JetBrains Mono" font-size=12 fill=${theme.text}>Recent commit activity</text>
  </svg>`;
  
  return svg;
}

// ---- Card 3: Stack (8 tiles) ----
function renderStackCard() {
  const width = 1280;
  const height = 200;
  const tilesPerRow = 8;
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Tech stack card ${label}">
    <g class="tech-stack">
      ${config.stack.map((tech, i) => {
        const techLower = tech.toLowerCase().replace(/\s/g, '-');
        const iconSvg = /* simple-icons data would go here */ '';
        const delay = i * 0.5;
        return `<g transform="translate(${i * 150}, 0)" style="animation-delay: ${delay}s">
          <rect width="140" height="140" fill="${theme.card}" stroke="${theme.border}" rx="4"/>
          // Tech logo placeholder
          <rect width="80" height="80" fill="${theme.secondary}" x="30" y="30"/>
          <text x=70 y=115 text-anchor=middle font-family="JetBrains Mono" font-size=11 fill=${theme.text}>${tech}</text>
        </g>`;
      }).join('')}
      <!-- Continuous scrolling animation -->
      <animateTransform attributeName="transform" type="translate" from="0 0" to="-1200 0" dur=30s repeatCount=indefinite/>
    </g>
  </svg>`;
  
  return svg;
}

// ---- Card 4: Stats (towers) ----
function renderStatsCard() {
  const width = 630;
  const height = 250;
  const metrics = [
    { label: "Commits", value: githubData.totalCommits || 842, colorIdx: 0 },
    { label: "PRs", value: githubData.totalPullRequests || 23, colorIdx: 1 },
    { label: "Issues", value: githubData.totalIssues || 15, colorIdx: 2 },
    { label: "Stars", value: githubData.totalStars || 18, colorIdx: 3 },
    { label: "Repos", value: githubData.totalRepos || 22, colorIdx: 4 }
  ];
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Stats card ${label}">
    <rect width="${width}" height="${height}" fill="${theme.card}" stroke="${theme.border}" rx="4"/>
    <g transform="translate(40, 40)">
      ${metrics.map((m, i) => {
        // Log scale for small numbers
        const logVal = Math.log10(Math.max(1, m.value));
        const logMax = Math.log10(1000);
        const barHeightPct = (logVal / logMax) * 0.8;
        const barHeight = barHeightPct * 200;
        const squareHeight = barHeight / 8;
        const fullSquares = Math.floor(barHeight / squareHeight);
        const partial = barHeight % squareHeight;
        
        let bars = "";
        for (let s = 0; s < 8; s++) {
          const isFull = s < fullSquares;
          const shadeIdx = isFull ? (s % squares.length) : Math.min(s, squares.length - 1);
          bars += rect(0, s * squareHeight, 50, squareHeight, squares[shadeIdx], 1);
        }
        
        const numText = text(25, -10, `${m.label}: ${m.value}`, 14);
        
        return `<g transform="translate(${i * 120 + 20}, 0)" style="animation-delay=${i * 0.3}s">
          ${bars}
          ${numText}
        </g>`;
      }).join('')}
    </g>
  </svg>`;
  
  return svg;
}

// ---- Card 5: Languages (10x10 grid) ----
function renderLanguagesCard() {
  const width = 630;
  const height = 250;
  const languages = ["TypeScript", "JavaScript", "Python", "HTML", "CSS"];
  const perLang = Math.floor(100 / languages.length);
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Languages card ${label}">
    <rect width="${width}" height="${height}" fill="${theme.card}" stroke="${theme.border}" rx="4"/>
    <g transform="translate(30, 30)">
      ${languages.map((lang, i) => {
        const startIdx = i * perLang;
        const endIdx = startIdx + perLang;
        let squaresHtml = "";
        for (let s = 0; s < perLang; s++) {
          const shadeIdx = s % squares.length;
          squaresHtml += rect(s * 10, 0, 10, 10, squares[shadeIdx], 1);
        }
        return `<g transform="translate(${i * 70}, 0)">
          <rect width="60" height="10" fill="${squares[0] }"/>
          ${squaresHtml}
          <text x=30 y=14 text-anchor=middle font-family="JetBrains Mono" font-size=11 fill=${theme.secondary}>${lang}</text>
        </g>`;
      }).join('')}
    </g>
  </svg>`;
  
  return svg;
}

// ---- Card 6: Streak ----
function renderStreakCard() {
  const width = 630;
  const height = 300;
  const weeksInYear = 52;
  // Sample contribution data per week
  const contributionData = githubData.contributionCalendar 
    ? githubData.contributionCalendar.weeks.map(w => w.contributionDays.reduce((a, b) => a + b.contributionCount, 0))
    : Array(weeksInYear).fill(0).map((_, i) => i % 7);
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Streak card ${label}">
    <rect width="${width}" height="${height}" fill="${theme.card}" stroke="${theme.border}" rx="4"/>
    <g transform="translate(30, 30)">
      ${contributionData.map((count, i) => {
        const shadeIdx = Math.min(Math.max(count, 0), 4);
        return rect(i * 10, 0, 10, 10 + count * 4, squares[shadeIdx], 0);
      }).join('')}
      
      // Highlight longest streak
      <g fill="${squares[4]}">
        ${Array(5).fill().map((_, i) => rect(260 + i * 10, 0, 10, 30, squares[4], 0)).join('')}
      </g>
    </g>
    <g transform="translate(30, ${height - 60})">
      <text>Total: ${githubData.totalContributions || 127}</text>
      <text>Current streak: 5 days</text>
      <text>Longest streak: 12 days</text>
    </g>
  </svg>`;
  
  return svg;
}

// ---- Card 7: Projects ----
function renderProjectsCard() {
  const width = 1280;
  const height = 350;
  const projects = config.projects.slice(0, 4);
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Projects card ${label}">
    <rect width="${width}" height="${height}" fill="${theme.card}" stroke="${theme.border}" rx="4"/>
    <g transform="translate(40, 30)">
      <text x=0 y=0 font-family="JetBrains Mono" font-size=14 fill=${theme.text}>Projects</text>
      ${projects.map((p, i) => {
        const delay = i * 0.2;
        const lang = p.primaryLanguage?.name || config.stack[i % config.stack.length];
        return `<g transform="translate(0, ${i * 70 + 20})" style="animation-delay:${delay}s">
          <rect width="550" height="50" fill="${theme.card}" stroke="${theme.border}" rx="2"/>
          <text x=20 y=25 font-family="JetBrains Mono" font-size=12 fill=${theme.text}>${p.name}</text>
          <text x=180 y=25 font-family="JetBrains Mono" font-size=11 fill=${theme.secondary}>${p.description}</text>
          <circle cx=380 cy=28 r=4 fill="${squares[3]}" />
          <text x=400 y=25 font-family="JetBrains Mono" font-size=10 fill=${theme.secondary}>${lang}</text>
          <text x=540 y=25 font-family="JetBrains Mono" font-size=10 fill=${theme.secondary}>${p.tags.join(", ")}</text>
        </g>`;
      }).join('')}
    </g>
  </svg>`;
  
  return svg;
}

// ---- Card 8: Links ----
function renderLinksCard() {
  const width = 1280;
  const height = 200;
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Links card ${label}">
    <rect width="${width}" height="${height}" fill="${theme.card}" stroke="${theme.border}" rx="4"/>
    <g transform="translate(60, 70)">
      ${Object.entries(config.links).map(([name, link], i) => {
        const delay = i * 0.3;
        return `<g transform="translate(${i * 300}, 0)" style="animation-delay:${delay}s">
          <a href="${link}" target="_blank">
            <rect width="40" height="40" fill="${theme.secondary}" rx="2"/>
            <text x=50 y=28 font-family="JetBrains Mono" font-size=11 fill=${theme.text}>${name}</text>
          </a>
        </g>`;
      }).join('')}
    </g>
  </svg>`;
  
  return svg;
}

// ---- Card 9: Footer ----
function renderFooterCard() {
  const width = 1280;
  const height = 100;
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Footer card">
    <rect width="${width}" height="${height}" fill="${theme.card}" stroke="${theme.border}" rx="4"/>
    <g transform="translate(40, 40)">
      <text x=0 y=0 font-family="JetBrains Mono" font-size=12 fill=${theme.secondary}>git push origin main</text>
      // Bar of 30 squares, partially filled
      ${Array(30).fill().map((_, i) => {
        const shadeIdx = i < 20 ? 4 : 0; // 20 filled out of 30
        return rect(i * 40, 0, 35, 30, squares[shadeIdx], 2);
      }).join('')}
    </g>
  </svg>`;
  
  return svg;
}

// Main: render all cards and generate README
function renderAll() {
  const cards = {
    "1-header": renderHeaderCard(),
    "2-about": renderAboutCard(),
    "3-stack": renderStackCard(),
    "4-stats": renderStatsCard(),
    "5-languages": renderLanguagesCard(),
    "6-streak": renderStreakCard(),
    "7-projects": renderProjectsCard(),
    "8-links": renderLinksCard(),
    "9-footer": renderFooterCard()
  };
  
  const cardsDir = "profile/cards";
  if (!existsSync(cardsDir)) writeFileSync(`${cardsDir}/.exists`, "yes", "utf8");
  
  // Write each card SVG
  for (const [name, svg] of Object.entries(cards)) {
    writeFileSync(`${cardsDir}/${name}.svg`, svg, "utf8");
    console.log(`Created ${name}.svg`);
  }
  
  // Generate README.md with picture tags for light/dark mode
  let readme = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    :root { --bg:#FBF3EC; --card:#FBF3EC; --border:#EAD3CC; --text:#1E0B0C; --secondary:#7A5E5A; }
    @media (prefers-color-scheme: dark) { :root { --bg:#140A0B; --card:#140A0B; --border:#2E1A1C; --text:#FBF3EC; --secondary:#A98F8B; } }
    body { margin:0; background:var(--bg); color:var(--text); font-family:Arial, sans-serif; }
    .card { margin:12px; display:inline-block; vertical-align:top; }
    .card.full { width:1280px; }
    .card.half { width:630px; }
    img { max-width:100%; height:auto; }
  </style>
</head>
<body>
  <div align="center">`;
  
  // Header - full width with light/dark switch
  readme += `<picture>
    <img src="profile/cards/1-header.svg" alt="Header: ${config.shortName} - ${config.role}" width="1280" style="max-width:100%;">
  </picture>`;
  
  // About (half width)
  readme += `<div class="card half"><img src="profile/cards/2-about.svg" alt="About: git activity graph" width="630" style="max-width:100%;"></div>`;
  
  // Stack (full width)
  readme += `<div class="card full"><img src="profile/cards/3-stack.svg" alt="Tech stack: 16 icons scrolling" width="1280" style="max-width:100%;"></div>`;
  
  // Stats and Languages as responsive pair
  readme += `<div style="display:flex; justify-content:space-between;">
    <div class="card half"><img src="profile/cards/4-stats.svg" alt="Stats: commits, PRs, issues, stars, repos" width="630" style="max-width:100%;"></div>
    <div class="card half"><img src="profile/cards/5-languages.svg" alt="Languages: 10x10 grid with legend" width="630" style="max-width:100%;"></div>
  </div>`;
  
  // Streak (half width)
  readme += `<div class="card half"><img src="profile/cards/6-streak.svg" alt="Streak: full year graph with highlights" width="630" style="max-width:100%;"></div>`;
  
  // Projects (full width)
  readme += `<div class="card full"><img src="profile/cards/7-projects.svg" alt="Projects: 4 repo cards" width="1280" style="max-width:100%;"></div>`;
  
  // Links (full width)
  readme += `<div class="card full"><img src="profile/cards/8-links.svg" alt="Links: Instagram, GitHub, LinkedIn, email" width="1280" style="max-width:100%;"></div>`;
  
  // Footer - full width with light/dark switch
  readme += `<picture>
    <img src="profile/cards/9-footer.svg" alt="Footer: git push origin main with filling bar" width="1280" style="max-width:100%;">
  </picture>`;
  
  readme += `</div></body></html>`;
  
  writeFileSync("README.md", readme, "utf8");
  console.log("README.md generated.");
  console.log("All cards rendered successfully!");
}

// Run the renderer
renderAll();
