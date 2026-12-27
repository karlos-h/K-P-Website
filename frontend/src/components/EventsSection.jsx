import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { pickPoster, splitEvents } from "../lib/events";
import { revealProps } from "../lib/motion";

const RECENT_COUNT = 3;

function TicketLink({ event, className = "" }) {
  if (!event.ticket_url) return null;
  return (
    <a className={`button button--primary ${className}`} href={event.ticket_url} target="_blank" rel="noopener noreferrer">
      Buy Tickets
    </a>
  );
}

function NextShow({ event, poster }) {
  const reduceMotion = useReducedMotion();
  const [, day, monthYear] = /^(\d{1,2}) (.+)$/.exec(event.date ?? "") ?? [];
  return (
    <motion.article className="next-show accent-purple" {...revealProps(0, reduceMotion)}>
      {poster && <img className="next-show__photo" src={poster.url} alt="" />}
      <div className="next-show__date">
        {day ? <><strong>{day}</strong><span>{monthYear}</span></> : <span>{event.date}</span>}
      </div>
      <div className="next-show__details">
        <p className="section-label">Next Up</p>
        <h2>{event.title}</h2>
        <p>{[event.location, event.performance_time].filter(Boolean).join(" · ")}</p>
      </div>
      <TicketLink event={event} />
      {poster?.credit && <small className="next-show__credit">Photo by {poster.credit}</small>}
    </motion.article>
  );
}

function ShowRow({ event }) {
  return (
    <li className="show-row">
      <span className="show-row__date">{event.date}</span>
      <div>
        <h4>{event.title}</h4>
        <p>{event.location}</p>
      </div>
      <span className="show-row__time">{event.performance_time}</span>
      {event.status === "upcoming" && <TicketLink event={event} className="button--small" />}
    </li>
  );
}

export default function EventsSection({ events, galleries, loading, failed }) {
  const [showAll, setShowAll] = useState(false);
  const { next, upcoming, past } = useMemo(() => splitEvents(events), [events]);
  const poster = useMemo(() => (next ? pickPoster(next, past, galleries) : null), [next, past, galleries]);

  return (
    <section id="events" className="section section--dark events">
      <div className="container">
        {next && <NextShow event={next} poster={poster} />}
        {!next && !loading && (
          <p className="events__empty">
            {failed
              ? "Our shows aren't loading right now. Refresh the page to try again."
              : "No upcoming shows listed right now. Check back soon, or book us for yours."}
          </p>
        )}

        {upcoming.length > 0 && (
          <>
            <div className="events__heading"><h3 className="section-label">Also Coming Up</h3></div>
            <ul className="show-list">{upcoming.map((event) => <ShowRow event={event} key={event.id} />)}</ul>
          </>
        )}

        {past.length > 0 && (
          <>
            <div className="events__heading">
              <h3 className="section-label accent-white">Recent Shows</h3>
              {past.length > RECENT_COUNT && (
                <button className="text-link" onClick={() => setShowAll((open) => !open)} aria-expanded={showAll}>
                  {showAll ? "Show less" : `See all ${past.length}`}
                </button>
              )}
            </div>
            <ul className={`show-list show-list--past${showAll ? " show-list--scroll" : ""}`} tabIndex={showAll ? 0 : undefined}>
              {(showAll ? past : past.slice(0, RECENT_COUNT)).map((event) => <ShowRow event={event} key={event.id} />)}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
