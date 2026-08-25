import { sql } from "@/lib/db";

export async function saveSyncStatus(
    store: string,
    date: string,
    status: "saved" | "partial" | "failed",
    error: string | null = null
) {
    await sql`
        INSERT INTO sync_status (
            store,
            business_date,
            status,
            error
        )
        VALUES (
            ${store},
            ${date},
            ${status},
            ${error}
        )

        ON CONFLICT (store, business_date)
        DO UPDATE SET
            status = EXCLUDED.status,
            error = EXCLUDED.error,
            updated_at = NOW()
    `;
}