import { sql } from "@/lib/db";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);

    const start = searchParams.get("start");
    const end = searchParams.get("end");

    if (!start || !end) {
        return Response.json(
            { error: "Missing date range" },
            { status: 400 }
        );
    }

    const failed = await sql`
        SELECT
            store,
            business_date,
            error
        FROM sync_status
        WHERE business_date >= ${start}
          AND business_date <= ${end}
          AND status = 'failed'
        ORDER BY business_date, store
    `;

    return Response.json({
        failed,
    });
}