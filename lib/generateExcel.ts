import ExcelJS from "exceljs";

import {
    storeDateKey,
    type ToastDepositsResult,
} from "@/lib/toastDeposits";

type SalesRow = {
    store: string;
    business_date: string | Date;
    total_amount: number | string | null;
    net_sales: number | string | null;
    tax: number | string | null;
    credit_card_total: number | string | null;
    fees: number | string | null;
    cc_deposit: number | string | null;
    doordash: number | string | null;
    grubhub: number | string | null;
    waitr: number | string | null;

    employee_discount: number | string | null;
    void_amount: number | string | null;
};

const HEADERS = [
    "DATE",
    "GROSS",
    "TAX",
    "NET",
    "DEPOSIT",
    "TOT CC",
    "CC DEP.",
    "FEES",
    "WAITR",
    "DDASH",
    "GHUB",
    "SHORTAGE",
    "EMPLOYEE DISCOUNT",
    "VOIDS",
];

function dateKey(date: Date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");

    return `${y}-${m}-${d}`;
}

function getDates(start: string, end: string) {
    const dates: Date[] = [];

    const current = new Date(`${start}T12:00:00`);
    const last = new Date(`${end}T12:00:00`);

    while (current <= last) {
        dates.push(new Date(current));
        current.setDate(current.getDate() + 1);
    }

    return dates;
}

function numberValue(value: unknown) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return null;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed)
        ? parsed
        : null;
}

function roundMoney(value: number) {
    return Math.round(
        (value + Number.EPSILON) * 100
    ) / 100;
}

function markUnresolved(
    cell: ExcelJS.Cell,
    note: string
) {
    cell.value = null;

    cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
            argb: "FFFFE699",
        },
    };

    cell.note = note;
}

function ambiguityNote(
    deposits: ToastDepositsResult,
    store: string,
    date: string
) {
    const groups =
        deposits.ambiguousGroups.filter(
            (group) =>
                group.store === store &&
                group.dates.includes(date)
        );

    if (groups.length === 0) {
        return (
            "Toast Payout Overview did not provide a normal single-day processing-fee " +
            "match for this sales date. Manual review is required."
        );
    }

    const details = groups
        .map((group) => {
            const dates =
                group.dates.join(", ");

            return (
                `Toast exported a multi-day sales period affecting ${dates}. ` +
                `Unassigned fees: $${group.fees.toFixed(2)}. ` +
                `Sales period: ${group.salesPeriodStart} to ${group.salesPeriodEnd}.`
            );
        })
        .join("\n");

    return (
        "Processing fee could not be assigned safely to this date.\n" +
        details +
        "\nManual review is required."
    );
}

