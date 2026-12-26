import { createHash } from "node:crypto";
export async function calendar(
  action: string,
  id: string,
  fields: Record<string, string>,
  email: string,
  http = fetch,
) {
  const env = process.env;
  const calendarId = env["GOOGLE_CALENDAR_ID"];
  if (
    !calendarId ||
    !env["GOOGLE_REFRESH_TOKEN"] ||
    !env["GOOGLE_CLIENT_SECRET"] ||
    !env["GOOGLE_CLIENT_ID"]
  )
    throw Error("Calendar OAuth not configured");
  const token = async () => {
    const response = await http("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: env["GOOGLE_CLIENT_ID"]!,
        client_secret: env["GOOGLE_CLIENT_SECRET"]!,
        refresh_token: env["GOOGLE_REFRESH_TOKEN"]!,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error("Reconnect Google Calendar");
    const t = (await response.json()).access_token;
    if (!t) throw Error("Missing access token");
    return t;
  };
  let access = await token();
  const api = async (path: string, method = "GET", body?: object) => {
    const request = () =>
      http("https://www.googleapis.com/calendar/v3/" + path, {
        method,
        signal: AbortSignal.timeout(12000),
        headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    let res = await request();
    if (res.status === 401) {
      access = await token();
      res = await request();
    }
    return res;
  };
  const event = createHash("sha256").update(id).digest("hex");
  const base = "calendars/" + encodeURIComponent(calendarId) + "/events";
  const url = base + "/" + event;
  if (action === "Cancel") {
    const r = await api(url + "?sendUpdates=all", "DELETE");
    if (!r.ok && r.status !== 410) throw Error("Cancellation failed");
    return { event, meet: "" };
  }
  let r = await api(url);
  if ((action === "Schedule" && r.status === 404) || (action === "Reschedule" && r.ok)) {
    const rawStart = fields["Start UTC"]!.trim();
    const start = new Date(/([zZ]|[+-]\d{2}:?\d{2})$/.test(rawStart) ? rawStart : rawStart + "Z");
    const minutes = Number(fields["Minutes"]);
    const end = new Date(+start + minutes * 60000);
    if (
      Number.isNaN(start.getTime()) ||
      !Number.isFinite(minutes) ||
      !(start.getTime() > Date.now() && end > start && +end - +start <= 14400000)
    )
      throw Error("Choose a future slot of up to four hours");
    const timeMin = start.toISOString(),
      timeMax = end.toISOString();
    const interviewer = fields["Interviewer email"]!;
    const free = await api("freeBusy", "POST", { timeMin, timeMax, items: [{ id: interviewer }] });
    if (!free.ok || (await free.json()).calendars?.[interviewer]?.busy?.length !== 0)
      throw Error("Interviewer unavailable or availability unknown");
    const create = action === "Schedule";
    r = await api(
      (create ? base : url) + "?conferenceDataVersion=1&sendUpdates=all",
      create ? "POST" : "PATCH",
      {
        ...(create
          ? {
              id: event,
              conferenceData: {
                createRequest: {
                  requestId: event,
                  conferenceSolutionKey: { type: "hangoutsMeet" },
                },
              },
            }
          : {}),
        summary: "Unity interview",
        start: { dateTime: timeMin },
        end: { dateTime: timeMax },
        attendees: [{ email }, { email: interviewer }],
      },
    );
    if (r.status === 409) r = await api(url);
  }
  if (!r.ok) throw Error("Calendar event unavailable");
  const data = await r.json();
  if (
    data.id !== event ||
    data.status !== "confirmed" ||
    !data.attendees?.some((x: { email: string }) => x.email === email) ||
    !data.start?.dateTime
  )
    throw Error("Check authoritative event");
  if (!data.hangoutLink?.startsWith("https://meet.google.com/"))
    throw Error("Meet not ready. Retry to reconcile the same event.");
  return { event, meet: String(data.hangoutLink), start: String(data.start.dateTime) };
}
