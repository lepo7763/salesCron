import { sql } from "@/lib/db";
import type { DailySales } from "@/lib/getDailySales";

export async function saveDailySales(
    store: string,
    date: string,
    sales: DailySales
) {
    await sql`
        INSERT INTO daily_sales (
            store,
            business_date,
            total_amount,
            net_sales,
            tax,
            doordash,
            grubhub,
            waitr,
            employee_discount,
            void_amount
        )
        VALUES (
            ${store},
            ${date},
            ${sales.totalAmount},
            ${sales.netSales},
            ${sales.tax},
            ${sales.doorDash},
            ${sales.grubhub},
            ${sales.waitr},
            ${sales.employeeDiscount},
            ${sales.voidAmount}
        )

        ON CONFLICT (store, business_date)

        DO UPDATE SET
            total_amount = EXCLUDED.total_amount,
            net_sales = EXCLUDED.net_sales,
            tax = EXCLUDED.tax,
            doordash = EXCLUDED.doordash,
            grubhub = EXCLUDED.grubhub,
            waitr = EXCLUDED.waitr,
            employee_discount = EXCLUDED.employee_discount,
            void_amount = EXCLUDED.void_amount,
            synced_at = NOW()
    `;
}