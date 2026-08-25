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
            gross,
            total_amount,
            net_sales,
            discounts,
            tax,
            credit_card_total,
            refund_total,
            fees,
            doordash,
            grubhub,
            waitr,
            employee_discount,
            void_amount
        )
        VALUES (
            ${store},
            ${date},
            ${sales.gross},
            ${sales.totalAmount},
            ${sales.netSales},
            ${sales.discounts},
            ${sales.tax},
            ${sales.creditCardTotal},
            ${sales.refundTotal},
            ${sales.fees},
            ${sales.doorDash},
            ${sales.grubhub},
            ${sales.waitr},
            ${sales.employeeDiscount},
            ${sales.voidAmount}
        )

        ON CONFLICT (store, business_date)

        DO UPDATE SET
            gross = EXCLUDED.gross,
            total_amount = EXCLUDED.total_amount,
            net_sales = EXCLUDED.net_sales,
            discounts = EXCLUDED.discounts,
            tax = EXCLUDED.tax,
            credit_card_total = EXCLUDED.credit_card_total,
            refund_total = EXCLUDED.refund_total,
            fees = EXCLUDED.fees,
            doordash = EXCLUDED.doordash,
            grubhub = EXCLUDED.grubhub,
            waitr = EXCLUDED.waitr,
            employee_discount = EXCLUDED.employee_discount,
            void_amount = EXCLUDED.void_amount,
            synced_at = NOW()
    `;
}