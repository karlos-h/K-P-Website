import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Play, Youtube } from "lucide-react";
import { supabase } from "../lib/supabase";
import { hoverLift, revealProps } from "../lib/motion";

// K&P YouTube channel. A channel's "uploads" playlist is its channel ID with
// the leading "UC" swapped for "UU" — a stable YouTube convention that lets us
// pull the latest uploads with a single cheap playlistItems call (1 quota unit)
// instead of the expensive search endpoint (100 units).
const YOUTUBE_CHANNEL_ID = "UCKZqaAXvlPHU6sUEgQ7wfrw";
const UPLOADS_PLAYLIST_ID = `UU${YOUTUBE_CHANNEL_ID.slice(2)}`;
// Show full sets only, not Shorts. Shorts are ≤3 min; the sets run 40+ min, so
// a 3-minute floor separates them cleanly. We pull the API's maximum page and
// filter it down, since the uploads playlist interleaves Shorts and full sets.
const MIN_DURATION_SECONDS = 180;
const CANDIDATE_COUNT = 50;

// Read-only, public-data API key. It is HTTP-referrer restricted to our own
// domain in Google Cloud, so although it ships in the client bundle it only
// works when called from this site. Supplied via VITE_YOUTUBE_API_KEY (set in
// Netlify env). When absent, the carousel falls back to curated Supabase rows.
const YOUTUBE_API_KEY = import.meta.env.VITE_YOUTUBE_API_KEY;

// Fallback placeholders — shown only if both the YouTube feed and the curated
// `videos` table are unavailable, so the section never renders empty/broken.
const PLACEHOLDER_VIDEOS = [
  { id: "placeholder-1", title: "Live Set — Original Sin", genre: "Club Night", youtube_id: null, published_date: null },
  { id: "placeholder-2", title: "Fiji Tour 2026", genre: "International", youtube_id: null, published_date: null },
  { id: "placeholder-3", title: "Rolling Meadows Festival", genre: "Festival", youtube_id: null, published_date: null },
];

// Newest → oldest by published_date. Undated videos sort last (they fall back to
// sort_order for a stable, hand-orderable position). Works whether the date is
// an ISO datetime (YouTube) or a plain date (Supabase column).
function sortByNewest(videos) {
  return [...videos].sort((a, b) => {
    const timeA = a.published_date ? new Date(a.published_date).getTime() : NaN;
    const timeB = b.published_date ? new Date(b.published_date).getTime() : NaN;
    const safeA = Number.isNaN(timeA) ? -Infinity : timeA;
    const safeB = Number.isNaN(timeB) ? -Infinity : timeB;
    if (safeB !== safeA) return safeB - safeA;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  });
}

function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

// Parse an ISO 8601 duration (e.g. "PT44M57S", "PT1H8M50S") into seconds.
function parseDurationSeconds(iso) {
  const match = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "");
  if (!match) return 0;
  const [, h, m, s] = match;
  return Number(h || 0) * 3600 + Number(m || 0) * 60 + Number(s || 0);
}

// Map a YouTube Data API videos.list item into the card shape used below.
function mapVideo(item) {
  const videoId = item?.id;
  if (!videoId) return null;
  const snippet = item.snippet || {};
  const thumbs = snippet.thumbnails || {};
  const thumbnail = (thumbs.maxres || thumbs.standard || thumbs.high || thumbs.medium || {}).url || null;
  return {
    id: videoId,
    title: snippet.title || "Untitled",
    genre: null, // YouTube gives no genre; the date label carries context instead
    youtube_id: videoId,
    published_date: snippet.publishedAt || null,
    thumbnail,
  };
}

// The channel's full sets, live from YouTube. Returns [] when no key is
// configured so the caller can fall through to the curated list. Two cheap
// calls (1 quota unit each): the recent uploads, then their details so we can
// drop Shorts by duration.
async function fetchLatestFromYouTube() {
  if (!YOUTUBE_API_KEY) return [];

  const playlistUrl =
    "https://www.googleapis.com/youtube/v3/playlistItems" +
    "?part=contentDetails" +
    `&maxResults=${CANDIDATE_COUNT}` +
    `&playlistId=${UPLOADS_PLAYLIST_ID}` +
    `&key=${YOUTUBE_API_KEY}`;
  const playlistRes = await fetch(playlistUrl);
  if (!playlistRes.ok) throw new Error(`YouTube API responded ${playlistRes.status}`);
  const playlistJson = await playlistRes.json();
  const ids = (playlistJson.items || [])
    .map((item) => item?.contentDetails?.videoId)
    .filter(Boolean);
  if (ids.length === 0) return [];

  const detailsUrl =
    "https://www.googleapis.com/youtube/v3/videos" +
    "?part=snippet,contentDetails" +
    `&id=${ids.join(",")}` +
    `&key=${YOUTUBE_API_KEY}`;
  const detailsRes = await fetch(detailsUrl);
  if (!detailsRes.ok) throw new Error(`YouTube API responded ${detailsRes.status}`);
  const detailsJson = await detailsRes.json();

  const fullSets = (detailsJson.items || [])
    .filter((item) => parseDurationSeconds(item?.contentDetails?.duration) > MIN_DURATION_SECONDS)
    .map(mapVideo)
    .filter(Boolean);

  return sortByNewest(fullSets);
}

