import { getDailySales } from "@/lib/getDailySales";
import { saveDailySales } from "@/lib/saveDailySales";
import { getYesterdayChicago } from "@/lib/date";
import { STORES } from "@/lib/stores";

export const runtime = "nodejs";

export async function GET(request: Request) {
    // Protect the cron endpoint
    if (process.env.CRON_SECRET) {
        const authHeader = request.headers.get("authorization");

        if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
            return Response.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }
    }

    const { toastDate, sqlDate } = getYesterdayChicago();

    const results: Record<string, any> = {};

    for (const [storeName, store] of Object.entries(STORES)) {
        try {
            // Download + calculate yesterday's Toast data
            const sales = await getDailySales(
                store.exportId,
                toastDate
            );

            // Save/update the database row
            await saveDailySales(
                storeName,
                sqlDate,
                sales
            );

            results[storeName] = {
                status: "saved",
                sales,
            };

        } catch (error) {
            console.error(
                `Failed to sync ${storeName}:`,
                error
            );

            results[storeName] = {
                status: "failed",
                error: String(error),
            };
        }
    }

    return Response.json({
        success: true,
        toastDate,
        sqlDate,
        stores: results,
    });
}