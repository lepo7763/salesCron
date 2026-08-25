import { getDailySales } from "@/lib/getDailySales";
import { saveDailySales } from "@/lib/saveDailySales";
import { STORES } from "@/lib/stores";

export const runtime = "nodejs";

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const date = searchParams.get("date");

        if (!date) {
            return Response.json(
                { error: "Missing date" },
                { status: 400 }
            );
        }

        const results: Record<string, any> = {};

        for (const [storeName, store] of Object.entries(STORES)) {
            const sales = await getDailySales(
                store.exportId,
                date
            );

            await saveDailySales(
                storeName,
                date,
                sales
            );

            results[storeName] = sales;
        }

        return Response.json({
            success: true,
            date,
            stores: results,
        });
    } catch (error) {
        console.error(error);

        return Response.json(
            { error: String(error) },
            { status: 500 }
        );
    }
}