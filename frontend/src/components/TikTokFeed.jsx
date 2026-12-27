import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { formatViews, topByViews } from "../lib/tiktok";

// SociableKit keeps this file in sync with @kavaxpyramids. We read its data
// directly instead of loading its widget, so we control the order and the look.
const FEED_URL = "https://data.accentapi.com/feed/25695197.json";
const POST_COUNT = 6;

export default function TikTokFeed() {
  const [posts, setPosts] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(FEED_URL, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`TikTok feed returned ${response.status}`);
        return response.json();
      })
      .then((data) => {
        const top = topByViews(data.posts, POST_COUNT);
        setPosts(top);
        setFailed(top.length === 0);
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        console.error("TikTok feed failed to load:", error);
        setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed) {
    return <p className="feed-grid__note">Our TikToks aren't loading right now. Tap Follow on TikTok to watch them there.</p>;
  }

  return (
    <div className="feed-grid">
      {posts.map((post) => (
        <a
          className="feed-grid__tile"
          key={post.id}
          href={post.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Watch on TikTok, ${formatViews(post.views)} views`}
        >
          <img src={post.image} alt="" loading="lazy" />
          <span><Play size={12} fill="currentColor" /> {formatViews(post.views)}</span>
        </a>
      ))}
    </div>
  );
}
