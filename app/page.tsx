"use client";

import { useState } from "react";
import { format } from "date-fns";
import {
    AlertTriangle,
    CalendarIcon,
    CheckCircle2,
    Download,
    Upload,
} from "lucide-react";
import type { DateRange } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";

import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";

import { ThemeToggle } from "@/components/theme-toggle";

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Failure = {
    store: string;
    business_date: string;
    error?: string | null;
};

type InventoryFailure = {
    store: string;
    location: string;
    businessDate: string;
    file: string;
};

type AmbiguousGroup = {
    id: string;
    store: string;
    location: string;
    dates: string[];
    salesDateLabel: string;
    fees: number;
    payout: number;
    payments: number;
    settledDate: string;
    salesPeriodStart: string;
    salesPeriodEnd: string;
    rowCount: number;
};

type ManualPayoutValue = {
    date: string;
    payments: string;
    fees: string;
    payout: string;
};

type DepositPreview = {
    ok: true;
    fileName: string;
    totalRows: number;
    exactRowsInRange: number;
    rawAmbiguousRowsInRange: number;
    ambiguityGroupsInRange: AmbiguousGroup[];
    unknownLocations: string[];
};

function money(value: number) {
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
    }).format(value);
}

function displayIsoDate(value: string) {
    return format(
        new Date(`${value}T12:00:00`),
        "MMM d"
    );
}

function workbookBlob(base64: string) {
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
    }

    return new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
}

