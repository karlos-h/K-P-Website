import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Disc3,
  Globe2,
  Instagram,
  Menu,
  Music2,
  Play,
  Radio,
  Sparkles,
  Star,
  Tent,
  Ticket,
  Users,
  X,
  Youtube,
  Zap,
} from "lucide-react";
import EventsSection from "../components/EventsSection";
import RotatingPhotoGrid from "../components/RotatingPhotoGrid";
import { useEventGalleries } from "../hooks/useEventGalleries";
import WatchCarousel from "../components/WatchCarousel";
import MusicCarousel from "../components/MusicCarousel";
import SocialFeed from "../components/SocialFeed";
import TikTokFeed from "../components/TikTokFeed";
import {
  BOOKING_FEATURES,
  GENRES,
  HIGHLIGHT_REEL_EMBED,
  LINKTREE_URL,
  SOCIAL_LINKS,
  TIMELINE,
  VENUES,
} from "../data/siteData";
import { supabase } from "../lib/supabase";
import { revealProps, sceneProps } from "../lib/motion";

// Accent colours for repeating cards (classes in global.css).
const CARD_ACCENTS = ["accent-purple", "accent-blue"];
const STAT_ACCENTS = ["accent-blue", "accent-white", "accent-purple", "accent-white"];
const GIG_ACCENTS = ["accent-blue", "accent-purple", "accent-white"];
const cycleAccent = (index, accents) => accents[index % accents.length];

const NAV_LINKS = ["Home", "Events", "About", "Watch", "Listen", "Gallery"];

function useCountUp(target, duration = 1800, active = false) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!active) return undefined;
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      setCount(Math.floor(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, active]);

  return count;
}

function Container({ children, narrow = false }) {
  return <div className={`container${narrow ? " container--narrow" : ""}`}>{children}</div>;
}

function SectionLabel({ children, style }) {
  return <p className="section-label" style={style}>{children}</p>;
}

function SectionHeading({ label, title, copy, align = "left" }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={`section-heading section-heading--${align}`}
      {...revealProps(0, reduceMotion)}
    >
      <SectionLabel>{label}</SectionLabel>
      <h2>{title}</h2>
      {copy && <p>{copy}</p>}
    </motion.div>
  );
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
      <ellipse className="stat-icon__meridian" cx="12" cy="12" rx="10" ry="10" vectorEffect="non-scaling-stroke" />
      <ellipse className="stat-icon__meridian stat-icon__meridian--b" cx="12" cy="12" rx="10" ry="10" vectorEffect="non-scaling-stroke" />
      <ellipse className="stat-icon__meridian stat-icon__meridian--c" cx="12" cy="12" rx="10" ry="10" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function CrowdIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <circle cx="12" cy="8" r="3" />
      <path d="M6.5 20v-1.5a5.5 5.5 0 0 1 11 0V20" />
      <g className="stat-icon__crowd-left">
        <circle cx="4.5" cy="10.5" r="2" />
        <path d="M1 20v-1a3.5 3.5 0 0 1 3.5-3.5" />
      </g>
      <g className="stat-icon__crowd-right">
        <circle cx="19.5" cy="10.5" r="2" />
        <path d="M23 20v-1a3.5 3.5 0 0 0-3.5-3.5" />
      </g>
    </svg>
  );
}

const STAT_ICONS = {
  "Shows Played": <Disc3 className="stat-icon__disc" strokeWidth={1.5} />,
  "Attendees Reached": <CrowdIcon />,
  Countries: <GlobeIcon />,
  Festivals: <Tent className="stat-icon__tent" strokeWidth={1.5} />,
};

function StatCard({ stat, active, accent }) {
  const count = useCountUp(stat.value, 1800, active);
  return (
    <div className={`stat-card ${accent}${active ? " stat-card--active" : ""}`}>
      <span className="stat-card__glow" aria-hidden="true" />
      <div className="stat-card__icon" aria-hidden="true">{STAT_ICONS[stat.label] ?? <Star strokeWidth={1.5} />}</div>
      <strong>{count.toLocaleString()}{stat.suffix}</strong>
      <span>{stat.label}</span>
    </div>
  );
}

function SocialIcon({ name }) {
  const icons = {
    Instagram,
    TikTok: Music2,
    SoundCloud: Radio,
    YouTube: Youtube,
  };
  const Icon = icons[name] || Music2;
  return <Icon size={17} aria-hidden="true" />;
}

