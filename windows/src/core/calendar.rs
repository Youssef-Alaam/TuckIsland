const MONTHS: [&str; 12] = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS_FULL: [&str; 7] = [
    "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];
const WEEKDAYS_SHORT: [&str; 7] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct YearMonth {
    pub year: i32,
    pub month: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CalendarDay {
    pub year: i32,
    pub month: u32,
    pub day: u32,
    pub outside: bool,
    pub today: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DateTimeParts {
    pub year: i32,
    pub month: u32,
    pub day: u32,
    pub weekday: u32,
    pub hour: u32,
    pub minute: u32,
}

pub fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

pub fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => if is_leap_year(year) { 29 } else { 28 },
        _ => 30,
    }
}

pub fn weekday_of(year: i32, month: u32, day: u32) -> u32 {
    let mut y = year;
    let m = month as i32;
    let d = day as i32;
    let t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
    if m < 3 {
        y -= 1;
    }
    ((y + y / 4 - y / 100 + y / 400 + t[(m - 1) as usize] + d).rem_euclid(7)) as u32
}

pub fn shift_month(ym: YearMonth, delta: i32) -> YearMonth {
    let total = ym.year * 12 + (ym.month as i32 - 1) + delta;
    let year = total.div_euclid(12);
    let month = (total.rem_euclid(12) + 1) as u32;
    YearMonth { year, month }
}

pub fn month_heading(ym: YearMonth) -> String {
    let idx = ((ym.month as usize).saturating_sub(1)).min(11);
    format!("{} {}", MONTHS[idx], ym.year)
}

pub fn weekday_headers(week_starts_monday: bool) -> [&'static str; 7] {
    let start = if week_starts_monday { 1 } else { 0 };
    let mut out = [""; 7];
    for i in 0..7 {
        out[i] = WEEKDAYS_SHORT[(start + i) % 7];
    }
    out
}

pub fn month_grid(ym: YearMonth, week_starts_monday: bool, today: (i32, u32, u32)) -> Vec<CalendarDay> {
    let start_wd = if week_starts_monday { 1 } else { 0 };
    let first_wd = weekday_of(ym.year, ym.month, 1);
    let leading = (first_wd + 7 - start_wd) % 7;
    let prev = shift_month(ym, -1);
    let prev_days = days_in_month(prev.year, prev.month);
    let cur_days = days_in_month(ym.year, ym.month);
    let next = shift_month(ym, 1);

    let mut cells = Vec::with_capacity(42);
    for slot in 0..42u32 {
        let (year, month, day, outside) = if slot < leading {
            let d = prev_days - leading + slot + 1;
            (prev.year, prev.month, d, true)
        } else if slot < leading + cur_days {
            let d = slot - leading + 1;
            (ym.year, ym.month, d, false)
        } else {
            let d = slot - leading - cur_days + 1;
            (next.year, next.month, d, true)
        };
        cells.push(CalendarDay {
            year,
            month,
            day,
            outside,
            today: (year, month, day) == today,
        });
    }
    cells
}

pub fn format_time_parts(dt: DateTimeParts, use_24h: bool) -> (String, String, String) {
    let wd = WEEKDAYS_FULL[(dt.weekday as usize).min(6)];
    let mo = MONTHS[((dt.month as usize).saturating_sub(1)).min(11)];
    let date_str = format!("{wd}, {mo} {}", dt.day);
    if use_24h {
        (format!("{:02}:{:02}", dt.hour, dt.minute), String::new(), date_str)
    } else {
        let h12 = match dt.hour % 12 {
            0 => 12,
            n => n,
        };
        let period = if dt.hour < 12 { "AM" } else { "PM" };
        (format!("{h12}:{:02}", dt.minute), period.to_string(), date_str)
    }
}

pub fn unix_ms_to_utc_parts(unix_ms: i64) -> DateTimeParts {
    let secs = unix_ms.div_euclid(1000);
    let days_since_epoch = secs.div_euclid(86_400);
    let sec_of_day = secs.rem_euclid(86_400);
    let hour = (sec_of_day / 3600) as u32;
    let minute = ((sec_of_day % 3600) / 60) as u32;
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let mut y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 {
        y += 1;
    }
    let year = y as i32;
    let month = m as u32;
    let day = d as u32;
    let weekday = weekday_of(year, month, day);
    DateTimeParts { year, month, day, weekday, hour, minute }
}
