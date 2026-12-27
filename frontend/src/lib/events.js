// Sorting and photo picking for the homepage events section.
const timeOf = (event) => {
  const time = new Date(event.sort_date ?? event.date).getTime();
  return Number.isNaN(time) ? null : time;
};

// Undated events always go last.
const byDate = (direction) => (a, b) => {
  const [timeA, timeB] = [timeOf(a), timeOf(b)];
  if (timeA === null || timeB === null) return (timeA === null) - (timeB === null);
  return (timeA - timeB) * direction;
};

// next: the soonest upcoming show. upcoming: the rest. past: newest first.
export function splitEvents(events) {
  const [next = null, ...upcoming] = events.filter((event) => event.status === "upcoming").sort(byDate(1));
  const past = events.filter((event) => event.status === "past").sort(byDate(-1));
  return { next, upcoming, past };
}

// The banner photo: the newest gallery from the same venue, else the newest
// gallery we have. Galleries arrive newest first. They match a show on date and
// name, because two shows can fall on the same date.
export function pickPoster(event, past, galleries) {
  const showFor = (gallery) =>
    past.find((show) => show.sort_date === gallery.event_date && show.title === gallery.event_name);
  const gallery = galleries.find((item) => showFor(item)?.location === event.location) ?? galleries[0];
  if (!gallery?.cover) return null;
  return { url: gallery.cover.photo_url, credit: showFor(gallery)?.photographer_name ?? null };
}
