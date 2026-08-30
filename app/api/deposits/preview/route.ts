import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { parseToastDepositsCsv } from "@/lib/toastDeposits";

export const runtime = "nodejs";

function inRange(date: string, start: string, end: string) {
    return date >= start && date <= end;
}

function dbDate(value: unknown) {
    if (value instanceof Date) {
        return value.toISOString().slice(0, 10);
    }

    return String(value).slice(0, 10);
}

export async function POST(request: Request) {
    try {
        const formData = await request.formData();
        const file = formData.get("file");
        const start = String(formData.get("start") ?? "");
        const end = String(formData.get("end") ?? "");

        if (!file || typeof file === "string") {
            return NextResponse.json(
                { error: "Please upload the Toast Payout Overview CSV." },
                { status: 400 }
            );
        }

        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
            start > end
        ) {
            return NextResponse.json(
                { error: "Please select a valid start and end date." },
                { status: 400 }
            );
        }

        const parsed = parseToastDepositsCsv(
            Buffer.from(await file.arrayBuffer())
        );

        const resolvedRows = await sql`
            SELECT
                store,
                business_date,
                credit_card_total,
                fees,
                cc_deposit
            FROM daily_sales
            WHERE business_date >= ${start}
              AND business_date <= ${end}
              AND (
                  credit_card_total IS NOT NULL OR
                  fees IS NOT NULL OR
                  cc_deposit IS NOT NULL
              )
        `;

        const resolvedKeys = new Set(
            resolvedRows
                .filter((row) =>
                    row.credit_card_total !== null &&
                    row.fees !== null &&
                    row.cc_deposit !== null
                )
                .map((row) => `${row.store}|${dbDate(row.business_date)}`)
        );

        const exactRowsInRange = parsed.exactRows.filter((row) =>
            inRange(row.date, start, end)
        );

        const ambiguityGroupsInRange = parsed.ambiguousGroups.filter((group) => {
            const isInRange = group.dates.some((date) =>
                inRange(date, start, end)
            );

            if (!isInRange) {
                return false;
            }

            return !group.dates.some((date) =>
                resolvedKeys.has(`${group.store}|${date}`)
            );
        });

        const rawAmbiguousRowsInRange = ambiguityGroupsInRange.reduce(
            (sum, group) => sum + group.rowCount,
            0
        );

        return NextResponse.json({
            ok: true,
            fileName: file.name,
            totalRows: parsed.totalRows,
            exactRowsInRange: exactRowsInRange.length,
            rawAmbiguousRowsInRange,
            ambiguityGroupsInRange,
            unknownLocations: parsed.unknownLocations,
        });
    } catch (error) {
        console.error("Toast payout preview failed:", error);

        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Could not read the Toast Payout Overview CSV.",
            },
            { status: 400 }
        );
    }
}
