import { getDailySales } from "@/lib/getDailySales";
import { saveDailySales } from "@/lib/saveDailySales";
import { getYesterdayChicago } from "@/lib/date";
import { STORES } from "@/lib/stores";
import { saveSyncStatus } from "@/lib/saveSyncStatus";
import {
    clearSyncIssues,
    saveSyncIssue,
} from "@/lib/saveSyncIssues";

export const runtime = "nodejs";

export async function GET(request: Request) {
    const authHeader = request.headers.get("authorization");

    if (
        !process.env.CRON_SECRET ||
        authHeader !== `Bearer ${process.env.CRON_SECRET}`
    ) {
        return Response.json(
            { error: "Unauthorized" },
            { status: 401 }
        );
    }

    const { toastDate, sqlDate } = getYesterdayChicago();

    const results: Record<string, any> = {};

    for (const [storeName, store] of Object.entries(STORES)) {
        try {
            const sales = await getDailySales(
                store.exportId,
                toastDate
            );

            // Save all values that were successfully collected
            await saveDailySales(
                storeName,
                sqlDate,
                sales
            );

            // Clear issues from previous attempts
            await clearSyncIssues(
                storeName,
                sqlDate
            );

            // Save current field-level issues
            for (const issue of sales.issues) {
                await saveSyncIssue(
                    storeName,
                    sqlDate,
                    issue.field,
                    issue.message
                );
            }

            const status =
                sales.issues.length === 0
                    ? "saved"
                    : "partial";

            await saveSyncStatus(
                storeName,
                sqlDate,
                status
            );

            results[storeName] = {
                status,
                issues: sales.issues,
            };

        } catch (error) {
            console.error(
                `Failed to sync ${storeName}`,
                error
            );

            await saveSyncStatus(
                storeName,
                sqlDate,
                "failed",
                String(error)
            );

            results[storeName] = {
                status: "failed",
                error: String(error),
            };
        }
    }

    const allSucceeded = Object.values(results).every(
        (result) => result.status === "saved"
    );

    return Response.json({
        success: allSucceeded,
        toastDate,
        sqlDate,
        stores: results,
    });
}