export default function Home() {
    const [date, setDate] = useState<DateRange | undefined>();

    const [inventoryDate, setInventoryDate] =
        useState<DateRange | undefined>();

    const [dialogOpen, setDialogOpen] = useState(false);
    const [failures, setFailures] = useState<Failure[]>([]);

    const [depositFile, setDepositFile] =
        useState<File | null>(null);

    const [depositPreview, setDepositPreview] =
        useState<DepositPreview | null>(null);

    const [depositError, setDepositError] =
        useState<string | null>(null);

    const [previewLoading, setPreviewLoading] =
        useState(false);

    const [showDepositIssues, setShowDepositIssues] =
        useState(false);

    const [manualPayoutValues, setManualPayoutValues] =
        useState<Record<string, ManualPayoutValue>>({});

    const [loading, setLoading] = useState(false);
    const [inventoryLoading, setInventoryLoading] =
        useState(false);
    const [inventoryFailures, setInventoryFailures] =
        useState<InventoryFailure[]>([]);

    function getSelectedRange() {
        if (!date?.from || !date?.to) {
            return null;
        }

        return {
            start: format(date.from, "yyyy-MM-dd"),
            end: format(date.to, "yyyy-MM-dd"),
        };
    }

    function handleDateSelect(next: DateRange | undefined) {
        setDate(next);

        // A deposits preview is tied to the selected date range.
        // Clear it if the range changes so we never export against
        // a stale preview.
        setDepositFile(null);
        setDepositPreview(null);
        setDepositError(null);
        setShowDepositIssues(false);
        setManualPayoutValues({});
    }

    function handleInventoryDateSelect(
        next: DateRange | undefined
    ) {
        setInventoryDate(next);
        setInventoryFailures([]);
    }

    async function handleDepositFile(file: File | null) {
        setDepositFile(file);
        setDepositPreview(null);
        setDepositError(null);
        setShowDepositIssues(false);

        if (!file) {
            return;
        }

        const range = getSelectedRange();

        if (!range) {
            setDepositError(
                "Select the date range before uploading the Toast Payout Overview CSV."
            );
            return;
        }

        setPreviewLoading(true);

        try {
            const formData = new FormData();

            formData.append("file", file);
            formData.append("start", range.start);
            formData.append("end", range.end);

            const response = await fetch(
                "/api/deposits/preview",
                {
                    method: "POST",
                    body: formData,
                }
            );

            const responseText = await response.text();
            let result: {
                error?: string;
                [key: string]: unknown;
            } = {};

            try {
                result = responseText
                    ? JSON.parse(responseText)
                    : {};
            } catch {
                throw new Error(
                    responseText ||
                        `Upload failed with status ${response.status}.`
                );
            }

            if (!response.ok) {
                throw new Error(
                    result.error ??
                        "Could not read the Toast Payout Overview CSV."
                );
            }

            setDepositPreview(result as DepositPreview);
        } catch (error) {
            console.error(error);

            setDepositError(
                error instanceof Error
                    ? error.message
                    : "Could not read the Toast Payout Overview CSV."
            );
        } finally {
            setPreviewLoading(false);
        }
    }

    async function downloadWorkbook() {
        const range = getSelectedRange();

        if (!range) {
            return;
        }

        const formData = new FormData();

        formData.append("start", range.start);
        formData.append("end", range.end);
        if (depositFile) {
            formData.append("file", depositFile);
            formData.append(
                "manualPayoutValues",
                JSON.stringify(
                    Object.fromEntries(
                        Object.entries(manualPayoutValues).map(
                            ([id, value]) => [id, {
                                date: value.date,
                                payments: value.payments === "" ? null : Number(value.payments),
                                fees: value.fees === "" ? null : Number(value.fees),
                                payout: value.payout === "" ? null : Number(value.payout),
                            }]
                        )
                    )
                )
            );
        }

        const response = await fetch("/api/export", {
            method: "POST",
            body: formData,
        });

        if (!response.ok) {
            const result = await response
                .json()
                .catch(() => null);

            throw new Error(
                result?.error ??
                    "Could not generate the Excel workbook."
            );
        }

        const blob = await response.blob();
        const disposition =
            response.headers.get("Content-Disposition") ?? "";

        const match = disposition.match(
            /filename="?([^"]+)"?/i
        );

        const fileName =
            match?.[1] ??
            `sales-${range.start}-to-${range.end}.xlsx`;

        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");

        anchor.href = url;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();

        URL.revokeObjectURL(url);
    }

    async function handleExport() {
        const range = getSelectedRange();

        if (!range) {
            return;
        }

        setLoading(true);

        try {
            const response = await fetch(
                `/api/exportStatus?start=${range.start}&end=${range.end}`
            );

            if (!response.ok) {
                throw new Error(
                    "Failed to check sync status"
                );
            }

            const data = await response.json();

            if (
                data.failed &&
                data.failed.length > 0
            ) {
                setFailures(data.failed);
                setDialogOpen(true);
                return;
            }

            await downloadWorkbook();
        } catch (error) {
            console.error(error);

            alert(
                error instanceof Error
                    ? error.message
                    : "Could not export the workbook."
            );
        } finally {
            setLoading(false);
        }
    }

    async function exportAnyway() {
        setDialogOpen(false);
        setLoading(true);

        try {
            await downloadWorkbook();
        } catch (error) {
            console.error(error);

            alert(
                error instanceof Error
                    ? error.message
                    : "Could not export the workbook."
            );
        } finally {
            setLoading(false);
        }
    }

    async function handleInventoryExport() {
        if (!inventoryDate?.from || !inventoryDate?.to) {
            return;
        }

        const range = {
            start: format(inventoryDate.from, "yyyy-MM-dd"),
            end: format(inventoryDate.to, "yyyy-MM-dd"),
        };

        setInventoryLoading(true);
        setInventoryFailures([]);

        try {
            const response = await fetch(
                "/api/inventory-export",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify(range),
                }
            );

            const result = await response
                .json()
                .catch(() => null) as {
                    error?: string;
                    fileName?: string;
                    workbookBase64?: string;
                    failures?: InventoryFailure[];
                } | null;

            if (!response.ok) {
                throw new Error(
                    result?.error ??
                        "Could not generate the inventory workbook."
                );
            }

            if (!result?.workbookBase64) {
                throw new Error(
                    "The inventory workbook response was empty."
                );
            }

            const blob = workbookBlob(result.workbookBase64);
            const fileName =
                result.fileName ??
                `inventory-sold-${range.start}-to-${range.end}.xlsx`;
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");

            setInventoryFailures(result.failures ?? []);

            anchor.href = url;
            anchor.download = fileName;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(url);
        } catch (error) {
            console.error(error);

            alert(
                error instanceof Error
                    ? error.message
                    : "Could not export the inventory workbook."
            );
        } finally {
            setInventoryLoading(false);
        }
    }

    const rangeSelected =
        Boolean(date?.from && date?.to);

    const canExport =
        rangeSelected &&
        !previewLoading &&
        !loading;

    const inventoryRangeSelected = Boolean(
        inventoryDate?.from && inventoryDate?.to
    );

    const inputKey =
        `${date?.from?.getTime() ?? ""}-${date?.to?.getTime() ?? ""}`;

    return (
        <main className="min-h-screen bg-muted/30 flex items-start justify-center p-6 py-10">
            <div className="fixed top-6 right-6 z-50">
                <ThemeToggle />
            </div>

            <div className="grid w-full max-w-5xl items-start gap-6 lg:grid-cols-2">
                <div className="w-full rounded-xl border bg-background p-6 shadow-sm">
                <div className="mb-6">
                    <h1 className="text-2xl font-semibold">
                        Sales Export
                    </h1>

                    <p className="mt-1 text-sm text-muted-foreground">
                        Select a date range, upload the Toast
                        Deposits report, and export the sales
                        workbook.
                    </p>
                </div>

                <div className="space-y-2">
                    <label className="text-sm font-medium">
                        Date range
                    </label>

                    <Popover>
                        <PopoverTrigger
                            render={
                                <Button
                                    variant="outline"
                                    className="w-full justify-start text-left font-normal"
                                />
                            }
                        >
                            <CalendarIcon className="mr-2 h-4 w-4" />

                            {date?.from ? (
                                date.to ? (
                                    <>
                                        {format(
                                            date.from,
                                            "MMM d, yyyy"
                                        )}

                                        {" – "}

                                        {format(
                                            date.to,
                                            "MMM d, yyyy"
                                        )}
                                    </>
                                ) : (
                                    format(
                                        date.from,
                                        "MMM d, yyyy"
                                    )
                                )
                            ) : (
                                <span>Select dates</span>
                            )}
                        </PopoverTrigger>

                        <PopoverContent
                            className="w-auto p-0"
                            align="start"
                        >
                            <Calendar
                                mode="range"
                                selected={date}
                                onSelect={handleDateSelect}
                                numberOfMonths={2}
                                autoFocus
                            />
                        </PopoverContent>
                    </Popover>
                </div>

                <div className="mt-5 space-y-2">
                    <label
                        htmlFor="deposits-file"
                        className="text-sm font-medium"
                    >
                        Toast Payout Overview
                    </label>

                    <div className="rounded-md border p-3">
                        <div className="flex items-center gap-2">
                            <Upload className="h-4 w-4 text-muted-foreground" />

                            <input
                                key={inputKey}
                                id="deposits-file"
                                type="file"
                                accept=".csv,text/csv"
                                disabled={!rangeSelected || previewLoading}
                                onChange={(event) =>
                                    handleDepositFile(
                                        event.target.files?.[0] ??
                                            null
                                    )
                                }
                                className="min-w-0 flex-1 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-muted/80 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                        </div>

                        {!rangeSelected && (
                            <p className="mt-2 text-xs text-muted-foreground">
                                Select the date range first.
                            </p>
                        )}

                        {previewLoading && (
                            <p className="mt-3 text-sm text-muted-foreground">
                                Checking deposits report...
                            </p>
                        )}

                        {depositError && (
                            <div className="mt-3 flex gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{depositError}</span>
                            </div>
                        )}

                        {depositPreview && (
                            <div className="mt-3 space-y-2 text-sm">
                                <div className="flex items-start gap-2">
                                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />

                                    <div>
                                        <div className="font-medium">
                                            Deposits report loaded
                                        </div>

                                        <div className="text-muted-foreground">
                                            {
                                                depositPreview.exactRowsInRange
                                            }{" "}
                                            normal payout rows matched.
                                        </div>
                                    </div>
                                </div>

                                {depositPreview
                                    .ambiguityGroupsInRange
                                    .length === 0 ? (
                                    <div className="flex items-start gap-2 text-muted-foreground">
                                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                                        <span>
                                            No multi-day payout
                                            issues found.
                                        </span>
                                    </div>
                                ) : (
                                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                                        <div className="flex items-start gap-2">
                                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />

                                            <div className="min-w-0 flex-1">
                                                <div className="font-medium">
                                                    {
                                                        depositPreview.rawAmbiguousRowsInRange
                                                    }{" "}
                                                    multi-day payout rows
                                                    form{" "}
                                                    {
                                                        depositPreview
                                                            .ambiguityGroupsInRange
                                                            .length
                                                    }{" "}
                                                    review issue
                                                    {depositPreview
                                                        .ambiguityGroupsInRange
                                                        .length === 1
                                                        ? ""
                                                        : "s"}
                                                    .
                                                </div>

                                                <div className="mt-1 text-xs text-muted-foreground">
                                                    Affected FEES
                                                    and CC DEP.
                                                    cells will be
                                                    left blank and
                                                    highlighted
                                                    yellow.
                                                </div>

                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="mt-3"
                                                    onClick={() =>
                                                        setShowDepositIssues(
                                                            (
                                                                current
                                                            ) =>
                                                                !current
                                                        )
                                                    }
                                                >
                                                    {showDepositIssues
                                                        ? "Hide Issues"
                                                        : `Review ${depositPreview.ambiguityGroupsInRange.length} Issues`}
                                                </Button>
                                            </div>
                                        </div>

                                        {showDepositIssues && (
                                            <div className="mt-3 space-y-2">
                                                {depositPreview.ambiguityGroupsInRange.map(
                                                    (
                                                        group
                                                    ) => (
                                                        <div
                                                            key={
                                                                group.id
                                                            }
                                                            className="rounded-md border bg-background p-3 text-xs"
                                                        >
                                                            <div className="font-medium">
                                                                {
                                                                    group.store
                                                                }{" "}
                                                                —{" "}
                                                                {group.dates
                                                                    .map(
                                                                        displayIsoDate
                                                                    )
                                                                    .join(
                                                                        ", "
                                                                    )}
                                                            </div>

                                                            <div className="mt-1 text-muted-foreground">
                                                                Combined
                                                                fees:{" "}
                                                                {money(
                                                                    group.fees
                                                                )}
                                                                {group.rowCount >
                                                                    1 &&
                                                                    ` across ${group.rowCount} settlement rows`}
                                                            </div>

                                                            <div className="mt-2 text-xs text-muted-foreground">
                                                                Enter any two money values. The third will be calculated automatically.
                                                            </div>

                                                            <div className="mt-3 grid gap-2">
                                                                <label className="text-xs font-medium">
                                                                    Business date
                                                                    <Popover>
                                                                        <PopoverTrigger
                                                                            render={
                                                                                <Button
                                                                                    type="button"
                                                                                    variant="outline"
                                                                                    className="mt-1 w-full justify-start text-left font-normal"
                                                                                />
                                                                            }
                                                                        >
                                                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                                                            {manualPayoutValues[group.id]?.date
                                                                                ? displayIsoDate(manualPayoutValues[group.id].date)
                                                                                : "Select date"}
                                                                        </PopoverTrigger>

                                                                        <PopoverContent className="w-auto p-0" align="start">
                                                                            <Calendar
                                                                                mode="single"
                                                                                selected={
                                                                                    manualPayoutValues[group.id]?.date
                                                                                        ? new Date(`${manualPayoutValues[group.id].date}T12:00:00`)
                                                                                        : undefined
                                                                                }
                                                                                defaultMonth={
                                                                                    manualPayoutValues[group.id]?.date
                                                                                        ? new Date(`${manualPayoutValues[group.id].date}T12:00:00`)
                                                                                        : undefined
                                                                                }
                                                                                onSelect={(selected) => {
                                                                                    if (!selected) {
                                                                                        return;
                                                                                    }

                                                                                    setManualPayoutValues((current) => ({
                                                                                        ...current,
                                                                                        [group.id]: {
                                                                                            date: format(selected, "yyyy-MM-dd"),
                                                                                            payments: current[group.id]?.payments ?? "",
                                                                                            fees: current[group.id]?.fees ?? "",
                                                                                            payout: current[group.id]?.payout ?? "",
                                                                                        },
                                                                                    }));
                                                                                }}
                                                                                autoFocus
                                                                            />
                                                                        </PopoverContent>
                                                                    </Popover>
                                                                </label>

                                                                <label className="text-xs font-medium">
                                                                    Payments / TOT CC
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        value={manualPayoutValues[group.id]?.payments ?? ""}
                                                                        onChange={(event) =>
                                                                            setManualPayoutValues((current) => ({
                                                                                ...current,
                                                                                [group.id]: {
                                                                                    date: current[group.id]?.date ?? group.dates[0] ?? "",
                                                                                    payments: event.target.value,
                                                                                    fees: current[group.id]?.fees ?? "",
                                                                                    payout: current[group.id]?.payout ?? "",
                                                                                },
                                                                            }))
                                                                        }
                                                                        className="mt-1 w-full rounded-md border bg-background px-2 py-1"
                                                                    />
                                                                </label>

                                                                <label className="text-xs font-medium">
                                                                    Fees
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        value={manualPayoutValues[group.id]?.fees ?? ""}
                                                                        onChange={(event) =>
                                                                            setManualPayoutValues((current) => ({
                                                                                ...current,
                                                                                [group.id]: {
                                                                                    date: current[group.id]?.date ?? group.dates[0] ?? "",
                                                                                    payments: current[group.id]?.payments ?? "",
                                                                                    fees: event.target.value,
                                                                                    payout: current[group.id]?.payout ?? "",
                                                                                },
                                                                            }))
                                                                        }
                                                                        className="mt-1 w-full rounded-md border bg-background px-2 py-1"
                                                                    />
                                                                </label>

                                                                <label className="text-xs font-medium">
                                                                    Payout / CC DEP.
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        value={manualPayoutValues[group.id]?.payout ?? ""}
                                                                        onChange={(event) =>
                                                                            setManualPayoutValues((current) => ({
                                                                                ...current,
                                                                                [group.id]: {
                                                                                    date: current[group.id]?.date ?? group.dates[0] ?? "",
                                                                                    payments: current[group.id]?.payments ?? "",
                                                                                    fees: current[group.id]?.fees ?? "",
                                                                                    payout: event.target.value,
                                                                                },
                                                                            }))
                                                                        }
                                                                        className="mt-1 w-full rounded-md border bg-background px-2 py-1"
                                                                    />
                                                                </label>
                                                            </div>
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {depositPreview.unknownLocations.length >
                                    0 && (
                                    <div className="text-xs text-muted-foreground">
                                        Ignored unknown
                                        location
                                        {depositPreview
                                            .unknownLocations
                                            .length === 1
                                            ? ""
                                            : "s"}
                                        :{" "}
                                        {depositPreview.unknownLocations.join(
                                            ", "
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                <Button
                    className="mt-6 w-full"
                    onClick={handleExport}
                    disabled={!canExport}
                >
                    <Download className="mr-2 h-4 w-4" />

                    {loading
                        ? "Exporting..."
                        : previewLoading
                          ? "Checking CSV..."
                          : "Export Sales Excel"}
                </Button>
                </div>

                <div className="w-full rounded-xl border bg-background p-6 shadow-sm">
                <div className="mb-6">
                    <h1 className="text-2xl font-semibold">
                        Inventory Sold Export
                    </h1>

                    <p className="mt-1 text-sm text-muted-foreground">
                        Export item and modifier quantities sold,
                        save them to PostgreSQL, and organize them
                        into one worksheet per location.
                    </p>
                </div>

                <div className="space-y-2">
                    <label className="text-sm font-medium">
                        Date range
                    </label>

                    <Popover>
                        <PopoverTrigger
                            render={
                                <Button
                                    variant="outline"
                                    className="w-full justify-start text-left font-normal"
                                />
                            }
                        >
                            <CalendarIcon className="mr-2 h-4 w-4" />

                            {inventoryDate?.from ? (
                                inventoryDate.to ? (
                                    <>
                                        {format(
                                            inventoryDate.from,
                                            "MMM d, yyyy"
                                        )}

                                        {" - "}

                                        {format(
                                            inventoryDate.to,
                                            "MMM d, yyyy"
                                        )}
                                    </>
                                ) : (
                                    format(
                                        inventoryDate.from,
                                        "MMM d, yyyy"
                                    )
                                )
                            ) : (
                                <span>Select dates</span>
                            )}
                        </PopoverTrigger>

                        <PopoverContent
                            className="w-auto p-0"
                            align="start"
                        >
                            <Calendar
                                mode="range"
                                selected={inventoryDate}
                                onSelect={handleInventoryDateSelect}
                                numberOfMonths={2}
                                autoFocus
                            />
                        </PopoverContent>
                    </Popover>
                </div>

                <Button
                    className="mt-6 w-full"
                    onClick={handleInventoryExport}
                    disabled={
                        !inventoryRangeSelected ||
                        inventoryLoading
                    }
                >
                    <Download className="mr-2 h-4 w-4" />

                    {inventoryLoading
                        ? "Exporting..."
                        : "Export Inventory Excel"}
                </Button>

                {inventoryFailures.length > 0 && (
                    <div className="mt-5 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                        <div className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />

                            <div className="min-w-0">
                                <div className="font-medium">
                                    Missing inventory files
                                </div>

                                <div className="mt-1 text-muted-foreground">
                                    The workbook was exported with the
                                    remaining available data.
                                </div>

                                <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-xs">
                                    {inventoryFailures.map(
                                        (failure) => (
                                            <li
                                                key={`${failure.store}-${failure.businessDate}-${failure.file}`}
                                            >
                                                {failure.store}
                                                {" ("}
                                                {failure.location}
                                                {") — "}
                                                {failure.businessDate}
                                                {" — "}
                                                {failure.file}
                                            </li>
                                        )
                                    )}
                                </ul>
                            </div>
                        </div>
                    </div>
                )}
                </div>
            </div>

            <AlertDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Some data failed to sync
                        </AlertDialogTitle>

                        <AlertDialogDescription>
                            The following store dates have
                            missing data. You can cancel or
                            export the workbook anyway.
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    <div className="max-h-64 space-y-2 overflow-y-auto">
                        {failures.map(
                            (failure, index) => (
                                <div
                                    key={`${failure.store}-${failure.business_date}-${index}`}
                                    className="rounded-md border p-3 text-sm"
                                >
                                    <div className="font-medium">
                                        {failure.store}
                                        {" — "}
                                        {String(
                                            failure.business_date
                                        ).slice(0, 10)}
                                    </div>

                                    {failure.error && (
                                        <div className="mt-1 text-muted-foreground">
                                            {
                                                failure.error
                                            }
                                        </div>
                                    )}
                                </div>
                            )
                        )}
                    </div>

                    <AlertDialogFooter>
                        <AlertDialogCancel>
                            Cancel
                        </AlertDialogCancel>

                        <AlertDialogAction
                            onClick={exportAnyway}
                        >
                            Export Anyway
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </main>
    );
}
