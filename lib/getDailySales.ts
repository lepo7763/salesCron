import { connectToToast } from "@/lib/ToastSFTP";
import { parse } from "csv-parse/sync";

export async function getDailySales(
    exportId: string,
    date: string
) {
    const sftp = await connectToToast();

    try {
        // -----------------------
        // ORDERS
        // -----------------------

        const orderFile = await sftp.get(
            `/${exportId}/${date}/OrderDetails.csv`
        );

        const orderText = Buffer.isBuffer(orderFile)
            ? orderFile.toString("utf8")
            : String(orderFile);

        const orderRows = parse(orderText, {
            columns: true,
            skip_empty_lines: true,
        });

        const validOrders = orderRows.filter((row: any) => {
            const voided = (row["Voided"] || "").toLowerCase();

            return voided !== "true" && voided !== "yes";
        });

        const netSales = validOrders.reduce(
            (sum: number, row: any) =>
                sum + (parseFloat(row["Amount"]) || 0),
            0
        );

        const discounts = validOrders.reduce(
            (sum: number, row: any) =>
                sum + (parseFloat(row["Discount Amount"]) || 0),
            0
        );

        const gross = netSales + discounts;
        
        const tax = validOrders.reduce(
            (sum: number, row: any) =>
                sum + (parseFloat(row["Tax"]) || 0),
            0
        );

        const totalAmount = netSales + tax;

        // -----------------------
        // PAYMENTS
        // -----------------------

        const paymentFile = await sftp.get(
            `/${exportId}/${date}/PaymentDetails.csv`
        );

        const paymentText = Buffer.isBuffer(paymentFile)
            ? paymentFile.toString("utf8")
            : String(paymentFile);

        const paymentRows = parse(paymentText, {
            columns: true,
            skip_empty_lines: true,
        });

        const fees = paymentRows.reduce(
            (sum: number, row: any) =>
                sum + (parseFloat(row["V/MC/D Fees"]) || 0),
            0
        );

        const creditCardTotal = paymentRows.reduce(
            (sum: number, row: any) => {
                if (
                    (row["Type"] || "").toLowerCase() ===
                    "credit"
                ) {
                    return sum + (parseFloat(row["Amount"]) || 0);
                }

                return sum;
            },
            0
        );

        const refundTotal = paymentRows.reduce(
            (sum: number, row: any) =>
                sum + (parseFloat(row["Refund Amount"]) || 0),
            0
        );

        const checkFile = await sftp.get(
            `/${exportId}/${date}/CheckDetails.csv`
        );

        const checkText = Buffer.isBuffer(checkFile)
            ? checkFile.toString("utf8")
            : String(checkFile);

        const checkRows = parse(checkText, {
            columns: true,
            skip_empty_lines: true,
        });

        const employeeDiscount = checkRows.reduce(
            (sum: number, row: any) => {
                const reason = (row["Reason of Discount"] || "")
                    .toLowerCase();

                if (reason.includes("employee")) {
                    return sum + (parseFloat(row["Discount"]) || 0);
                }

                return sum;
            },
            0
        );  

        const itemFile = await sftp.get(
            `/${exportId}/${date}/AllItemsReport.csv`
        );

        const itemText = Buffer.isBuffer(itemFile)
            ? itemFile.toString("utf8")
            : String(itemFile);

        const itemRows = parse(itemText, {
            columns: true,
            skip_empty_lines: true,
        }) as Record<string, string>[];

        const allMenusRow = itemRows.find(
            (row) => row["Menu Name"] === "ALL MENUS"
        );

        const voidAmount =
            parseFloat(allMenusRow?.["Void Amount"] ?? "0") || 0;

        function sumOtherType(name: string) {
            return paymentRows.reduce(
                (sum: number, row: any) => {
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
                },
                0
            );
        }

        const doorDash = sumOtherType("DoorDash");
        const grubhub = sumOtherType("Grubhub");
        const waitr = sumOtherType("Waitr");

        return {
            gross: Number(gross.toFixed(2)),
            totalAmount: Number(totalAmount.toFixed(2)),
            netSales: Number(netSales.toFixed(2)),
            discounts: Number(discounts.toFixed(2)),
            tax: Number(tax.toFixed(2)),

            fees: Number(fees.toFixed(2)),
            creditCardTotal: Number(
                creditCardTotal.toFixed(2)
            ),
            refundTotal: Number(refundTotal.toFixed(2)),

            doorDash: Number(doorDash.toFixed(2)),
            grubhub: Number(grubhub.toFixed(2)),
            waitr: Number(waitr.toFixed(2)),

            employeeDiscount: Number(employeeDiscount.toFixed(2)),
            voidAmount: Number(voidAmount.toFixed(2)),
        };
    } finally {
        await sftp.end().catch(() => {});
    }
}