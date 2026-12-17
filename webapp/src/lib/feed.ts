import { createServerFn } from "@tanstack/react-start";

const WHEELS = ["Low stakes", "Medium stakes", "High stakes", "Reward / punishment"];

export type FeedItem = { id: number; wheel: string; face: string; at: string };

export const listFeed = createServerFn({ method: "GET" }).handler(async (): Promise<FeedItem[]> => {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<{ id: number; wheel: string; face: string; at: string | Date }>`
    select id, wheel, face, created_at as at
    from public_spins
    where created_at > now() - interval '1 month'
    order by created_at desc
    limit 300
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    wheel: row.wheel,
    face: row.face,
    at: new Date(row.at).toISOString(),
  }));
});

export const recordSpin = createServerFn({ method: "POST" })
  .inputValidator((input: { wheel: string; face: string }) => {
    const wheel = String(input?.wheel ?? "").trim().slice(0, 40);
    const face = String(input?.face ?? "").trim().slice(0, 80);
    if (!WHEELS.includes(wheel) || !face) throw new Error("Not a public spin");
    return { wheel, face };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`insert into public_spins (wheel, face) values (${data.wheel}, ${data.face})`;
    await sql`delete from public_spins where created_at < now() - interval '1 month'`;
    return { ok: true as const };
  });
