import { generateInventoryExcel } from "@/lib/inventoryExcel";
import { getInventorySales } from "@/lib/getInventorySales";
import { saveInventorySales } from "@/lib/saveInventorySales";
import { STORES } from "@/lib/stores";

export const runtime = "nodejs";

function parseIsoDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
        ? date
        : null;
}

function getDates(start: Date, end: Date) {
    const dates: Array<{ sqlDate: string; toastDate: string }> = [];

    for (
        let time = start.getTime();
        time <= end.getTime();
        time += 24 * 60 * 60 * 1000
    ) {
        const sqlDate = new Date(time).toISOString().slice(0, 10);

        dates.push({
            sqlDate,
            toastDate: sqlDate.replaceAll("-", ""),
        });
    }

    return dates;
}

export async function POST(request: Request) {
    try {
        const body = await request.json() as {
            start?: unknown;
            end?: unknown;
        };
        const start = String(body.start ?? "");
        const end = String(body.end ?? "");
        const startDate = parseIsoDate(start);
        const endDate = parseIsoDate(end);

        if (!startDate || !endDate || startDate > endDate) {
            return Response.json(
                { error: "A valid start and end date are required." },
                { status: 400 }
            );
        }

        const dates = getDates(startDate, endDate);
        const storeEntries = Object.entries(STORES).sort(
            ([left], [right]) => left.localeCompare(right)
        );

        const locations = await Promise.all(
            storeEntries.map(async ([code, store]) => {
                try {
                    const inventory = await getInventorySales(
                        store.exportId,
                        dates
                    );

                    return {
                        code,
                        name: store.name,
                        rows: inventory.rows,
                        completedFiles: inventory.completedFiles,
                        failures: inventory.failures.map(
                            (failure) => ({
                                store: code,
                                location: store.name,
                                ...failure,
                            })
                        ),
                    };
                } catch (error) {
                    throw new Error(
                        `${code} (${store.name}): ${error instanceof Error ? error.message : String(error)}`
                    );
                }
            })
        );

        await saveInventorySales(locations);

        const workbook = generateInventoryExcel(locations);
        const buffer = await workbook.xlsx.writeBuffer();
        const failures = locations.flatMap(
            (location) => location.failures
        );

        return Response.json({
            fileName: `inventory-sold-${start}-to-${end}.xlsx`,
            workbookBase64: Buffer.from(buffer).toString("base64"),
            failures,
        });
    } catch (error) {
        console.error(error);

        return Response.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : String(error),
            },
            { status: 500 }
        );
    }
}
