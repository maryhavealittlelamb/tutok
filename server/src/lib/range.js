import { z } from "zod";
import { HttpError, parse } from "./http.js";

const rangeSchema = z.object({
  from: z.string().datetime("from must be an ISO date-time"),
  to: z.string().datetime("to must be an ISO date-time"),
});

// Reads ?from=&to= from a query string. The browser sends its own local day or week boundaries,
// so "today" and "this week" match the viewer's time zone.
export function parseRange(query, maxDays) {
  const { from, to } = parse(rangeSchema, query);
  const span = Date.parse(to) - Date.parse(from);
  if (!(span > 0) || span > maxDays * 24 * 60 * 60 * 1000) {
    throw new HttpError(400, `Choose a range of up to ${maxDays} days`);
  }
  return { from, to };
}
