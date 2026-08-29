import { NextResponse } from "next/server";
import { parseToastDepositsCsv } from "@/lib/toastDeposits";

export const runtime = "nodejs";

function inRange(date: string, start: string, end: string) {
    return date >= start && date <= end;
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

        const exactRowsInRange = parsed.exactRows.filter((row) =>
            inRange(row.date, start, end)
        );

        const ambiguityGroupsInRange = parsed.ambiguousGroups.filter((group) =>
            group.dates.some((date) => inRange(date, start, end))
        );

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
