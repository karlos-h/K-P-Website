// Helpers for the TikTok feed data. View counts arrive as text: "817" or "131.9K".
const SUFFIXES = { K: 1e3, M: 1e6, B: 1e9 };

export function parseViews(value) {
  const match = /^([\d.]+)\s*([KMB])?$/i.exec(String(value ?? "").trim());
  if (!match) return 0;
  return Math.round(Number(match[1]) * (SUFFIXES[match[2]?.toUpperCase()] ?? 1)) || 0;
}

export function formatViews(views) {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(views);
}

const isHttps = (url) => typeof url === "string" && url.startsWith("https://");

export function topByViews(posts, count) {
  return (Array.isArray(posts) ? posts : [])
    .filter((post) => isHttps(post.video_url) && isHttps(post.thumbnail_url))
    .map((post) => ({
      id: post.id,
      url: post.video_url,
      image: post.thumbnail_url,
      views: parseViews(post.playCount),
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, count);
}