const thumbnailUrl = (youtubeId) => `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`;

// Private and deleted videos have no thumbnail: YouTube sends a 120px grey
// stand-in instead of the usual 480px image. A failed request (offline, blocked)
// proves nothing, so the video stays.
const BLANK_THUMBNAIL_WIDTH = 120;
const THUMBNAIL_TIMEOUT_MS = 4000;
function isWatchable(video) {
  if (!video.youtube_id) return Promise.resolve(false);
  return new Promise((resolve) => {
    const image = new Image();
    // A stalled thumbnail must not hold up the whole row
    setTimeout(() => resolve(true), THUMBNAIL_TIMEOUT_MS);
    image.onload = () => resolve(image.naturalWidth > BLANK_THUMBNAIL_WIDTH);
    image.onerror = () => resolve(true);
    image.src = thumbnailUrl(video.youtube_id);
  });
}

function VideoCard({ video, delay, reduceMotion, isActive, onPlay }) {
  const hasVideo = Boolean(video.youtube_id);
  const dateLabel = formatDate(video.published_date);
  const thumb =
    video.thumbnail || (hasVideo ? thumbnailUrl(video.youtube_id) : null);

  return (
    <motion.article className="video-card" {...revealProps(delay, reduceMotion)}>
      <motion.div className="video-card__frame" {...(hasVideo ? hoverLift(reduceMotion) : {})}>
        {hasVideo && isActive ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.youtube_id}?autoplay=1&rel=0`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        ) : (
          <div
            className={`video-card__thumb ${hasVideo ? "video-card__thumb--clickable" : ""}`}
            onClick={() => hasVideo && onPlay()}
            onKeyDown={(event) => {
              if (hasVideo && (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                onPlay();
              }
            }}
            role={hasVideo ? "button" : undefined}
            tabIndex={hasVideo ? 0 : undefined}
            aria-label={hasVideo ? `Play ${video.title}` : undefined}
            style={thumb ? { backgroundImage: `url(${thumb})` } : undefined}
          >
            {hasVideo ? (
              <span className="play-button"><Play fill="currentColor" size={28} /></span>
            ) : (
              <div className="video-card__placeholder">
                <Youtube size={28} />
                <p>Coming soon</p>
              </div>
            )}
          </div>
        )}
      </motion.div>
      <div className="video-card__body">
        {video.genre && <p className="section-label" style={{ marginBottom: "0.35rem" }}>{video.genre}</p>}
        <h3>{video.title}</h3>
        {dateLabel && <p className="video-card__date">{dateLabel}</p>}
        {hasVideo && (
          <a
            className="text-link"
            href={`https://www.youtube.com/watch?v=${video.youtube_id}`}
            target="_blank"
            rel="noreferrer"
          >
            Watch on YouTube
          </a>
        )}
      </div>
    </motion.article>
  );
}

export default function WatchCarousel() {
  const [videos, setVideos] = useState(PLACEHOLDER_VIDEOS);
  const [activeId, setActiveId] = useState(null);
  const reduceMotion = useReducedMotion();
  const trackRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const [latest, curated] = await Promise.all([
        fetchLatestFromYouTube().catch((error) => {
          console.warn("YouTube feed unavailable — using curated videos only.", error);
          return [];
        }),
        supabase ? supabase.from("videos").select("*").then(({ data }) => data ?? []) : [],
      ]);

      // The feed only reaches the latest 50 uploads and Shorts use up that
      // window, so the curated table supplies any older sets it misses (and
      // everything when the feed is down). No extra YouTube quota either way.
      const liveIds = new Set(latest.map((video) => video.youtube_id));
      const older = curated.filter((video) => !liveIds.has(video.youtube_id));
      const watchable = await Promise.all(older.map(isWatchable));
      const merged = [...latest, ...older.filter((_, index) => watchable[index])];

      // Nothing from either source: keep the placeholder set already in state.
      if (!cancelled && merged.length > 0) setVideos(merged);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Newest first. Sorted here (not relying on API/DB order) so the intended
  // order holds regardless of how the source returns rows.
  const sortedVideos = useMemo(() => sortByNewest(videos), [videos]);

  const scrollByPage = (direction) => {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({
      left: direction * track.clientWidth * 0.8,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  return (
    <div className="watch-carousel">
      <button
        type="button"
        className="watch-carousel__arrow watch-carousel__arrow--prev"
        onClick={() => scrollByPage(-1)}
        aria-label="Previous videos"
      >
        <ChevronLeft />
      </button>
      <div className="watch-carousel__track" ref={trackRef}>
        {sortedVideos.map((video, index) => (
          <VideoCard
            key={video.id}
            video={video}
            delay={index * 0.06}
            reduceMotion={reduceMotion}
            isActive={activeId === video.id}
            onPlay={() => setActiveId(video.id)}
          />
        ))}
      </div>
      <button
        type="button"
        className="watch-carousel__arrow watch-carousel__arrow--next"
        onClick={() => scrollByPage(1)}
        aria-label="Next videos"
      >
        <ChevronRight />
      </button>
    </div>
  );
}
