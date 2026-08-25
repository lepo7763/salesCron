import { sql } from "@/lib/db";

export async function saveDailySales(
    store: string,
    date: string,
    sales: {
        gross: number;
        totalAmount: number;
        netSales: number;
        discounts: number;
        tax: number;
        creditCardTotal: number;
        refundTotal: number;
        fees: number;
        doorDash: number;
        grubhub: number;
        waitr: number;
    }
) {
    await sql`
        INSERT INTO daily_sales (
            store,
            business_date,
            gross,
            net_sales,
            total_amount,
            discounts,
            tax,
            credit_card_total,
            refund_total,
            fees,
            doordash,
            grubhub,
            waitr
        )
        VALUES (
            ${store},
            ${date},
            ${sales.gross},
            ${sales.netSales},
            ${sales.totalAmount},
            ${sales.discounts},
            ${sales.tax},
            ${sales.creditCardTotal},
            ${sales.refundTotal},
            ${sales.fees},
            ${sales.doorDash},
            ${sales.grubhub},
            ${sales.waitr}
        )

        ON CONFLICT (store, business_date)
        DO UPDATE SET
            gross = EXCLUDED.gross,
            net_sales = EXCLUDED.net_sales,
            total_amount = EXCLUDED.total_amount,
            discounts = EXCLUDED.discounts,
            tax = EXCLUDED.tax,
            credit_card_total = EXCLUDED.credit_card_total,
            refund_total = EXCLUDED.refund_total,
            fees = EXCLUDED.fees,
            doordash = EXCLUDED.doordash,
            grubhub = EXCLUDED.grubhub,
            waitr = EXCLUDED.waitr,
            synced_at = NOW()
    `;
}