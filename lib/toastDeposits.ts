import { parse } from "csv-parse/sync";

export const LOCATION_TO_STORE: Record<string, string> = {
    "929 South Wilson Avenue": "N2",
    "2951 SpringHill Avenue": "N4",
    "1866 Dauphin Island Parkway": "N6",
};

export type ExactDepositRow = {
    store: string;
    location: string;
    date: string;
    payments: number;
    fees: number;
    payout: number;
};

export type AmbiguousDepositGroup = {
    id: string;
    store: string;
    location: string;

    // The single business date inferred from the normal payout
    // settlement pattern. We use this only to identify which
    // workbook row should be flagged; we do NOT assign the fee.
    dates: string[];

    salesDateLabel: string;
    fees: number;
    payout: number;
    payments: number;
    rowCount: number;

    settledDate: string;
    salesPeriodStart: string;
    salesPeriodEnd: string;
};

export type ToastDepositsResult = {
    totalRows: number;
    exactRowCount: number;
    rawAmbiguousRowCount: number;
    exactRows: ExactDepositRow[];
    feesByStoreDate: Record<string, number>;
    ambiguousDateKeys: string[];
    ambiguousGroups: AmbiguousDepositGroup[];
    unknownLocations: string[];
    inferredSettlementLagDays: number | null;
};

type RawPayoutRow = {
    store: string;
    location: string;
    settledDate: string;
    startDate: string;
    endDate: string;
    salesPeriodStart: string;
    salesPeriodEnd: string;
    fees: number;
    payout: number;
    payments: number;
    durationHours: number;
};

const REQUIRED_COLUMNS = [
    "Settled date",
    "Location",
    "Sales period start",
    "Sales period end",
    "Payments",
    "Fees",
    "Payout",
];

export function storeDateKey(store: string, date: string) {
    return `${store}|${date}`;
}

function parseMoney(value: unknown) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return 0;
    }

    const raw = String(value).trim();
    const negative =
        raw.startsWith("(") &&
        raw.endsWith(")");

    const cleaned =
        raw.replace(/[$,()]/g, "");

    const parsed = Number(cleaned);

    if (!Number.isFinite(parsed)) {
        throw new Error(
            `Invalid money value: ${raw}`
        );
    }

    return negative ? -parsed : parsed;
}

function parseToastDate(value: string) {
    const match = value
        .trim()
        .match(
            /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
        );

    if (!match) {
        throw new Error(
            `Invalid Toast date: ${value}`
        );
    }

    const [, month, day, year] =
        match;

    return (
        `${year}-` +
        `${month.padStart(2, "0")}-` +
        `${day.padStart(2, "0")}`
    );
}

function parseToastDateTime(value: string) {
    const match = value
        .trim()
        .match(
            /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})$/
        );

    if (!match) {
        throw new Error(
            `Invalid Toast date/time: ${value}`
        );
    }

    const [
        ,
        month,
        day,
        year,
        hour,
        minute,
        second,
    ] = match;

    const isoDate =
        `${year}-` +
        `${month.padStart(2, "0")}-` +
        `${day.padStart(2, "0")}`;

    // Parse as UTC only so date arithmetic is not affected
    // by the server's timezone.
    const timestamp = Date.UTC(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        Number(second)
    );

    return {
        date: isoDate,
        timestamp,
    };
}

function addDays(
    isoDate: string,
    amount: number
) {
    const [year, month, day] =
        isoDate.split("-").map(Number);

    const timestamp = Date.UTC(
        year,
        month - 1,
        day
    );

    const next = new Date(
        timestamp +
            amount * 24 * 60 * 60 * 1000
    );

    return [
        next.getUTCFullYear(),
        String(
            next.getUTCMonth() + 1
        ).padStart(2, "0"),
        String(
            next.getUTCDate()
        ).padStart(2, "0"),
    ].join("-");
}

function differenceInCalendarDays(
    later: string,
    earlier: string
) {
    const toTime = (value: string) => {
        const [year, month, day] =
            value.split("-").map(Number);

        return Date.UTC(
            year,
            month - 1,
            day
        );
    };

    return Math.round(
        (toTime(later) -
            toTime(earlier)) /
            (24 * 60 * 60 * 1000)
    );
}

function roundMoney(value: number) {
    return (
        Math.round(
            (value + Number.EPSILON) *
                100
        ) / 100
    );
}

function mode(values: number[]) {
    if (values.length === 0) {
        return null;
    }

    const counts =
        new Map<number, number>();

    for (const value of values) {
        counts.set(
            value,
            (counts.get(value) ?? 0) + 1
        );
    }

    let bestValue = values[0];
    let bestCount = 0;

    for (const [
        value,
        count,
    ] of counts) {
        if (count > bestCount) {
            bestValue = value;
            bestCount = count;
        }
    }

    return bestValue;
}

