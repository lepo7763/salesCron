import { connectToToast } from "@/lib/ToastSFTP";
import { parse } from "csv-parse/sync";

export type DailySales = {
    gross: number | null;
    totalAmount: number | null;
    netSales: number | null;
    discounts: number | null;
    tax: number | null;

    fees: number | null;
    creditCardTotal: number | null;
    refundTotal: number | null;

    doorDash: number | null;
    grubhub: number | null;
    waitr: number | null;

    employeeDiscount: number | null;
    voidAmount: number | null;

    issues: {
        field: string;
        message: string;
    }[];
};

export async function getDailySales(
    exportId: string,
    date: string
): Promise<DailySales> {
    const sftp = await connectToToast();

    let gross: number | null = null;
    let totalAmount: number | null = null;
    let netSales: number | null = null;
    let discounts: number | null = null;
    let tax: number | null = null;

    let fees: number | null = null;
    let creditCardTotal: number | null = null;
    let refundTotal: number | null = null;

    let doorDash: number | null = null;
    let grubhub: number | null = null;
    let waitr: number | null = null;

    let employeeDiscount: number | null = null;
    let voidAmount: number | null = null;

    const issues: {
        field: string;
        message: string;
    }[] = [];

    try {
        // -----------------------
        // ORDERS
        // -----------------------

        try {
            const file = await sftp.get(
                `/${exportId}/${date}/OrderDetails.csv`
            );

            const text = Buffer.isBuffer(file)
                ? file.toString("utf8")
                : String(file);

            const rows = parse(text, {
                columns: true,
                skip_empty_lines: true,
            }) as Record<string, string>[];

            const validOrders = rows.filter((row) => {
                const voided = (row["Voided"] || "").toLowerCase();

                return voided !== "true" && voided !== "yes";
            });

            netSales = validOrders.reduce(
                (sum, row) =>
                    sum + (parseFloat(row["Amount"]) || 0),
                0
            );

            discounts = validOrders.reduce(
                (sum, row) =>
                    sum +
                    (parseFloat(row["Discount Amount"]) || 0),
                0
            );

            tax = validOrders.reduce(
                (sum, row) =>
                    sum + (parseFloat(row["Tax"]) || 0),
                0
            );

            gross = netSales + discounts;
            totalAmount = netSales + tax;

            gross = Number(gross.toFixed(2));
            netSales = Number(netSales.toFixed(2));
            discounts = Number(discounts.toFixed(2));
            tax = Number(tax.toFixed(2));
            totalAmount = Number(totalAmount.toFixed(2));

        } catch (error) {
            issues.push({
                field: "orders",
                message: `OrderDetails.csv failed: ${String(error)}`,
            });
        }

        // -----------------------
        // PAYMENTS
        // -----------------------

        try {
            const file = await sftp.get(
                `/${exportId}/${date}/PaymentDetails.csv`
            );

            const text = Buffer.isBuffer(file)
                ? file.toString("utf8")
                : String(file);

            const rows = parse(text, {
                columns: true,
                skip_empty_lines: true,
            }) as Record<string, string>[];

            fees = rows.reduce(
                (sum, row) =>
                    sum + (parseFloat(row["V/MC/D Fees"]) || 0),
                0
            );

            creditCardTotal = rows.reduce((sum, row) => {
                if (
                    (row["Type"] || "").toLowerCase() === "credit"
                ) {
                    return sum + (parseFloat(row["Amount"]) || 0);
                }

                return sum;
            }, 0);

            refundTotal = rows.reduce(
                (sum, row) =>
                    sum +
                    (parseFloat(row["Refund Amount"]) || 0),
                0
            );

            function sumOtherType(name: string) {
                return rows.reduce((sum, row) => {
                    const type = (
                        row["Other Type"] || ""
                    ).toLowerCase();

                    if (type === name.toLowerCase()) {
                        return (
                            sum +
                            (parseFloat(row["Amount"]) || 0)
                        );
                    }

                    return sum;
                }, 0);
            }

            doorDash = sumOtherType("DoorDash");
            grubhub = sumOtherType("Grubhub");
            waitr = sumOtherType("Waitr");

            fees = Number(fees.toFixed(2));
            creditCardTotal = Number(creditCardTotal.toFixed(2));
            refundTotal = Number(refundTotal.toFixed(2));
            doorDash = Number(doorDash.toFixed(2));
            grubhub = Number(grubhub.toFixed(2));
            waitr = Number(waitr.toFixed(2));

        } catch (error) {
            issues.push({
                field: "payments",
                message: `PaymentDetails.csv failed: ${String(error)}`,
            });
        }

        // -----------------------
        // EMPLOYEE DISCOUNT
        // -----------------------

        try {
            const file = await sftp.get(
                `/${exportId}/${date}/CheckDetails.csv`
            );

            const text = Buffer.isBuffer(file)
                ? file.toString("utf8")
                : String(file);

            const rows = parse(text, {
                columns: true,
                skip_empty_lines: true,
            }) as Record<string, string>[];

            employeeDiscount = rows.reduce((sum, row) => {
                const reason = (
                    row["Reason of Discount"] || ""
                ).toLowerCase();

                if (reason.includes("employee")) {
                    return (
                        sum +
                        (parseFloat(row["Discount"]) || 0)
                    );
                }

                return sum;
            }, 0);

            employeeDiscount = Number(
                employeeDiscount.toFixed(2)
            );

        } catch (error) {
            issues.push({
                field: "employee_discount",
                message: `CheckDetails.csv failed: ${String(error)}`,
            });
        }

        // -----------------------
        // VOIDS
        // -----------------------

        try {
            const file = await sftp.get(
                `/${exportId}/${date}/AllItemsReport.csv`
            );

            const text = Buffer.isBuffer(file)
                ? file.toString("utf8")
                : String(file);

            const rows = parse(text, {
                columns: true,
                skip_empty_lines: true,
            }) as Record<string, string>[];

            const allMenusRow = rows.find(
                (row) => row["Menu Name"] === "ALL MENUS"
            );

            voidAmount = Number(
                (
                    parseFloat(
                        allMenusRow?.["Void Amount"] ?? "0"
                    ) || 0
                ).toFixed(2)
            );

        } catch (error) {
            issues.push({
                field: "void_amount",
                message: `AllItemsReport.csv failed: ${String(error)}`,
            });
        }

        return {
            gross,
            totalAmount,
            netSales,
            discounts,
            tax,

            fees,
            creditCardTotal,
            refundTotal,

            doorDash,
            grubhub,
            waitr,

            employeeDiscount,
            voidAmount,

            issues,
        };

    } finally {
        await sftp.end().catch(() => {});
    }
}