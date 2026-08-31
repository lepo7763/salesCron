import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";

export type InventoryType = "Item" | "Modifier";

export type InventoryRow = {
    date: string;
    toastItemId: string;
    item: string;
    quantity: number;
    type: InventoryType;
};

type SelectionFileDefinition = {
    idColumn: "Item Id" | "Modifier Id";
    itemColumn: "Menu Item" | "Modifier";
    type: InventoryType;
};

const INVENTORY_COLUMNS = [
    { header: "Date", key: "date", width: 14 },
    { header: "Item", key: "item", width: 42 },
    { header: "Quantity", key: "quantity", width: 14 },
    { header: "Type", key: "type", width: 14 },
];

function isVoided(value: string | undefined) {
    return ["true", "yes", "y", "1"].includes(
        (value ?? "").trim().toLowerCase()
    );
}

function parseQuantity(value: string | undefined) {
    const normalized = (value ?? "").trim().replace(/,/g, "");
    const quantity = Number(normalized);

    return normalized !== "" && Number.isFinite(quantity)
        ? quantity
        : null;
}

function fallbackToastItemId(name: string) {
    const normalizedName = name
        .normalize("NFKC")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

    return `custom:${normalizedName}`;
}

function aggregateKey(row: InventoryRow) {
    return `${row.date}\u0000${row.type}\u0000${row.toastItemId}`;
}

function workbookAggregateKey(row: InventoryRow) {
    return `${row.date}\u0000${row.type}\u0000${row.item}`;
}

function cleanQuantity(value: number) {
    return Number(value.toFixed(3));
}

export function parseSelectionDetails(
    csv: string | Buffer,
    date: string,
    definition: SelectionFileDefinition
) {
    const rows = parse(csv, {
        bom: true,
        columns: true,
        relax_column_count: true,
        skip_empty_lines: true,
        trim: true,
    }) as Record<string, string>[];

    if (rows.length === 0) {
        return [];
    }

    const requiredColumns = [
        definition.idColumn,
        definition.itemColumn,
        "Qty",
        "Void?",
    ];
    const availableColumns = new Set(Object.keys(rows[0]));
    const missingColumns = requiredColumns.filter(
        (column) => !availableColumns.has(column)
    );

    if (missingColumns.length > 0) {
        throw new Error(
            `Missing required column${missingColumns.length === 1 ? "" : "s"}: ${missingColumns.join(", ")}.`
        );
    }

    const aggregated = new Map<string, InventoryRow>();

    rows.forEach((source, index) => {
        if (isVoided(source["Void?"])) {
            return;
        }

        const item = (source[definition.itemColumn] ?? "").trim();
        const toastItemId =
            (source[definition.idColumn] ?? "").trim() ||
            (source["Master Id"] ?? "").trim() ||
            fallbackToastItemId(item);

        if (!item) {
            return;
        }

        const quantity = parseQuantity(source.Qty);

        if (quantity === null) {
            throw new Error(
                `Invalid Qty on CSV row ${index + 2}.`
            );
        }

        if (quantity === 0) {
            return;
        }

        const row: InventoryRow = {
            date,
            toastItemId,
            item,
            quantity: cleanQuantity(quantity),
            type: definition.type,
        };
        const key = aggregateKey(row);
        const existing = aggregated.get(key);

        if (existing) {
            existing.quantity = cleanQuantity(
                existing.quantity + quantity
            );
        } else {
            aggregated.set(key, row);
        }
    });

    return [...aggregated.values()];
}

export function mergeInventoryRows(rows: InventoryRow[]) {
    const aggregated = new Map<string, InventoryRow>();

    for (const row of rows) {
        const key = aggregateKey(row);
        const existing = aggregated.get(key);

        if (existing) {
            existing.quantity = cleanQuantity(
                existing.quantity + row.quantity
            );
        } else {
            aggregated.set(key, { ...row });
        }
    }

    return [...aggregated.values()].sort((a, b) =>
        a.date.localeCompare(b.date) ||
        a.item.localeCompare(b.item, "en", {
            sensitivity: "base",
        }) ||
        a.type.localeCompare(b.type)
    );
}

function mergeWorkbookRows(rows: InventoryRow[]) {
    const aggregated = new Map<string, InventoryRow>();

    for (const row of rows) {
        const key = workbookAggregateKey(row);
        const existing = aggregated.get(key);

        if (existing) {
            existing.quantity = cleanQuantity(
                existing.quantity + row.quantity
            );
        } else {
            aggregated.set(key, { ...row });
        }
    }

    return [...aggregated.values()].sort((a, b) =>
        a.date.localeCompare(b.date) ||
        a.item.localeCompare(b.item, "en", {
            sensitivity: "base",
        }) ||
        a.type.localeCompare(b.type)
    );
}

export function parseItemSelectionDetails(
    csv: string | Buffer,
    date: string
) {
    return parseSelectionDetails(csv, date, {
        idColumn: "Item Id",
        itemColumn: "Menu Item",
        type: "Item",
    });
}

export function parseModifierSelectionDetails(
    csv: string | Buffer,
    date: string
) {
    return parseSelectionDetails(csv, date, {
        idColumn: "Modifier Id",
        itemColumn: "Modifier",
        type: "Modifier",
    });
}

export function generateInventoryExcel(
    locations: Array<{
        code: string;
        name: string;
        rows: InventoryRow[];
    }>
) {
    const workbook = new ExcelJS.Workbook();

    workbook.creator = "Sales Export";
    workbook.created = new Date();

    for (const location of locations) {
        const sheet = workbook.addWorksheet(
            `${location.code} - ${location.name}`.slice(0, 31)
        );

        sheet.columns = INVENTORY_COLUMNS;

        for (const inventoryRow of mergeWorkbookRows(location.rows)) {
            const row = sheet.addRow({
                date: new Date(`${inventoryRow.date}T12:00:00`),
                item: inventoryRow.item,
                quantity: inventoryRow.quantity,
                type: inventoryRow.type,
            });

            row.getCell("date").numFmt = "mmm d, yyyy";
            row.getCell("quantity").numFmt = "0.######";
        }

        const header = sheet.getRow(1);
        header.font = {
            bold: true,
            color: { argb: "FFFFFFFF" },
        };
        header.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF1F2937" },
        };
        header.alignment = { vertical: "middle" };
        header.height = 22;

        sheet.autoFilter = {
            from: "A1",
            to: "D1",
        };
        sheet.views = [
            {
                state: "frozen",
                ySplit: 1,
            },
        ];
    }

    return workbook;
}
