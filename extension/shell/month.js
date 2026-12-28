import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

import { formatDateWithCFormatString } from 'resource:///org/gnome/shell/misc/dateUtils.js';

import { monthGrid, monthOf, sameMonth, shiftMonth } from '../core/calendar.js';
import { createColumn, createIconButton, createLabel, createRow, createTextButton, setText } from './pill.js';

const DAYS_PER_WEEK = 7;
const WEEKS = 6;
const SUNDAY = new Date(2023, 0, 1);
const HEADER_BUTTON = 'di-icon-button di-small-button';

function createWeek(styleClass) {
    const row = createRow('di-week', { x_align: Clutter.ActorAlign.CENTER });
    row.layout_manager.homogeneous = true;
    const labels = Array.from({ length: DAYS_PER_WEEK }, () => {
        const label = createLabel(styleClass, { x_expand: true, x_align: Clutter.ActorAlign.CENTER });
        row.add_child(label);
        return label;
    });
    return { row, labels };
}

export function createMonthCard() {
    const actor = createColumn('di-card');
    let shown = null;
    let today = null;

    const move = count => () => {
        shown = shiftMonth(shown, count);
        draw();
    };
    const heading = createLabel('di-month', { x_align: Clutter.ActorAlign.CENTER });
    const back = createTextButton('Today', 'di-button di-button-small', () => {
        shown = monthOf(today);
        draw();
    }, 'Show current month');
    const header = createRow('di-header');
    for (const child of [
        createIconButton('chevron-left', 'Previous month', move(-1), HEADER_BUTTON).button,
        heading,
        createIconButton('chevron-right', 'Next month', move(1), HEADER_BUTTON).button,
        new St.Widget({ x_expand: true }),
        back,
    ])
        header.add_child(child);

    const names = createWeek('di-weekday');
    const weeks = Array.from({ length: WEEKS }, () => createWeek('di-day'));
    const grid = createColumn('di-weeks');
    weeks.forEach(({ row }) => grid.add_child(row));
    for (const child of [header, names.row, grid])
        actor.add_child(child);

    const days = weeks.flatMap(({ labels }) => labels);
    const draw = () => {
        const weekStart = Shell.util_get_week_start();
        setText(heading, formatDateWithCFormatString(new Date(shown.year, shown.month, 1), '%OB %Y'));
        back.visible = !sameMonth(shown, monthOf(today));
        names.labels.forEach((label, index) => {
            const date = new Date(SUNDAY);
            date.setDate(SUNDAY.getDate() + weekStart + index);
            setText(label, formatDateWithCFormatString(date, '%a'));
        });
        monthGrid(shown, weekStart, today).forEach((day, index) => {
            const label = days[index];
            setText(label, day.day);
            label.style_class = day.today ? 'di-day di-today' : day.outside ? 'di-day di-outside' : 'di-day';
        });
    };
    const update = face => {
        if (shown !== null && today === face.today)
            return;
        ({ today } = face);
        shown = monthOf(today);
        draw();
    };
    const sleep = () => {
        shown = null;
    };
    return { actor, update, sleep };
}
