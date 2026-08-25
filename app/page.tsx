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

export default function Home() {
    const [date, setDate] = useState<DateRange | undefined>();

    function handleExport() {
        if (!date?.from || !date?.to) {
            return;
        }

        const start = format(date.from, "yyyy-MM-dd");
        const end = format(date.to, "yyyy-MM-dd");

        window.location.href =
            `/api/export?start=${start}&end=${end}`;
    }

    return (
        <main className="min-h-screen bg-muted/30 flex items-center justify-center p-6">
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
                                        {format(date.from, "MMM d, yyyy")}
                                        {" – "}
                                        {format(date.to, "MMM d, yyyy")}
                                    </>
                                ) : (
                                    format(date.from, "MMM d, yyyy")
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
                    disabled={!date?.from || !date?.to}
                >
                    <Download className="mr-2 h-4 w-4" />
                    Export Excel
                </Button>

            </div>
        </main>
    );
}