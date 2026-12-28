const DAYS_PER_WEEK = 7;
const GRID_DAYS = 42;

export function startOfDay(at) {
    const date = new Date(at);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function nextMidnight(at) {
    const date = new Date(at);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

export function monthOf(at) {
    const date = new Date(at);
    return { year: date.getFullYear(), month: date.getMonth() };
}

export function shiftMonth({ year, month }, count) {
    const index = year * 12 + month + count;
    return { year: Math.floor(index / 12), month: (index % 12 + 12) % 12 };
}

export function sameMonth(a, b) {
    return a.year === b.year && a.month === b.month;
}

export function monthGrid({ year, month }, weekStart, today) {
    const lead = (DAYS_PER_WEEK + new Date(year, month, 1).getDay() - weekStart) % DAYS_PER_WEEK || DAYS_PER_WEEK;
    const marked = startOfDay(today);
    return Array.from({ length: GRID_DAYS }, (_, index) => {
        const date = new Date(year, month, 1 + index - lead);
        return {
            day: date.getDate(),
            weekday: date.getDay(),
            outside: date.getMonth() !== month,
            today: date.getTime() === marked,
        };
    });
}
