import { connectToToast } from "@/lib/ToastSFTP";
import {
    mergeInventoryRows,
    parseItemSelectionDetails,
    parseModifierSelectionDetails,
    type InventoryRow,
} from "@/lib/inventoryExcel";

function csvText(file: unknown) {
    return Buffer.isBuffer(file)
        ? file.toString("utf8")
        : String(file);
}

export type InventoryFileName =
    | "ItemSelectionDetails.csv"
    | "ModifiersSelectionDetails.csv";

export type InventoryFileFailure = {
    businessDate: string;
    file: InventoryFileName;
};

export type CompletedInventoryFile = {
    businessDate: string;
    type: "Item" | "Modifier";
};

function isMissingFileError(error: unknown) {
    const sftpError = error as {
        code?: string | number;
        message?: string;
    };

    return sftpError.code === 2 ||
        sftpError.code === "ENOENT" ||
        /no such file|not found|not exist/i.test(
            sftpError.message ?? ""
        );
}

export async function getInventorySales(
    exportId: string,
    dates: Array<{ sqlDate: string; toastDate: string }>
) {
    const sftp = await connectToToast();
    const rows: InventoryRow[] = [];
    const failures: InventoryFileFailure[] = [];
    const completedFiles: CompletedInventoryFile[] = [];

    try {
        for (const date of dates) {
            const directory = `/${exportId}/${date.toastDate}`;

            const files = [
                {
                    name: "ItemSelectionDetails.csv" as const,
                    type: "Item" as const,
                    parse: parseItemSelectionDetails,
                },
                {
                    name: "ModifiersSelectionDetails.csv" as const,
                    type: "Modifier" as const,
                    parse: parseModifierSelectionDetails,
                },
            ];

            for (const file of files) {
                try {
                    const contents = await sftp.get(
                        `${directory}/${file.name}`
                    );

                    rows.push(
                        ...file.parse(
                            csvText(contents),
                            date.sqlDate
                        )
                    );
                    completedFiles.push({
                        businessDate: date.sqlDate,
                        type: file.type,
                    });
                } catch (error) {
                    if (isMissingFileError(error)) {
                        failures.push({
                            businessDate: date.sqlDate,
                            file: file.name,
                        });
                        continue;
                    }

                    throw new Error(
                        `${file.name} failed for ${date.sqlDate}: ${error instanceof Error ? error.message : String(error)}`
                    );
                }
            }
        }

        return {
            rows: mergeInventoryRows(rows),
            failures,
            completedFiles,
        };
    } finally {
        await sftp.end().catch(() => {});
    }
}
