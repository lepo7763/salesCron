import { sql } from "@/lib/db";
import { generateExcel } from "@/lib/generateExcel";
import { parseToastDepositsCsv } from "@/lib/toastDeposits";

export const runtime = "nodejs";

function validDate(value: string) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export async function POST(request: Request) {
    try {
        const formData = await request.formData();

        const start = String(formData.get("start") ?? "");
        const end = String(formData.get("end") ?? "");
        const file = formData.get("file");

        if (
            !validDate(start) ||
            !validDate(end) ||
            start > end
        ) {
            return Response.json(
                {
                    error:
                        "A valid start and end date are required.",
                },
                { status: 400 }
            );
        }

        if (!file || typeof file === "string") {
            return Response.json(
                {
                    error:
                        "Please upload the Toast Payout Overview CSV.",
                },
                { status: 400 }
            );
        }

        const depositsBuffer = Buffer.from(
            await file.arrayBuffer()
        );

        const deposits =
            parseToastDepositsCsv(depositsBuffer);

        for (const row of deposits.exactRows) {
            await sql`
                UPDATE daily_sales
                SET
                    credit_card_total = ${row.payments},
                    fees = ${row.fees},
                    synced_at = NOW()
                WHERE store = ${row.store}
                  AND business_date = ${row.date}
            `;
        }

        const rows = await sql`
            SELECT
                store,
                business_date,
                net_sales,
                tax,
                credit_card_total,
                fees,
                doordash,
                grubhub,
                waitr,
                employee_discount,
                void_amount
            FROM daily_sales
            WHERE business_date >= ${start}
              AND business_date <= ${end}
            ORDER BY business_date, store
        `;

        const workbook = await generateExcel(
            rows as unknown as Parameters<
                typeof generateExcel
            >[0],
            start,
            end,
            deposits
        );

        const buffer =
            await workbook.xlsx.writeBuffer();

        return new Response(
            Buffer.from(buffer),
            {
                headers: {
                    "Content-Type":
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",

                    "Content-Disposition":
                        `attachment; filename="sales-${start}-to-${end}.xlsx"`,
                },
            }
        );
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
