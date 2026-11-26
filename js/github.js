import { fromGitHubCommit } from './race.js';

const API = 'https://api.github.com';

/** Accepts "owner/repo", "github.com/owner/repo", full https URLs, .git suffixes, /tree/... paths. */
export function parseRepo(input) {
  const s = String(input || '').trim()
    .replace(/^git@github\.com:/i, '')
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/[?#].*$/, '');
  const m = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

async function gh(path, token) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(API + path, { headers });
  if (!res.ok) {
    let msg = `GitHub said ${res.status}`;
    if (res.status === 404) msg = "Couldn't find that repo. Is it public?";
    if (res.status === 403 || res.status === 429) {
      const reset = res.headers.get('x-ratelimit-reset');
      const when = reset ? ` Try again after ${new Date(reset * 1000).toLocaleTimeString()}` : '';
      msg = `GitHub's rate limit was hit.${when}, or add a token.`;
    }
    if (res.status === 409) msg = 'That repo is empty. No commits, no race.';
    throw new Error(msg);
  }
  return res;
}

function lastPage(res) {
  const link = res.headers.get('link') || '';
  const m = link.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  return m ? Number(m[1]) : 1;
}

/**
 * Fetch commits on the default branch, oldest first.
 * The full history is used when it fits in `maxPages` pages of 100; otherwise the
 * most recent maxPages*100 commits are used and `truncated` is set.
 */
export async function fetchCommits({ owner, repo }, { token, maxPages = 10, onProgress } = {}) {
  const key = `repo-race:${owner}/${repo}:${maxPages}`.toLowerCase();
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) return JSON.parse(cached);
  } catch { /* storage unavailable */ }

  const meta = await (await gh(`/repos/${owner}/${repo}`, token)).json();
  const branch = meta.default_branch;
  const base = `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=100`;
  const first = await gh(`${base}&page=1`, token);
  const pages = lastPage(first);
  const take = Math.min(pages, maxPages);
  const raw = [...(await first.json())];
  onProgress && onProgress(1, take);
  for (let p = 2; p <= take; p++) {
    raw.push(...(await (await gh(`${base}&page=${p}`, token)).json()));
    onProgress && onProgress(p, take);
  }
  const result = {
    fullName: meta.full_name,
    branch,
    truncated: pages > maxPages,
    commits: raw.reverse().map(fromGitHubCommit),
  };
  try { sessionStorage.setItem(key, JSON.stringify(result)); } catch { /* quota */ }
  return result;
}