export async function generateExcel(
    rows: SalesRow[],
    start: string,
    end: string,
    deposits: ToastDepositsResult
) {
    const workbook = new ExcelJS.Workbook();

    const dates = getDates(start, end);
    const ambiguousKeys =
        new Set(deposits.ambiguousDateKeys);

    for (const store of ["N2", "N4", "N6"]) {
        const sheet = workbook.addWorksheet(store);

        // Map database rows by date
        const storeRows = rows.filter(
            (row) => row.store === store
        );

        const dataByDate =
            new Map<string, SalesRow>();

        for (const row of storeRows) {
            const key =
                row.business_date instanceof Date
                    ? dateKey(row.business_date)
                    : String(
                          row.business_date
                      ).slice(0, 10);

            dataByDate.set(key, row);
        }

        // -----------------------
        // TITLE
        // -----------------------

        sheet.mergeCells("A1:N1");

        sheet.getCell("A1").value =
            `${store} SALES — ${start} to ${end}`;

        sheet.getCell("A1").font = {
            bold: true,
            size: 16,
        };

        sheet.getCell("A1").alignment = {
            horizontal: "center",
        };

        let currentRow = 3;
        let weekStartRow = 0;

        const subtotalRows: number[] = [];

        // -----------------------
        // CREATE WEEKS
        // -----------------------

        for (
            let i = 0;
            i < dates.length;
            i++
        ) {
            const date = dates[i];

            // New week → write header
            if (weekStartRow === 0) {
                const header =
                    sheet.getRow(currentRow);

                HEADERS.forEach(
                    (name, index) => {
                        header.getCell(
                            index + 1
                        ).value = name;
                    }
                );

                header.font = {
                    bold: true,
                };

                header.alignment = {
                    horizontal: "center",
                };

                currentRow++;

                weekStartRow = currentRow;
            }

            const excelRow = currentRow;
            const row =
                sheet.getRow(excelRow);

            const key = dateKey(date);
            const data =
                dataByDate.get(key);

            row.getCell(1).value = date;
            row.getCell(1).numFmt = "mmm d";

            let creditCard: number | null = null;

            if (data) {
                // B — Gross includes sales, tax, tips, and gratuity.
                row.getCell(2).value =
                    numberValue(data.total_amount);

                // F — TOT CC
                //
                // This comes from the Toast Payout Overview
                // saved during the export request.
                creditCard =
                    numberValue(
                        data.credit_card_total
                    );

                row.getCell(6).value =
                    creditCard;

                // I — Waitr
                row.getCell(9).value =
                    numberValue(
                        data.waitr
                    );

                // J — DoorDash
                row.getCell(10).value =
                    numberValue(
                        data.doordash
                    );

                // K — Grubhub
                row.getCell(11).value =
                    numberValue(
                        data.grubhub
                    );

                // M — Employee Discount
                row.getCell(13).value =
                    numberValue(
                        data.employee_discount
                    );

                // N — Void Amount
                row.getCell(14).value =
                    numberValue(
                        data.void_amount
                    );
            }

            // -----------------------
            // TOAST DEPOSITS FEES
            // -----------------------

            if (data) {
                const depositKey =
                    storeDateKey(
                        store,
                        key
                    );

                const isAmbiguous =
                    ambiguousKeys.has(
                        depositKey
                    );

                const hasExactFee =
                    Object.prototype.hasOwnProperty.call(
                        deposits.feesByStoreDate,
                        depositKey
                    );

                if (deposits.totalRows === 0) {
                    // No Toast CSV was attached for this export.
                    // Preserve the values already stored in the DB.
                    row.getCell(7).value =
                        numberValue(
                            data.cc_deposit
                        );
                    row.getCell(8).value =
                        numberValue(
                            data.fees
                        );
                } else if (isAmbiguous) {
                    const note =
                        ambiguityNote(
                            deposits,
                            store,
                            key
                        );

                    markUnresolved(
                        row.getCell(7),
                        note
                    );

                    markUnresolved(
                        row.getCell(8),
                        note
                    );
                } else if (hasExactFee) {
                    const fees =
                        numberValue(data.fees) ??
                        deposits.feesByStoreDate[depositKey];

                    // H — FEES
                    row.getCell(8).value =
                        fees;

                    // G — CC DEP.
                    //
                    row.getCell(7).value =
                        numberValue(data.cc_deposit) ??
                        (creditCard !== null
                            ? roundMoney(creditCard - fees)
                            : null);
                } else if (
                    creditCard !== null &&
                    Math.abs(creditCard) >
                        0.005
                ) {
                    // A credit-card total exists but the
                    // uploaded deposits report has no
                    // single-date fee row for this date.
                    // Do not silently treat that as $0.
                    const note =
                        ambiguityNote(
                            deposits,
                            store,
                            key
                        );

                    markUnresolved(
                        row.getCell(7),
                        note
                    );

                    markUnresolved(
                        row.getCell(8),
                        note
                    );
                }
            }

            /*
             * Formulas stay present even when the DB row
             * is missing.
             *
             * IF(B="", "", ...) prevents closed/missing
             * dates from displaying 0 everywhere.
             */

            // C — TAX and D — NET come directly from Toast SFTP fields.
            if (data) {
                row.getCell(3).value = numberValue(data.tax);
                row.getCell(4).value = numberValue(data.net_sales);
            }

            // E — DEPOSIT intentionally blank

            // F — TOT CC is populated directly above
            // from daily_sales.credit_card_total.

            // L — shortage
            row.getCell(12).value = {
                formula:
                    `IF(B${excelRow}="","",E${excelRow}+F${excelRow}+I${excelRow}+J${excelRow}+K${excelRow}-B${excelRow})`,
            };

            currentRow++;

            const isSaturday =
                date.getDay() === 6;

            const isLastDate =
                i === dates.length - 1;

            if (
                isSaturday ||
                isLastDate
            ) {
                const subtotalRow =
                    currentRow;

                subtotalRows.push(
                    subtotalRow
                );

                sheet.getCell(
                    `A${subtotalRow}`
                ).value = "SUBTOTAL";

                sheet.getCell(
                    `A${subtotalRow}`
                ).font = {
                    bold: true,
                };

                // Sum B through N
                for (
                    let col = 2;
                    col <= 14;
                    col++
                ) {
                    const letter =
                        sheet.getColumn(
                            col
                        ).letter;

                    sheet.getCell(
                        `${letter}${subtotalRow}`
                    ).value = {
                        formula:
                            `SUM(${letter}${weekStartRow}:${letter}${subtotalRow - 1})`,
                    };

                    sheet.getCell(
                        `${letter}${subtotalRow}`
                    ).font = {
                        bold: true,
                    };
                }

                currentRow += 2;

                weekStartRow = 0;
            }
        }

        // -----------------------
        // GRAND TOTAL
        // -----------------------

        const totalRow = currentRow;

        sheet.getCell(
            `A${totalRow}`
        ).value = "TOTAL";

        sheet.getCell(
            `A${totalRow}`
        ).font = {
            bold: true,
        };

        for (
            let col = 2;
            col <= 14;
            col++
        ) {
            const letter =
                sheet.getColumn(col).letter;

            const subtotalRefs =
                subtotalRows
                    .map(
                        (row) =>
                            `${letter}${row}`
                    )
                    .join(",");

            sheet.getCell(
                `${letter}${totalRow}`
            ).value = {
                formula:
                    `SUM(${subtotalRefs})`,
            };

            sheet.getCell(
                `${letter}${totalRow}`
            ).font = {
                bold: true,
            };
        }

        // -----------------------
        // FORMATTING
        // -----------------------

        sheet.columns = [
            { width: 12 }, // Date
            { width: 14 }, // Gross
            { width: 12 }, // Tax
            { width: 14 }, // Net
            { width: 14 }, // Deposit
            { width: 14 }, // Tot CC
            { width: 14 }, // CC Dep
            { width: 12 }, // Fees
            { width: 12 }, // Waitr
            { width: 12 }, // DD
            { width: 12 }, // GH
            { width: 14 }, // shortage
            { width: 18 }, // Employee Discount
            { width: 14 }, // Voids
        ];

        for (
            let col = 2;
            col <= 14;
            col++
        ) {
            sheet.getColumn(
                col
            ).numFmt = "$#,##0.00";
        }

        sheet.views = [
            {
                state: "frozen",
                ySplit: 2,
            },
        ];
    }

    return workbook;
}
