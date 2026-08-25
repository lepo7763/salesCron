export function getYesterdayChicago() {
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });

    const parts = formatter.formatToParts(new Date());

    const year = Number(
        parts.find((p) => p.type === "year")!.value
    );

    const month = Number(
        parts.find((p) => p.type === "month")!.value
    );

    const day = Number(
        parts.find((p) => p.type === "day")!.value
    );

    const yesterday = new Date(
        Date.UTC(year, month - 1, day - 1)
    );

    const y = yesterday.getUTCFullYear();

    const m = String(
        yesterday.getUTCMonth() + 1
    ).padStart(2, "0");

    const d = String(
        yesterday.getUTCDate()
    ).padStart(2, "0");

    return {
        toastDate: `${y}${m}${d}`,
        sqlDate: `${y}-${m}-${d}`,
    };
}