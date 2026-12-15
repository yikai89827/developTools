/** 将 GitHub Trending 条目映射为通用排名动画 schema */

function formatStars(n) {
  if (!n && n !== 0) return '';
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万★';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k★';
  return n + '★';
}

function validStars(repo) {
  const s = Number(repo.stars) || 0;
  const today = Number(repo.starsToday) || 0;
  if (!s) return 0;
  if (today && s < today) return 0;
  if (s === 16 && today > 16) return 0;
  return s;
}

function displayName(repo) {
  if (repo.author && repo.name) return `${repo.author}/${repo.name}`;
  return repo.name || 'project';
}

function githubToRankingPayload(payload) {
  const sinceLabel = payload?.sinceLabel || '今日';
  const langLabel = payload?.langLabel || 'AI';
  const repos = Array.isArray(payload?.items) ? payload.items : [];
  const max = Math.min(repos.length, 8);

  return {
    theme: {
      badge: 'GitHub AI 榜',
      title: `${sinceLabel}涨得最猛`,
      subtitle: `TOP ${max} ${langLabel}项目`,
      tagline: '全部免费 · 复制就能跑',
      accent: '#7dffb3',
      accent2: '#b794ff',
      badgeFrom: '#7c3aed',
      badgeTo: '#5b21b6',
    },
    format: { prefix: '', suffix: '', compact: false },
    options: { pageSize: 8, pageHoldMs: 2000, minPageMs: 7000, loop: true },
    items: repos.slice(0, 8).map((repo, i) => {
      const stars = validStars(repo);
      const zh = repo.descriptionZh || repo.description || '热门 AI 开源项目';
      const starBit = stars ? formatStars(stars) : '';
      let metric = '';
      if (repo.starsToday) metric = `+${repo.starsToday}`;
      else if (repo.stars) metric = formatStars(repo.stars);
      return {
        name: displayName(repo),
        desc: starBit ? `${starBit} · ${zh}` : zh,
        icon: repo.icon || undefined,
        metric,
        value: stars || repo.starsToday || undefined,
      };
    }),
  };
}

module.exports = { githubToRankingPayload };
