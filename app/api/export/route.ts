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

        const deposits = file && typeof file !== "string"
            ? parseToastDepositsCsv(
                  Buffer.from(await file.arrayBuffer())
              )
            : {
                  totalRows: 0,
                  exactRowCount: 0,
                  rawAmbiguousRowCount: 0,
                  exactRows: [],
                  feesByStoreDate: {},
                  ambiguousDateKeys: [],
                  ambiguousGroups: [],
                  unknownLocations: [],
                  inferredSettlementLagDays: null,
              };

        const manualValuesRaw = formData.get("manualPayoutValues");
        const manualValues = manualValuesRaw
            ? JSON.parse(String(manualValuesRaw)) as Record<string, {
                  date: string;
                payments: number | null;
                fees: number | null;
                payout: number | null;
              }>
            : {};

        for (const group of deposits.ambiguousGroups) {
            const manual = manualValues[group.id];

            if (!manual) {
                continue;
            }

            const values = [
                manual.payments,
                manual.fees,
                manual.payout,
            ];

            if (!/^\d{4}-\d{2}-\d{2}$/.test(manual.date)) {
                throw new Error(
                    `Enter a valid business date for ${group.store}.`
                );
            }

            const suppliedValues = values.filter(
                (value): value is number =>
                    value !== null && Number.isFinite(value)
            );

            if (values.some((value) => value !== null && !Number.isFinite(value))) {
                throw new Error(
                    `Enter valid money values for ${group.store} ${manual.date}.`
                );
            }

            if (suppliedValues.length < 2) {
                throw new Error(
                    `Enter any two of TOT CC, Fees, and CC DEP. for ${group.store} ${manual.date}.`
                );
            }

            if (manual.payments === null) {
                manual.payments = manual.fees! + manual.payout!;
            } else if (manual.fees === null) {
                manual.fees = manual.payments - manual.payout!;
            } else if (manual.payout === null) {
                manual.payout = manual.payments - manual.fees;
            }

            const payments = manual.payments;
            const fees = manual.fees;
            const payout = manual.payout;

            if (payments === null || fees === null || payout === null) {
                throw new Error(
                    `Could not calculate all payout values for ${group.store} ${manual.date}.`
                );
            }

            const amountsMatch =
                Math.abs(payments - (fees + payout)) <= 0.01;

            if (!amountsMatch) {
                throw new Error(
                    `TOT CC must equal Fees plus CC DEP. for ${group.store} ${manual.date}.`
                );
            }

            const key = `${group.store}|${manual.date}`;

            await sql`
                UPDATE daily_sales
                SET
                    credit_card_total = ${payments},
                    fees = ${fees},
                    cc_deposit = ${payout},
                    synced_at = NOW()
                WHERE store = ${group.store}
                  AND business_date = ${manual.date}
            `;

            deposits.feesByStoreDate[key] = fees;
            deposits.ambiguousDateKeys = deposits.ambiguousDateKeys.filter(
                (dateKey) => dateKey !== key
            );
        }

        for (const row of deposits.exactRows) {
            await sql`
                UPDATE daily_sales
                SET
                    credit_card_total = ${row.payments},
                    fees = ${row.fees},
                    cc_deposit = ${row.payout},
                    synced_at = NOW()
                WHERE store = ${row.store}
                  AND business_date = ${row.date}
            `;
        }

        const rows = await sql`
            SELECT
                store,
                business_date,
                total_amount,
                net_sales,
                tax,
                credit_card_total,
                fees,
                cc_deposit,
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