export function parseToastDepositsCsv(
    input: string | Buffer
): ToastDepositsResult {
    const rows = parse(input, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
    }) as Record<string, string>[];

    if (rows.length === 0) {
        throw new Error(
            "The Toast Payout Overview CSV is empty."
        );
    }

    const headers =
        Object.keys(rows[0]);

    const missingColumns =
        REQUIRED_COLUMNS.filter(
            (column) =>
                !headers.includes(column)
        );

    if (missingColumns.length > 0) {
        throw new Error(
            "This does not look like a Toast " +
                "Payout Overview (By payout) report. " +
                `Missing column(s): ${missingColumns.join(", ")}`
        );
    }

    const parsedRows: RawPayoutRow[] =
        [];

    const unknownLocations =
        new Set<string>();

    for (const row of rows) {
        const location = String(
            row["Location"] ?? ""
        ).trim();

        const store =
            LOCATION_TO_STORE[location];

        if (!store) {
            if (location) {
                unknownLocations.add(
                    location
                );
            }

            continue;
        }

        const settledDate =
            parseToastDate(
                String(
                    row["Settled date"] ??
                        ""
                )
            );

        const start =
            parseToastDateTime(
                String(
                    row[
                        "Sales period start"
                    ] ?? ""
                )
            );

        const end =
            parseToastDateTime(
                String(
                    row[
                        "Sales period end"
                    ] ?? ""
                )
            );

        const durationHours =
            (end.timestamp -
                start.timestamp) /
            (60 * 60 * 1000);

        if (
            !Number.isFinite(
                durationHours
            ) ||
            durationHours < 0
        ) {
            throw new Error(
                "Invalid sales period in Toast Payout Overview."
            );
        }

        parsedRows.push({
            store,
            location,
            settledDate,
            startDate: start.date,
            endDate: end.date,
            salesPeriodStart:
                String(
                    row[
                        "Sales period start"
                    ]
                ).trim(),
            salesPeriodEnd:
                String(
                    row[
                        "Sales period end"
                    ]
                ).trim(),
            fees: parseMoney(
                row["Fees"]
            ),
            payments: parseMoney(
                row["Payments"]
            ),
            payout: parseMoney(
                row["Payout"]
            ),
            durationHours,
        });
    }

    /*
     * Normal Toast payout rows for these stores represent
     * one restaurant business day even though the sales
     * period crosses midnight, e.g.
     *
     * 08/25 15:34 -> 08/26 02:03
     *
     * We treat periods <= 24 hours as normal and use the
     * calendar date of Sales period start as the business date.
     */
    const normalRows =
        parsedRows.filter(
            (row) =>
                row.durationHours <= 24
        );

    /*
     * Learn the normal settlement lag from the file itself.
     *
     * In the provided file, normal rows consistently settle
     * two calendar days after the business date. We do not
     * hard-code that assumption.
     */
    const normalLags =
        normalRows
            .map((row) =>
                differenceInCalendarDays(
                    row.settledDate,
                    row.startDate
                )
            )
            .filter(
                (lag) =>
                    lag >= 0 &&
                    lag <= 10
            );

    const inferredSettlementLagDays =
        mode(normalLags);

    const exactRows:
        ExactDepositRow[] = [];

    const feeMap =
        new Map<string, number>();

    for (const row of normalRows) {
        const date =
            row.startDate;

        const key =
            storeDateKey(
                row.store,
                date
            );

        exactRows.push({
            store: row.store,
            location: row.location,
            date,
            payments: row.payments,
            fees: row.fees,
            payout: row.payout,
        });

        feeMap.set(
            key,
            roundMoney(
                (feeMap.get(key) ?? 0) +
                    row.fees
            )
        );
    }

    const ambiguousDateKeys =
        new Set<string>();

    const ambiguousGroups:
        AmbiguousDepositGroup[] = [];

    const ambiguousRows =
        parsedRows.filter(
            (row) =>
                row.durationHours > 24
        );

    for (
        let index = 0;
        index <
        ambiguousRows.length;
        index++
    ) {
        const row =
            ambiguousRows[index];

        let inferredDate:
            string | null = null;

        if (
            inferredSettlementLagDays !==
            null
        ) {
            const candidate =
                addDays(
                    row.settledDate,
                    -inferredSettlementLagDays
                );

            /*
             * Only use the inferred date for highlighting
             * if it actually falls inside the strange sales
             * period. The fee itself remains unresolved.
             */
            if (
                candidate >=
                    row.startDate &&
                candidate <=
                    row.endDate
            ) {
                inferredDate =
                    candidate;
            }
        }

        if (inferredDate) {
            ambiguousDateKeys.add(
                storeDateKey(
                    row.store,
                    inferredDate
                )
            );
        }

        ambiguousGroups.push({
            id:
                `${row.store}|` +
                `${row.settledDate}|` +
                `${index}`,
            store: row.store,
            location: row.location,
            dates: inferredDate
                ? [inferredDate]
                : [],
            salesDateLabel:
                `${row.salesPeriodStart} → ${row.salesPeriodEnd}`,
            fees: roundMoney(
                row.fees
            ),
            payout: roundMoney(
                row.payout
            ),
            payments: roundMoney(
                row.payments
            ),
            rowCount: 1,
            settledDate:
                row.settledDate,
            salesPeriodStart:
                row.salesPeriodStart,
            salesPeriodEnd:
                row.salesPeriodEnd,
        });
    }

    return {
        totalRows: rows.length,
        exactRowCount:
            exactRows.length,
        rawAmbiguousRowCount:
            ambiguousRows.length,
        exactRows,
        feesByStoreDate:
            Object.fromEntries(
                feeMap
            ),
        ambiguousDateKeys: [
            ...ambiguousDateKeys,
        ],
        ambiguousGroups:
            ambiguousGroups.sort(
                (a, b) =>
                    a.settledDate.localeCompare(
                        b.settledDate
                    )
            ),
        unknownLocations: [
            ...unknownLocations,
        ].sort(),
        inferredSettlementLagDays,
    };
}
