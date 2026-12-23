import type { PoolClient } from "pg";
export async function deliver(
  db: Pick<PoolClient, "query">,
  send: (m: { recipient: string; subject: string; body: string }) => Promise<string>,
) {
  const jobs = await db.query(
    "update hiring_mail set state='Sending',attempts=attempts+1 where id in (select id from hiring_mail where state='Queued' and due<=now() order by due limit 10 for update skip locked) returning *",
  );
  for (const job of jobs.rows) {
    try {
      const receipt = await send(job);
      await db.query("update hiring_mail set state='Accepted',receipt=$2 where id=$1", [
        job.id,
        receipt,
      ]);
    } catch (error) {
      const code = (error as { responseCode?: number }).responseCode || 0;
      const retry = code >= 400 && code < 500 && job.attempts < 4;
      await db.query(
        "update hiring_mail set state=$2,due=now()+interval '10 minutes' where id=$1",
        [job.id, retry ? "Queued" : "Review required"],
      );
    }
  }
}
