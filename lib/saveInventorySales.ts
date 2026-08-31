import { sql } from "@/lib/db";
import type { InventoryRow } from "@/lib/inventoryExcel";

type InventoryLocation = {
    code: string;
    rows: InventoryRow[];
    completedFiles: Array<{
        businessDate: string;
        type: "Item" | "Modifier";
    }>;
};

const DELETE_SELECTED_DAYS = `
    DELETE FROM inventory_sales AS sales
    USING
        inventory_items AS item,
        json_to_recordset($1::json) AS target(
        store TEXT,
        business_date DATE,
        type TEXT
    )
    WHERE sales.store = target.store
      AND sales.business_date = target.business_date
      AND sales.item_id = item.id
      AND item.type = target.type
`;

const UPSERT_INVENTORY = `
    WITH input_rows AS (
        SELECT *
        FROM json_to_recordset($1::json) AS input(
            store TEXT,
            business_date DATE,
            toast_item_id TEXT,
            name TEXT,
            type TEXT,
            quantity NUMERIC(10,3)
        )
    ),
    latest_items AS (
        SELECT DISTINCT ON (toast_item_id, type)
            toast_item_id,
            name,
            type
        FROM input_rows
        ORDER BY
            toast_item_id,
            type,
            business_date DESC,
            name DESC
    ),
    upserted_items AS (
        INSERT INTO inventory_items (
            toast_item_id,
            name,
            type
        )
        SELECT
            toast_item_id,
            name,
            type
        FROM latest_items
        ON CONFLICT (toast_item_id, type)
        DO UPDATE SET name = EXCLUDED.name
        RETURNING id, toast_item_id, type
    ),
    sales_totals AS (
        SELECT
            input.store,
            input.business_date,
            item.id AS item_id,
            SUM(input.quantity)::NUMERIC(10,3) AS quantity
        FROM input_rows AS input
        INNER JOIN upserted_items AS item
            ON item.toast_item_id = input.toast_item_id
           AND item.type = input.type
        GROUP BY
            input.store,
            input.business_date,
            item.id
    )
    INSERT INTO inventory_sales (
        store,
        business_date,
        item_id,
        quantity
    )
    SELECT
        store,
        business_date,
        item_id,
        quantity
    FROM sales_totals
    ON CONFLICT (store, business_date, item_id)
    DO UPDATE SET quantity = EXCLUDED.quantity
`;

export async function saveInventorySales(
    locations: InventoryLocation[]
) {
    const completedFiles = locations.flatMap((location) =>
        location.completedFiles.map((file) => ({
            store: location.code,
            business_date: file.businessDate,
            type: file.type,
        }))
    );

    const sales = locations.flatMap((location) =>
        location.rows.map((row) => ({
            store: location.code,
            business_date: row.date,
            toast_item_id: row.toastItemId,
            name: row.item,
            type: row.type,
            quantity: row.quantity,
        }))
    );

    if (completedFiles.length === 0) {
        return;
    }

    await sql.transaction((transaction) => [
        transaction.query(
            DELETE_SELECTED_DAYS,
            [JSON.stringify(completedFiles)]
        ),
        transaction.query(
            UPSERT_INVENTORY,
            [JSON.stringify(sales)]
        ),
    ]);
}
