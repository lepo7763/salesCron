"use client";

import { useState } from "react";
import { format } from "date-fns";
import { CalendarIcon, Download } from "lucide-react";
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

export default function Home() {
    const [date, setDate] = useState<DateRange | undefined>();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [failures, setFailures] = useState<Failure[]>([]);
    const [loading, setLoading] = useState(false);

    function getSelectedRange() {
        if (!date?.from || !date?.to) {
            return null;
        }

        return {
            start: format(date.from, "yyyy-MM-dd"),
            end: format(date.to, "yyyy-MM-dd"),
        };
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
                throw new Error("Failed to check sync status");
            }

            const data = await response.json();

            if (data.failed && data.failed.length > 0) {
                setFailures(data.failed);
                setDialogOpen(true);
                return;
            }

            window.location.href =
                `/api/export?start=${range.start}&end=${range.end}`;

        } catch (error) {
            console.error(error);
            alert("Could not check the export status.");

        } finally {
            setLoading(false);
        }
    }

    function exportAnyway() {
        const range = getSelectedRange();

        if (!range) {
            return;
        }

        setDialogOpen(false);

        window.location.href =
            `/api/export?start=${range.start}&end=${range.end}`;
    }

    return (
        <main className="min-h-screen bg-muted/30 flex items-center justify-center p-6">
            <div className="fixed top-6 right-6 z-50">
                <ThemeToggle />
            </div>

            <div className="w-full max-w-md rounded-xl border bg-background p-6 shadow-sm">

                <div className="mb-6">
                    <h1 className="text-2xl font-semibold">
                        Sales Export
                    </h1>

                    <p className="mt-1 text-sm text-muted-foreground">
                        Select a date range and export the sales workbook.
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
                                onSelect={setDate}
                                numberOfMonths={2}
                                autoFocus
                            />
                        </PopoverContent>
                    </Popover>

                </div>

                <Button
                    className="mt-6 w-full"
                    onClick={handleExport}
                    disabled={
                        !date?.from ||
                        !date?.to ||
                        loading
                    }
                >
                    <Download className="mr-2 h-4 w-4" />

                    {loading
                        ? "Checking..."
                        : "Export Excel"}
                </Button>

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
                            The following store dates have missing data.
                            You can cancel or export the workbook anyway.
                        </AlertDialogDescription>

                    </AlertDialogHeader>

                    <div className="max-h-64 space-y-2 overflow-y-auto">

                        {failures.map((failure, index) => (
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
                                        {failure.error}
                                    </div>
                                )}
                            </div>
                        ))}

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