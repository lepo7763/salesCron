import { getDailySales } from "@/lib/getDailySales";
import { saveDailySales } from "@/lib/saveDailySales";
import { getYesterdayChicago } from "@/lib/date";
import { STORES } from "@/lib/stores";
import { saveSyncStatus } from "@/lib/saveSyncStatus";

export const runtime = "nodejs";

export async function GET(request: Request) {
    const authHeader = request.headers.get("authorization");

    if (
        process.env.CRON_SECRET &&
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

            await saveDailySales(
                storeName,
                sqlDate,
                sales
            );

            await saveSyncStatus(
                storeName,
                sqlDate,
                "saved"
            );

            results[storeName] = {
                status: "saved",
            };
        } catch (error) {
            console.error(
                `Failed to sync ${storeName}:`,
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