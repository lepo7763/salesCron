import { sql } from "@/lib/db";
import { generateExcel } from "@/lib/generateExcel";

export const runtime = "nodejs";

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);

        const start = searchParams.get("start");
        const end = searchParams.get("end");

        if (!start || !end) {
            return Response.json(
                {
                    error:
                        "Both start and end dates are required",
                },
                { status: 400 }
            );
        }

        const rows = await sql`
            SELECT
                store,
                business_date,
                net_sales,
                tax,
                credit_card_total,
                refund_total,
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
            rows as any,
            start,
            end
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
            { error: String(error) },
            { status: 500 }
        );
    }
}