import { sql } from "@/lib/db";

export async function clearSyncIssues(
    store: string,
    date: string
) {
    await sql`
        DELETE FROM sync_issues
        WHERE store = ${store}
          AND business_date = ${date}
    `;
}

export async function saveSyncIssue(
    store: string,
    date: string,
    field: string,
    message: string
) {
    await sql`
        INSERT INTO sync_issues (
            store,
            business_date,
            field_name,
            message
        )
        VALUES (
            ${store},
            ${date},
            ${field},
            ${message}
        )

        ON CONFLICT (
            store,
            business_date,
            field_name
        )

        DO UPDATE SET
            message = EXCLUDED.message,
            updated_at = NOW()
    `;
}