// Picks the earliest upcoming event to feature in the "Next Up" block.
// Prefers sort_date (a real DATE column) when present; falls back to
// parsing the free-text `date` field. Unparseable dates sort last.
function HomePage() {
  const [scrollY, setScrollY] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [statsVisible, setStatsVisible] = useState(false);
  const [activeTimeline, setActiveTimeline] = useState(0);
  const [heroVideoFailed, setHeroVideoFailed] = useState(false);
  const [contactForm, setContactForm] = useState({
    name: "",
    company: "",
    event: "",
    email: "",
    message: "",
    website: "", // honeypot — real visitors never fill this in, bots often do
  });
  const [formSent, setFormSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const statsRef = useRef(null);
  const highlightReelRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const { galleries } = useEventGalleries();
  // Flattened from the same hook the gallery section already used — the grid
  // rotates across every event, not one at a time, so it needs the whole pool.
  const photoPool = useMemo(() => galleries.flatMap((group) => group.photos), [galleries]);

  // Supabase data
  const [events, setEvents] = useState([]);
  const [eventsFailed, setEventsFailed] = useState(false);
  const [stats, setStats] = useState([]);
  const [trustedVenues, setTrustedVenues] = useState([]);
  const [dataLoading, setDataLoading] = useState(true);

  // Shows Played steps up with every 10 past events listed, and never drops below the admin value.
  const pastShowCount = events.filter((event) => event.status === "past").length;
  const displayStats = stats.map((stat) => (
    stat.label === "Shows Played"
      ? { ...stat, value: Math.max(stat.value, Math.floor(pastShowCount / 10) * 10) }
      : stat
  ));

  // Fetch all dynamic data on mount
  useEffect(() => {
    const fetchData = async () => {
      const [eventsRes, statsRes, venuesRes] = await Promise.all([
        supabase.from("events").select("*").order("sort_date", { ascending: false, nullsFirst: false }),
        supabase.from("stats").select("*").order("sort_order"),
        supabase.from("trusted_venues").select("*").order("sort_order"),
      ]);

      if (eventsRes.error) {
        console.error("Events failed to load:", eventsRes.error);
        setEventsFailed(true);
      }
      if (eventsRes.data) setEvents(eventsRes.data);
      if (statsRes.data) setStats(statsRes.data);
      if (venuesRes.data) setTrustedVenues(venuesRes.data);
      setDataLoading(false);
    };

    fetchData();
  }, []);

  // Deep links such as /#contact: sections above keep growing as their data
  // loads, so stay pinned to the target until it settles or the visitor moves.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target) return undefined;
    const userEvents = ["wheel", "touchstart", "pointerdown", "keydown"];
    const observer = new ResizeObserver(() => target.scrollIntoView({ behavior: "instant" }));
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      userEvents.forEach((name) => window.removeEventListener(name, stop));
    };
    const timer = setTimeout(stop, 6000);
    userEvents.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    observer.observe(document.body);
    return stop;
  }, []);

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setStatsVisible(true),
      { threshold: 0.35 },
    );
    if (statsRef.current) observer.observe(statsRef.current);
    return () => observer.disconnect();
  }, []);

  // Auto-play the highlight reel (muted) as it scrolls into view, pause when it scrolls out.
  useEffect(() => {
    if (prefersReducedMotion) return undefined;
    const postCommand = (func) => {
      highlightReelRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "command", func, args: [] }),
        "*"
      );
    };
    const observer = new IntersectionObserver(
      ([entry]) => postCommand(entry.isIntersecting ? "playVideo" : "pauseVideo"),
      { threshold: 0.5 },
    );
    if (highlightReelRef.current) observer.observe(highlightReelRef.current);
    return () => observer.disconnect();
  }, [prefersReducedMotion]);

  const scrollTo = (id) => {
    document.getElementById(id.toLowerCase().replaceAll(" ", "-"))?.scrollIntoView({ behavior: "smooth" });
    setMenuOpen(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    // Honeypot: bots tend to fill every field, real visitors never see or touch
    // this one. Pretend success so the bot doesn't learn to skip it.
    if (contactForm.website) {
      setFormSent(true);
      setContactForm({ name: "", company: "", event: "", email: "", message: "", website: "" });
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from("enquiries")
        .insert([{
          name: contactForm.name,
          company: contactForm.company || null,
          event_type: contactForm.event,
          email: contactForm.email,
          message: contactForm.message,
        }]);

      if (!error) {
        setFormSent(true);
        setContactForm({ name: "", company: "", event: "", email: "", message: "", website: "" });
      } else {
        console.error("SUPABASE ERROR:", error);
        alert("Sorry, that didn't send. Please email us at events@kavapyramids.com.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="site-shell">
      <nav className={`nav ${scrollY > 60 ? "nav--scrolled" : ""}`}>
        <button className="wordmark" onClick={() => scrollTo("Home")} aria-label="Go to home">
          K&amp;P
        </button>
        <div className={`nav__links ${menuOpen ? "nav__links--open" : ""}`}>
          {NAV_LINKS.map((link) => (
            <button key={link} onClick={() => scrollTo(link)}>
              {link}
            </button>
          ))}
          <button className="button button--primary nav__book" onClick={() => scrollTo("Contact")}>
            Book Us
          </button>
        </div>
        <button
          className="nav__toggle"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X /> : <Menu />}
        </button>
      </nav>

      <header id="home" className={`hero ${heroVideoFailed ? "hero--fallback" : ""}`}>
        {!heroVideoFailed && (
          <video
            className="hero__video"
            autoPlay={!prefersReducedMotion}
            muted
            loop
            playsInline
            preload="metadata"
            poster="/media/images/hero-poster.jpg"
          >
            <source src="/media/hero-phone.mp4" type="video/mp4" media="(max-width: 700px) and (orientation: portrait)" />
            {/* onError sits on the last source only: a skipped media query on the first also fires "error" */}
            <source src="/media/hero-desktop.mp4" type="video/mp4" onError={() => setHeroVideoFailed(true)} />
          </video>
        )}
        <div className="hero__overlay" />
        <div className="hero__sweep" aria-hidden="true" />
        <div className="hero__grain" />
        <div
          className="hero__content"
          style={{
            opacity: Math.max(0, 1 - scrollY / 600),
            transform: `translateY(${scrollY * 0.25}px)`,
          }}
        >
          <p className="eyebrow">Hip Hop &amp; R&amp;B DJs · Christchurch, NZ</p>
          <h1>
            Kava <span><i>&amp;</i> Pyramids</span>
          </h1>
          <p className="hero__tagline">to the World</p>
          <div className="hero__actions">
            <button className="button button--outline" onClick={() => scrollTo("Events")}>
              View Events
            </button>
            <button className="button button--primary" onClick={() => scrollTo("Contact")}>
              Book Us
            </button>
          </div>
        </div>
        <div className="hero__scroll">
          <span />
          Scroll
        </div>
      </header>

      <main>
        <motion.section className="movement section" {...sceneProps(0, prefersReducedMotion)}>
          <Container>
            <div className="movement__grid">
              <motion.div className="video-frame" {...revealProps(0, prefersReducedMotion)}>
                {HIGHLIGHT_REEL_EMBED.includes("VIDEO_ID") ? (
                  <div className="video-frame__placeholder">
                    <span className="play-button"><Play fill="currentColor" /></span>
                    <p>Highlight reel coming soon</p>
                    <small>Add a YouTube or Vimeo embed URL in siteData.js</small>
                  </div>
                ) : (
                  <iframe
                    ref={highlightReelRef}
                    src={`${HIGHLIGHT_REEL_EMBED}${HIGHLIGHT_REEL_EMBED.includes("?") ? "&" : "?"}enablejsapi=1&mute=1&playsinline=1&rel=0`}
                    title="Kava & Pyramids highlight reel"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                  />
                )}
              </motion.div>
              <motion.div {...revealProps(0.12, prefersReducedMotion)}>
                <SectionLabel>Watch the Movement</SectionLabel>
                <h2>See Why Crowds Keep Coming Back</h2>
                <div className="movement__beats">
                  <span>High energy crowds.</span>
                  <span>Packed dancefloors.</span>
                  <span>Festival appearances.</span>
                  <span>International performances.</span>
                </div>
                <p>
                  From Christchurch clubs to stages across New Zealand, Fiji and Australia,
                  Kava &amp; Pyramids have built a reputation for unforgettable nights.
                </p>
                <a className="text-link" href="https://www.youtube.com/@KavaPyramids" target="_blank" rel="noreferrer">
                  Watch Full Sets <ArrowRight size={16} />
                </a>
              </motion.div>
            </div>
          </Container>
        </motion.section>

        <EventsSection events={events} galleries={galleries} loading={dataLoading} failed={eventsFailed} />

        <section className="stats section--dark" ref={statsRef}>
          <Container>
            <div className="stats__grid">
              {dataLoading
                ? null
                : displayStats.map((stat, index) => (
                    <StatCard stat={stat} active={statsVisible} accent={cycleAccent(index, STAT_ACCENTS)} key={stat.label} />
                ))
            }
            </div>
          </Container>
        </section>

        <section id="about" className="section about accent-purple">
          <Container>
            <div className="about__grid">
              <motion.div {...revealProps(0, prefersReducedMotion)}>
                <SectionLabel>Our Story</SectionLabel>
                <h2>It started<br /><span>as a hobby.</span></h2>
                <p>
                  We met at high school in 2018. In 2023 we both moved to Christchurch to study, and we started DJing together. It was a hobby: two mates, a set of decks and a lot of music.
                </p>
                <p>
                  Somewhere along the way it turned into something we were passionate about, and something we believed we could succeed in. In 2024 we became Kava &amp; Pyramids and started building a crowd at Bar 185, one night at a time.
                </p>
                <p>
                  The name is where we come from. One of us is Fijian, the other is Egyptian, and we bring both to every set.
                </p>
                <p>
                  Since then we've held residencies at Original Sin and Kong Bar, played the Rolling Meadows festival, and taken our sound to Auckland and Dunedin. In 2026 we played three shows in Fiji and our first in Australia, at Wonderland in Brisbane. We're still the same two friends who started this for fun, and we still love it.
                </p>
                <button className="button button--outline" onClick={() => scrollTo("Contact")}>
                  Book a Show
                </button>
              </motion.div>
              <motion.div className="timeline" {...revealProps(0.12, prefersReducedMotion)}>
                {TIMELINE.map((item, index) => (
                  <motion.button
                    className={`timeline__item ${activeTimeline === index ? "timeline__item--active" : ""}`}
                    key={item.year}
                    onClick={() => setActiveTimeline(index)}
                    {...revealProps(index * 0.06, prefersReducedMotion)}
                  >
                    <span>{item.year}</span>
                    <div>
                      <strong>{item.title}</strong>
                      {activeTimeline === index && item.desc && <p>{item.desc}</p>}
                    </div>
                  </motion.button>
                ))}
              </motion.div>
            </div>
          </Container>
        </section>

        <section id="watch" className="section videos">
          <Container>
            <SectionHeading
              label="Watch"
              title="See the Sets"
              copy="Watch the latest full sets, event recaps, and behind the scenes from Kava & Pyramids."
            />
            <WatchCarousel />
            <motion.div
              style={{ textAlign: "center", marginTop: "3rem" }}
              {...revealProps(0, prefersReducedMotion)}
            >
              <a
                className="button button--outline"
                href="https://www.youtube.com/@KavaPyramids"
                target="_blank"
                rel="noreferrer"
              >
                <Youtube size={17} /> Subscribe on YouTube
              </a>
            </motion.div>
          </Container>
        </section>

        <section id="listen" className="section section--dark music accent-purple">
          <Container>
            <SectionHeading
              label="Listen"
              title="The Sound of Kava & Pyramids"
              copy="Open format sets built for club rooms, festival fields, and everything between."
              align="center"
            />
            <MusicCarousel />
            <motion.div
              style={{ textAlign: "center", marginTop: "3rem" }}
              {...revealProps(0, prefersReducedMotion)}
            >
              <a
                className="button button--outline"
                href="https://soundcloud.com/kavapyramids"
                target="_blank"
                rel="noreferrer"
              >
                <Radio size={17} /> Follow on SoundCloud
              </a>
            </motion.div>
          </Container>
        </section>

        <section id="gallery" className="section gallery">
          <Container>
            <SectionHeading
              label="Gallery"
              title="On the Road"
              copy="Crowds, travel, festivals, and the moments between sets."
            />
            <motion.div className="media-hub-cta" {...revealProps(0, prefersReducedMotion)}>
              <div>
                <p className="section-label">Media Hub</p>
                <h3>Download Event Photos</h3>
                <p>Browse and download photos from our latest events.</p>
              </div>
              <a className="button button--primary" href="/media-hub">
                Open Media Hub <ArrowRight size={16} />
              </a>
            </motion.div>
            {photoPool.length > 0 && <RotatingPhotoGrid photos={photoPool} />}
          </Container>
        </section>

        <section className="section section--dark social-feed-section">
          <Container>
            <SectionHeading
              label="Follow the Journey"
              title="The Feed"
              copy="Behind the decks, on the road, and every moment between."
              align="center"
            />

            <motion.div className="platform-feed accent-purple" {...revealProps(0, prefersReducedMotion)}>
              <div className="platform-feed__header">
                <span className="platform-feed__handle">
                  <Instagram size={16} /> @kava_pyramids
                </span>
                <a
                  className="button button--outline button--small"
                  href="https://www.instagram.com/kava_pyramids/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Follow on Instagram
                </a>
              </div>
              <SocialFeed />
            </motion.div>

            <motion.div className="platform-feed" {...revealProps(0.06, prefersReducedMotion)}>
              <div className="platform-feed__header">
                <span className="platform-feed__handle">
                  <Music2 size={16} /> @kavaxpyramids
                </span>
                <a
                  className="button button--outline button--small"
                  href="https://www.tiktok.com/@kavaxpyramids"
                  target="_blank"
                  rel="noreferrer"
                >
                  Follow on TikTok
                </a>
              </div>
              <TikTokFeed />
            </motion.div>
          </Container>
        </section>

        <section className="section why-book accent-purple">
          <Container>
            <SectionHeading
              label="For Promoters"
              title="Why Promoters Book Kava & Pyramids"
              copy="Big-stage energy backed by reliable, professional delivery."
              align="center"
            />
            <div className="why-book__grid">
              {BOOKING_FEATURES.map((feature, index) => {
                const icons = [Zap, Users, Globe2, Radio, Music2, Ticket];
                const Icon = icons[index];
                return (
                  <motion.article
                    className={`feature-card ${cycleAccent(index, CARD_ACCENTS)}`}
                    key={feature.title}
                    {...revealProps(index * 0.06, prefersReducedMotion)}
                  >
                    <Icon size={25} />
                    <h3>{feature.title}</h3>
                    <p>{feature.description}</p>
                  </motion.article>
                );
              })}
            </div>
          </Container>
        </section>

        <section id="promoters" className="section section--dark press">
          <Container>
            <div className="press__grid">
              <motion.div {...revealProps(0, prefersReducedMotion)}>
                <SectionLabel>The Duo</SectionLabel>
                <h2>For Promoters &amp; Media</h2>
                <p>
                  Kava &amp; Pyramids formed in 2024 and have played professionally since 2025. 2026 has been their biggest year yet, with their first Australian show at Wonderland in Brisbane, a headline set at Lincoln University's Garden Party and UC's Reori Nights.
                </p>
                <p>
                  Known for high energy, open-format sets across Hip-Hop, R&amp;B, Pop, Afrobeats,
                  and Global Sounds with an ear on current club sounds like Baile Funk, Miami
                  Bass, and Jersey Club, they read the room and keep it moving.
                </p>
                <div className="button-row">
                  <button className="button button--primary" onClick={() => scrollTo("Contact")}>
                    Book Us
                  </button>
                  <a className="button button--outline" href="mailto:events@kavapyramids.com">
                    Email Us
                  </a>
                </div>
              </motion.div>
              <motion.div className="press__details accent-purple" {...revealProps(0.12, prefersReducedMotion)}>
                <SectionLabel>Known For</SectionLabel>
                {[
                  "High energy crowd engagement",
                  "Seamless mixing and transitions",
                  "Peak-time set experience",
                  "University and festival shows",
                  "International performance history",
                ].map((item) => <p key={item}><Sparkles size={14} />{item}</p>)}
                <SectionLabel>Genres</SectionLabel>
                <div className="genre-list">
                  {GENRES.map((genre) => <span key={genre}>{genre}</span>)}
                </div>
              </motion.div>
            </div>
          </Container>
        </section>

        <section className="trusted section section--compact accent-purple">
          <Container>
            <SectionHeading label="Trusted By" title="Stages That Know Our Energy" align="center" />
            <div className="trusted__grid">
              {trustedVenues.map((venue, index) => {
                const Tag = venue.website_url ? motion.a : motion.article;
                const linkProps = venue.website_url
                  ? { href: venue.website_url, target: "_blank", rel: "noopener noreferrer" }
                  : {};
                return (
                  <Tag
                    className={`trusted-card ${cycleAccent(index, CARD_ACCENTS)}`}
                    key={venue.name}
                    {...linkProps}
                    {...revealProps(index * 0.06, prefersReducedMotion)}
                  >
                    {venue.logo_url ? (
                      <img className="trusted-card__logo" src={venue.logo_url} alt={venue.name} />
                    ) : (
                      <div className="trusted-card__mark">{venue.initials}</div>
                    )}
                    <h3>{venue.name}</h3>
                    <p>{venue.type}</p>
                  </Tag>
                );
              })}
            </div>
          </Container>
        </section>

        <motion.section id="gig-history" className="section section--dark gig-history" {...sceneProps(0, prefersReducedMotion)}>
          <Container>
            <SectionHeading label="Gig History" title="Every Stage, Every City" />
            <div className="gig-history__grid">
              {VENUES.map((group, index) => (
                <motion.article className={cycleAccent(index, GIG_ACCENTS)} key={group.country} {...revealProps(index * 0.1, prefersReducedMotion)}>
                  <SectionLabel>{group.country}</SectionLabel>
                  {group.cities.map((city) => <p key={city}>{city}</p>)}
                </motion.article>
              ))}
            </div>
          </Container>
        </motion.section>

        <section id="contact" className="section contact">
          <Container narrow>
            <SectionHeading
              label="Contact"
              title="Book Kava & Pyramids"
              copy="We play clubs, festivals, university balls, 21sts, parties and private events across New Zealand, Australia and worldwide, and weddings on request. For bookings, event enquiries or press, send us the details below."
            />
            {formSent ? (
              <div className="form-success">
                <Sparkles />
                <h3>Enquiry Received</h3>
                <p>Thanks for reaching out. Your enquiry has been sent successfully and we'll get back to you as soon as possible.
                  You can also contact us directly via email if you have any urgent questions or additional information to share.
                </p>
                <a className="button button--primary" href="mailto:events@kavapyramids.com">Open Email</a>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                {/* Honeypot field — hidden from real users via CSS + off-screen positioning
                    and marked non-tabbable/non-autofillable. Real visitors never fill it in. */}
                <input
                  type="text"
                  name="website"
                  value={contactForm.website}
                  onChange={(event) => setContactForm({ ...contactForm, website: event.target.value })}
                  tabIndex="-1"
                  autoComplete="off"
                  aria-hidden="true"
                  style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", opacity: 0 }}
                />
                <div className="form-grid">
                  {[
                    ["name", "Your Name", "text", 120],
                    ["company", "Company / Venue (optional)", "text", 160],
                    ["event", "Event Type", "text", 160],
                    ["email", "Email Address", "email", 254],
                  ].map(([name, label, type, maxLength]) => (
                    <label key={name}>
                      <span>{label}</span>
                      <input
                        name={name}
                        type={type}
                        maxLength={maxLength}
                        required={name !== "company"}
                        value={contactForm[name]}
                        onChange={(event) => setContactForm({ ...contactForm, [name]: event.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <label className="form-message">
                  <span>Message</span>
                  <textarea
                    name="message"
                    rows="5"
                    required
                    maxLength={5000}
                    value={contactForm.message}
                    onChange={(event) => setContactForm({ ...contactForm, message: event.target.value })}
                  />
                </label>
                <button
                  className="button button--primary form-submit"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Sending..." : "Send Enquiry"}
                </button>
              </form>
            )}
            <div className="socials">
              {SOCIAL_LINKS.map((social) => (
                <a key={social.name} href={social.url} target="_blank" rel="noreferrer">
                  <SocialIcon name={social.name} />
                  {social.name}
                </a>
              ))}
            </div>
          </Container>
        </section>
      </main>

      <footer>
        <p className="wordmark">KAVA &amp; PYRAMIDS</p>
        <p>Christchurch, New Zealand · events@kavapyramids.com</p>
        <div className="footer__links">
          <a href={LINKTREE_URL} target="_blank" rel="noreferrer">Linktree</a>
          <a href="/privacy-policy">Privacy Policy</a>
          {SOCIAL_LINKS.map((s) => (
            <a key={s.name} href={s.url} target="_blank" rel="noreferrer">{s.name}</a>
          ))}
        </div>
        <small>© {new Date().getFullYear()} Kava &amp; Pyramids. All rights reserved.</small>
      </footer>
    </div>
  );
}

export default HomePage;
