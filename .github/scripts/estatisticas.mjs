// Gera os quadros de estatísticas do perfil (estatisticas/resumo.svg e estatisticas/linguagens.svg)
// direto da API do GitHub, sem depender de serviço de terceiros. Roda na Action "Estatísticas do perfil".
// Uso: GITHUB_TOKEN=... node .github/scripts/estatisticas.mjs [usuario]
import { mkdir, writeFile } from 'node:fs/promises';

const LOGIN = process.argv[2] || process.env.GITHUB_REPOSITORY_OWNER || 'coelhobugado';
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error('Falta GITHUB_TOKEN.');

async function graphql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${TOKEN}`, 'content-type': 'application/json', 'user-agent': 'estatisticas-do-perfil' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`GitHub respondeu ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  return body.data;
}

const QUERY = `query($login: String!, $cursor: String) {
  user(login: $login) {
    name
    followers { totalCount }
    contributionsCollection { totalCommitContributions totalPullRequestContributions contributionCalendar { totalContributions } }
    repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        stargazerCount
        forkCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
      }
    }
  }
}`;

async function collect() {
  let cursor = null;
  let first;
  const repos = [];
  do {
    const { user } = await graphql(QUERY, { login: LOGIN, cursor });
    first ??= user;
    repos.push(...user.repositories.nodes);
    cursor = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
  } while (cursor);
  // Peso de cada linguagem: metade pelo tamanho do código, metade por quantos projetos a usam
  // (só pelo tamanho, um único projeto grande dominaria o quadro).
  const languages = new Map();
  for (const repo of repos) for (const { size, node } of repo.languages.edges) {
    const old = languages.get(node.name) ?? { bytes: 0, count: 0, color: node.color || '#8b949e' };
    languages.set(node.name, { bytes: old.bytes + size, count: old.count + 1, color: old.color });
  }
  for (const lang of languages.values()) lang.size = Math.sqrt(lang.bytes) * Math.sqrt(lang.count);
  return {
    name: first.name || LOGIN,
    followers: first.followers.totalCount,
    repos: first.repositories.totalCount,
    stars: repos.reduce((n, r) => n + r.stargazerCount, 0),
    forks: repos.reduce((n, r) => n + r.forkCount, 0),
    commits: first.contributionsCollection.totalCommitContributions,
    pullRequests: first.contributionsCollection.totalPullRequestContributions,
    contributions: first.contributionsCollection.contributionCalendar.totalContributions,
    languages: [...languages.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.size - a.size),
  };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (n) => n.toLocaleString('pt-BR');
const FONT = "font-family=\"'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif\"";
const THEME = { bg: '#1a1b27', title: '#70a5fd', text: '#c0caf5', muted: '#a9b1d6', accent: '#38bdae' };

// Ícones simples (caminhos 16x16 do Octicons, licença MIT).
const ICONS = {
  star: 'M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z',
  repo: 'M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8Z',
  fork: 'M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z',
  commit: 'M11.93 8.5a4.002 4.002 0 0 1-7.86 0H.75a.75.75 0 0 1 0-1.5h3.32a4.002 4.002 0 0 1 7.86 0h3.32a.75.75 0 0 1 0 1.5Zm-1.43-.75a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z',
  people: 'M2 5.5a3.5 3.5 0 1 1 5.898 2.549 5.508 5.508 0 0 1 3.034 4.084.75.75 0 1 1-1.482.235 4 4 0 0 0-7.9 0 .75.75 0 0 1-1.482-.236A5.507 5.507 0 0 1 3.102 8.05 3.493 3.493 0 0 1 2 5.5ZM11 4a3.001 3.001 0 0 1 2.22 5.018 5.01 5.01 0 0 1 2.56 3.012.749.749 0 0 1-.885.954.752.752 0 0 1-.549-.514 3.507 3.507 0 0 0-2.522-2.372.75.75 0 0 1-.574-.73v-.352a.75.75 0 0 1 .416-.672A1.5 1.5 0 0 0 11 5.5.75.75 0 0 1 11 4Zm-5.5-.5a2 2 0 1 0-.001 3.999A2 2 0 0 0 5.5 3.5Z',
  pr: 'M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z',
};

function card(width, height, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="15" fill="${THEME.bg}"/>
  <text x="25" y="38" ${FONT} font-size="18" font-weight="600" fill="${THEME.title}">${esc(title)}</text>
${body}
</svg>
`;
}

function summarySvg(s) {
  const rows = [
    ['star', 'Estrelas recebidas', s.stars],
    ['fork', 'Forks dos projetos', s.forks],
    ['repo', 'Repositórios públicos', s.repos],
    ['commit', 'Commits no último ano', s.commits],
    ['pr', 'Pull requests no último ano', s.pullRequests],
    ['people', 'Seguidores', s.followers],
  ];
  const body = rows.map(([icon, label, value], i) => {
    const y = 68 + i * 26;
    return `  <g transform="translate(25 ${y})">
    <path transform="translate(0 -12)" d="${ICONS[icon]}" fill="${THEME.accent}"/>
    <text x="26" y="0" ${FONT} font-size="14" fill="${THEME.text}">${esc(label)}:</text>
    <text x="300" y="0" ${FONT} font-size="14" font-weight="700" fill="${THEME.text}" text-anchor="end">${fmt(value)}</text>
  </g>`;
  }).join('\n');
  return card(340, 230, 'Estatísticas no GitHub', body);
}

function languagesSvg(s, max = 7) {
  const top = s.languages.slice(0, max);
  const total = top.reduce((n, l) => n + l.size, 0) || 1;
  let x = 0;
  const bar = top.map((l) => {
    const w = (l.size / total) * 290;
    const part = `<rect x="${x.toFixed(2)}" y="0" width="${Math.max(w, 1).toFixed(2)}" height="8" fill="${l.color}"/>`;
    x += w;
    return part;
  }).join('');
  const items = top.map((l, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const pct = ((l.size / total) * 100).toFixed(1).replace('.', ',');
    return `  <g transform="translate(${25 + col * 150} ${100 + row * 26})">
    <circle cx="5" cy="-4" r="5" fill="${l.color}"/>
    <text x="16" y="0" ${FONT} font-size="12" fill="${THEME.text}">${esc(l.name)} <tspan fill="${THEME.muted}">${pct}%</tspan></text>
  </g>`;
  }).join('\n');
  const body = `  <clipPath id="barra"><rect x="0" y="0" width="290" height="8" rx="4"/></clipPath>
  <g transform="translate(25 62)"><g clip-path="url(#barra)">${bar}</g></g>
${items}`;
  return card(340, 100 + Math.ceil(top.length / 2) * 26 + 6, 'Linguagens mais usadas', body);
}

const stats = await collect();
await mkdir('estatisticas', { recursive: true });
await writeFile('estatisticas/resumo.svg', summarySvg(stats));
await writeFile('estatisticas/linguagens.svg', languagesSvg(stats));
console.log(`ok: ${stats.stars} estrelas, ${stats.repos} repositórios, ${stats.languages.length} linguagens`);
