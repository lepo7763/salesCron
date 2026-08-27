import ExcelJS from "exceljs";

type SalesRow = {
    store: string;
    business_date: string | Date;
    net_sales: number | string | null;
    tax: number | string | null;
    credit_card_total: number | string | null;
    refund_total: number | string | null;
    fees: number | string | null;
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
    if (value === null || value === undefined) {
        return null;
    }

    return Number(value);
}

export async function generateExcel(
    rows: SalesRow[],
    start: string,
    end: string
) {
    const workbook = new ExcelJS.Workbook();

    const dates = getDates(start, end);

    for (const store of ["N2", "N4", "N6"]) {
        const sheet = workbook.addWorksheet(store);

        // Map database rows by date
        const storeRows = rows.filter(
            (row) => row.store === store
        );

        const dataByDate = new Map<string, SalesRow>();

        for (const row of storeRows) {
            const key =
                row.business_date instanceof Date
                    ? dateKey(row.business_date)
                    : String(row.business_date).slice(0, 10);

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

        for (let i = 0; i < dates.length; i++) {
            const date = dates[i];

            // New week → write header
            if (weekStartRow === 0) {
                const header = sheet.getRow(currentRow);

                HEADERS.forEach((name, index) => {
                    header.getCell(index + 1).value = name;
                });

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
            const row = sheet.getRow(excelRow);

            const key = dateKey(date);
            const data = dataByDate.get(key);

            row.getCell(1).value = date;
            row.getCell(1).numFmt = "mmm d";

            if (data) {
                // B — Gross
                const netSales = numberValue(data.net_sales);
                const salesTax = numberValue(data.tax);

                row.getCell(2).value =
                    netSales !== null && salesTax !== null
                        ? netSales + salesTax
                        : null;
                        
                // G — CC DEP
                //
                // TEMPORARY candidate:
                // credit cards - refunds - fees
                const creditCard =
                    numberValue(data.credit_card_total);

                const refunds =
                    numberValue(data.refund_total);

                const fees =
                    numberValue(data.fees);

                row.getCell(7).value =
                    creditCard !== null &&
                    refunds !== null &&
                    fees !== null 
                        ? creditCard - refunds - fees 
                        : null;

                // H — Fees
                row.getCell(8).value = fees;

                // I — Waitr
                row.getCell(9).value =
                    numberValue(data.waitr);

                // J — DoorDash
                row.getCell(10).value =
                    numberValue(data.doordash);

                // K — Grubhub
                row.getCell(11).value =
                    numberValue(data.grubhub);

                // M - Employee Discount
                row.getCell(13).value =
                    numberValue(data.employee_discount);

                // N - Void Amount
                row.getCell(14).value =
                    numberValue(data.void_amount);
            }

            /*
             * Formulas stay present even when the DB row
             * is missing.
             *
             * IF(B="", "", ...) prevents closed/missing
             * dates from displaying 0 everywhere.
             */

            // C — TAX
            row.getCell(3).value = {
                formula:
                    `IF(B${excelRow}="","",D${excelRow}*0.1)`,
            };

            // D — NET
            row.getCell(4).value = {
                formula:
                    `IF(B${excelRow}="","",B${excelRow}/1.1)`,
            };

            // E — DEPOSIT intentionally blank

            // F — TOT CC
            row.getCell(6).value = {
                formula:
                    `IF(COUNTA(G${excelRow}:H${excelRow})=0,"",SUM(G${excelRow}:H${excelRow}))`,
            };

            // L — shortage
            row.getCell(12).value = {
                formula:
                    `IF(B${excelRow}="","",E${excelRow}+F${excelRow}+I${excelRow}+J${excelRow}+K${excelRow}-B${excelRow})`,
            };


            currentRow++;

            const isSaturday = date.getDay() === 6;
            const isLastDate = i === dates.length - 1;

            if (isSaturday || isLastDate) {
                const subtotalRow = currentRow;

                subtotalRows.push(subtotalRow);

                sheet.getCell(`A${subtotalRow}`).value =
                    "SUBTOTAL";

                sheet.getCell(`A${subtotalRow}`).font = {
                    bold: true,
                };

                // Sum B through L
                for (let col = 2; col <= 14; col++) {
                    const letter =
                        sheet.getColumn(col).letter;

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

        sheet.getCell(`A${totalRow}`).value = "TOTAL";

        sheet.getCell(`A${totalRow}`).font = {
            bold: true,
        };

        for (let col = 2; col <= 14; col++) {
            const letter = sheet.getColumn(col).letter;

            const subtotalRefs = subtotalRows
                .map((row) => `${letter}${row}`)
                .join(",");

            sheet.getCell(
                `${letter}${totalRow}`
            ).value = {
                formula: `SUM(${subtotalRefs})`,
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

        sheet.getColumn(2).numFmt = "$#,##0.00";
        sheet.getColumn(3).numFmt = "$#,##0.00";
        sheet.getColumn(4).numFmt = "$#,##0.00";
        sheet.getColumn(5).numFmt = "$#,##0.00";
        sheet.getColumn(6).numFmt = "$#,##0.00";
        sheet.getColumn(7).numFmt = "$#,##0.00";
        sheet.getColumn(8).numFmt = "$#,##0.00";
        sheet.getColumn(9).numFmt = "$#,##0.00";
        sheet.getColumn(10).numFmt = "$#,##0.00";
        sheet.getColumn(11).numFmt = "$#,##0.00";
        sheet.getColumn(12).numFmt = "$#,##0.00";
        sheet.getColumn(13).numFmt = "$#,##0.00";
        sheet.getColumn(14).numFmt = "$#,##0.00";

        sheet.views = [
            {
                state: "frozen",
                ySplit: 2,
            },
        ];
    }

    return workbook;
}