import {
    CHAIR, clamp, FLOOR, HOME, KNOB, LAMP, mix, MUZZLE, RIM, RUNNER, smooth, TAU, TUCK_STAGE, WAND,
} from './tuck.mjs';

const { width: WIDTH, height: HEIGHT, drop: DROP } = TUCK_STAGE;
const HALF_PI = Math.PI / 2;
const UPPER_ARM = 3.6;
const FOREARM = 4.2;
const REACH = 7.45;
const ARM_STEPS = 18;
const TAIL_STEPS = 8;
const TAIL_RADII = [4.2, 3.6, 2.5, 1.4];
const CHAIR_GONE = 52;
const LIGHT_LAYERS = 6;
const COVER_PANELS = 4;
const POPPER_TAIL = -3;
const CONFETTI = 30;
const SPECK = 0.24;
const BLOOM_RADIUS = 9;
const TIP_SPARKS = 7;

const hex = value => [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16));
const palette = colors => Object.freeze(Object.keys(colors).reduce((map, name) => {
    map[name] = hex(colors[name]);
    return map;
}, {}));

const C = palette({
    ink: '#000000', white: '#FFFFFF', face: '#F5F5F7', faceWarm: '#FFF6E4', shade: '#DCE1E8', shadeWarm: '#F0C987',
    browWarm: '#EBD3A8', cheek: '#F0B4AE', tongue: '#E0645C',
    hat: '#51A2DA', ridge: '#86C4EC', fold: '#3A82B5', lip: '#6DB2E0', knuckle: '#20587F',
    boot: '#3A82B5', sole: '#27608A', rim: '#2E2F33', snore: '#C4C4CA',
    bell: '#D9A35B', bellLow: '#A8743A', bellHot: '#FFF0CF', bellSlit: '#4A2E10', moonLit: '#FFDD9A',
    frame: '#5C616D', frameLight: '#9298A5',
    plush: '#E4CEAC', plushWarm: '#FBDDA2', plushLow: '#BFA27A', plushLowWarm: '#C9984F',
    plushLight: '#F6E9D0', plushLightWarm: '#FFF2CC',
    pole: '#94603F', poleWarm: '#C98A55', lampShade: '#A99B84', lampShadeWarm: '#FFE6AE', lampBandWarm: '#FFF6DC',
    lampHem: '#8A7D68', lampHemWarm: '#F0BE6A', lampTop: '#C6B99F', lampTopWarm: '#FFF1CC', glow: '#F6CE80',
    cover: '#C9643C', coverLow: '#8F4022', coverDim: '#A94E2C', coverLit: '#E08453',
    coverEdge: '#D97B50', coverEdgeLit: '#FFC08C', spineLit: '#FFB37E',
    page: '#FFF3DC', pageDim: '#EFE0C2', pageLow: '#D8C096', leaf: '#FFFDF6',
    silver: '#CBD2DC', band: '#4A4F5B', bandLight: '#A3ABB9',
});

const tone = (from, to, amount) => from.map((value, channel) => mix(value, to[channel], amount));
const rgba = ([red, green, blue], alpha = 1) =>
    `rgba(${Math.round(red)},${Math.round(green)},${Math.round(blue)},${clamp(alpha, 0, 1)})`;

class Pen {
    constructor(ctx) {
        this.ctx = ctx;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
    }

    begin() {
        this.ctx.beginPath();
        return this;
    }

    move(x, y) {
        this.ctx.moveTo(x, y);
        return this;
    }

    line(x, y) {
        this.ctx.lineTo(x, y);
        return this;
    }

    curve(ax, ay, bx, by, x, y) {
        this.ctx.bezierCurveTo(ax, ay, bx, by, x, y);
        return this;
    }

    quad(cx, cy, x, y) {
        this.ctx.quadraticCurveTo(cx, cy, x, y);
        return this;
    }

    close() {
        this.ctx.closePath();
        return this;
    }

    circle(x, y, radius) {
        const safe = Math.max(0, radius);
        this.ctx.moveTo(x + safe, y);
        this.ctx.arc(x, y, safe, 0, TAU);
        return this;
    }

    arc(x, y, radius, from, to) {
        this.ctx.arc(x, y, Math.max(0, radius), from, to);
        return this;
    }

    ellipse(x, y, rx, ry, angle = 0) {
        if (rx <= 0 || ry <= 0)
            return this;
        this.ctx.save();
        this.ctx.translate(x, y);
        this.ctx.rotate(angle);
        this.ctx.scale(rx, ry);
        this.ctx.moveTo(1, 0);
        this.ctx.arc(0, 0, 1, 0, TAU);
        this.ctx.restore();
        return this;
    }

    rect(x, y, width, height) {
        this.ctx.rect(x, y, width, height);
        return this;
    }

    round(x, y, width, height, top, bottom = top) {
        const { ctx } = this;
        const right = x + width;
        const low = y + height;
        ctx.moveTo(x + top, y);
        ctx.arc(right - top, y + top, top, -HALF_PI, 0);
        ctx.arc(right - bottom, low - bottom, bottom, 0, HALF_PI);
        ctx.arc(x + bottom, low - bottom, bottom, HALF_PI, Math.PI);
        ctx.arc(x + top, y + top, top, Math.PI, Math.PI + HALF_PI);
        ctx.closePath();
        return this;
    }

    fill(color, alpha = 1) {
        this.ctx.fillStyle = rgba(color, alpha);
        this.ctx.fill();
        return this;
    }

    stroke(color, width, alpha = 1) {
        this.ctx.strokeStyle = rgba(color, alpha);
        this.ctx.lineWidth = width;
        this.ctx.stroke();
        return this;
    }

    clip() {
        this.ctx.clip();
        return this;
    }

    scoped(draw) {
        this.ctx.save();
        try {
            draw();
        } finally {
            this.ctx.restore();
        }
    }

    translate(x, y) {
        this.ctx.translate(x, y);
    }

    rotate(angle) {
        this.ctx.rotate(angle);
    }

    scale(x, y) {
        this.ctx.scale(x, y);
    }

    bar(width, color, ...points) {
        this.begin().move(points[0], points[1]);
        for (let i = 2; i < points.length; i += 2)
            this.line(points[i], points[i + 1]);
        this.stroke(color, width);
    }
}

const warmth = r => clamp(r.v('lit'), 0, 1);
const blazing = r => clamp(r.v('blaze'), 0, 1.25);
const glowOnBody = r => clamp(Math.max(r.v('lit') * r.v('sit'), r.v('blaze') * 0.45), 0, 1);
const scatter = (i, step) => i * step % 1;
const heading = r => r.v('tilt') + r.v('rock') * r.v('sit');

function ride(pen, r, share) {
    const angle = r.v('rock') * share;
    const cx = CHAIR + r.v('chair');
    const cy = FLOOR - RUNNER;
    pen.translate(cx + RUNNER * angle, cy);
    pen.rotate(angle);
    pen.translate(-cx, -cy);
}

function enterBody(pen, r) {
    const lean = r.v('lean');
    const squash = r.v('s');
    ride(pen, r, r.v('sit'));
    pen.translate(HOME + r.v('x'), FLOOR + r.v('y') - 8);
    pen.rotate(r.v('rot'));
    pen.translate(0, 8);
    pen.rotate(r.v('tilt'));
    pen.scale(lean / Math.pow(squash, 0.75), squash * lean);
}

function bodyPath(pen, dx = 0, dy = 0) {
    pen.begin().move(-8.6 + dx, -6.6 + dy)
        .curve(-8.6 + dx, -2.7 + dy, -5.7 + dx, -1.5 + dy, dx, -1.5 + dy)
        .curve(5.7 + dx, -1.5 + dy, 8.6 + dx, -2.7 + dy, 8.6 + dx, -6.6 + dy)
        .curve(8.6 + dx, -12.4 + dy, 7.2 + dx, -14.8 + dy, dx, -14.8 + dy)
        .curve(-7.2 + dx, -14.8 + dy, -8.6 + dx, -12.4 + dy, -8.6 + dx, -6.6 + dy)
        .close();
}

function drawBoots(pen, r, outline) {
    const legs = r.v('legs');
    const kick = r.kick;
    const upright = Math.cos(r.v('rot')) < 0 ? -1 : 1;
    for (const side of [-1, 1]) {
        const dangling = legs > 0.3;
        const lift = dangling ? side * kick * 0.9 : -Math.max(0, side * kick);
        const y = -0.7 + 4.2 * legs + lift;
        const x = side * (3.7 - 0.5 * legs) + (dangling ? kick * 0.5 : 0);
        const cx = x + side * 0.5;
        if (legs > 0.06) {
            pen.begin().move(side * 3, -2).line(x, y)
                .stroke(outline ? C.ink : C.face, outline ? 4.2 : 2.4);
        }
        pen.begin().round(cx - 3, y - 2.05, 6, 3.65, 1.9, 1.1);
        if (outline) {
            pen.stroke(C.ink, 2);
            continue;
        }
        pen.fill(C.boot);
        pen.begin().round(cx - 2.85, y + 0.68, 5.7, 0.92, 0.25, 0.85).fill(C.sole);
        pen.begin().move(cx - 1.3, y - 1.05 * upright).line(cx + 0.5, y - 1.05 * upright).stroke(C.lip, 0.7);
    }
}

function drawEye(pen, r, side, x, y, squeeze) {
    const openness = Math.max(0, r.v(side < 0 ? 'eL' : 'eR'));
    if (openness <= 0.3) {
        const arc = r.v(side < 0 ? 'cL' : 'cR');
        pen.begin().move(x - 1.95 * squeeze, y + arc * 0.8)
            .quad(x, y - arc * 1.7, x + 1.95 * squeeze, y + arc * 0.8)
            .stroke(C.ink, 1.4);
        return;
    }
    const width = 1.55 * (0.55 + 0.45 * Math.min(openness, 1.35)) * squeeze;
    pen.begin().ellipse(x, y, width, 2.1 * Math.min(openness, 1.28)).fill(C.ink);
    if (openness > 0.75) {
        const upright = Math.cos(r.v('rot'));
        const glint = clamp(r.v('blaze'), 0, 1);
        pen.begin().circle(x + 0.5 * upright * squeeze - 0.75 * glint, y - 0.8 * upright * openness, 0.58 + 0.2 * glint)
            .fill(tone(C.white, C.moonLit, glint));
    }
}

function drawMouth(pen, r, x, y, squeeze) {
    const open = r.v('mo');
    const breadth = r.v('mw');
    const curl = r.v('mc');
    const width = 2.3 * breadth * squeeze;
    const smirk = r.v('mx') * 0.7;
    if (open > 0.08 && breadth < 0.6) {
        pen.begin().ellipse(x, y + 0.2, 0.85 + open * 0.95, 0.7 + open * 1.75).fill(C.ink);
    } else if (open > 0.12) {
        pen.begin().move(x - width, y - 0.7).quad(x, y - 0.2, x + width, y - 0.7)
            .curve(x + width, y + open * 3.3, x - width, y + open * 3.3, x - width, y - 0.7)
            .close().fill(C.ink).stroke(C.ink, 1);
        pen.begin().ellipse(x + 0.15, y + open * 1.45, Math.min(width * 0.68, 1.35 * breadth), open * 0.82).fill(C.tongue);
    } else {
        pen.begin().move(x - width, y - curl * 0.55 + smirk * 0.4)
            .quad(x + smirk * 0.5, y + curl * 1.75, x + width, y - curl * 0.55 - smirk)
            .stroke(C.ink, 1.3);
    }
}

function drawFace(pen, r) {
    const squeeze = Math.cos(r.yaw);
    if (squeeze < 0.12)
        return;
    const angle = -(r.v('rot') + r.v('tilt'));
    const gazeX = r.v('gx') * Math.cos(angle) - r.v('gy') * Math.sin(angle);
    const gazeY = r.v('gx') * Math.sin(angle) + r.v('gy') * Math.cos(angle);
    const x = gazeX * 2.2 + Math.sin(r.yaw) * 7.6;
    const y = gazeY * 1.15;
    for (const side of [-1, 1]) {
        pen.begin().ellipse(x * 0.75 + side * 5.7 * squeeze, -5.5 + y * 0.6, 1.75 * squeeze, 1.15)
            .fill(C.cheek, clamp(r.v('blush'), 0, 1));
    }
    for (const side of [-1, 1])
        drawEye(pen, r, side, x + side * 3.45 * squeeze, -8.5 + y, squeeze);
    drawMouth(pen, r, x * 1.05 + r.v('mx') * 1.1, -4.6 + y * 0.9, squeeze);
}

function hatFrame(r) {
    const left = r.v('bL');
    const right = r.v('bR');
    const { crown } = r;
    const up = r.at(0, -12);
    const dx = crown.x - up[0];
    const dy = crown.y - up[1];
    const length = Math.hypot(dx, dy) || 1;
    return {
        crown, up, dx, dy, length,
        normal: [-dy / length, dx / length],
        along: [dx / length * 4.6, dy / length * 4.6],
        brimLeft: r.at(-8.3, -13.1 + left),
        brimRight: r.at(8.3, -13.1 + right),
        sag: r.at(0, -15.4 + (left + right) / 2),
        baseLeft: r.at(-8.2, -14.2 + left * 0.8),
        baseRight: r.at(8.2, -14.2 + right * 0.8),
        beads: [crown, ...r.hat],
    };
}

function cuffPath(pen, r, lift = 0) {
    const left = r.v('bL');
    const right = r.v('bR');
    const from = r.at(-8, -12.9 + left + lift);
    const middle = r.at(0, -15 + (left + right) / 2 + lift);
    const to = r.at(8, -12.9 + right + lift);
    return pen.begin().move(...from).quad(...middle, ...to);
}

function drawCone(pen, frame, color, grow) {
    const { crown: S, normal: [nx, ny], along: [ux, uy], baseLeft: l, baseRight: q } = frame;
    pen.begin().move(...frame.brimLeft).line(...l)
        .quad(mix(l[0], S.x, 0.45) - nx * 3.6, mix(l[1], S.y, 0.45) - ny * 3.6, S.x - nx * 4.9, S.y - ny * 4.9)
        .curve(S.x - nx * 4 + ux, S.y - ny * 4 + uy, S.x + nx * 4 + ux, S.y + ny * 4 + uy,
            S.x + nx * 4.9, S.y + ny * 4.9)
        .quad(mix(q[0], S.x, 0.45) + nx * 3.6, mix(q[1], S.y, 0.45) + ny * 3.6, ...q)
        .line(...frame.brimRight).quad(...frame.sag, ...frame.brimLeft).close();
    if (grow)
        pen.stroke(color, grow * 2);
    pen.fill(color);
}

function spline(a, b, c, d, t) {
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t +
        (3 * b - a - 3 * c + d) * t * t * t);
}

function drawTail(pen, { beads, up, dx, dy, length, normal: [nx, ny] }, color, grow) {
    pen.begin();
    for (let i = 0; i < 3; i++) {
        const b = beads[i];
        const c = beads[i + 1];
        const a = beads[i - 1] ?? b;
        const d = beads[i + 2] ?? c;
        for (let n = i ? 0 : 2; n <= TAIL_STEPS; n++) {
            const t = n / TAIL_STEPS;
            const x = spline(a.x, b.x, c.x, d.x, t);
            const y = spline(a.y, b.y, c.y, d.y, t);
            const aside = Math.abs((x - up[0]) * nx + (y - up[1]) * ny);
            const room = Math.max(1.2, ((x - up[0]) * dx + (y - up[1]) * dy) / length - (i ? 1.3 : 2.6));
            const taper = mix(TAIL_RADII[i], TAIL_RADII[i + 1], t);
            const limit = i ? mix(room, taper, smooth(aside, 4, 6.5)) : room;
            pen.circle(x, y, Math.min(taper, limit) + grow);
        }
    }
    pen.fill(color);
}

function drawHat(pen, r, frame) {
    const { crown: S, normal: [nx, ny], along: [ux, uy], baseLeft: l } = frame;
    drawCone(pen, frame, C.hat, 0);
    drawTail(pen, frame, C.hat, 0);
    pen.begin().move(mix(l[0], S.x, 0.5) - nx * 0.9, mix(l[1], S.y, 0.5) - ny * 0.9)
        .quad(S.x - nx * 3.4, S.y - ny * 3.4, S.x - nx * 2.3 + ux * 0.36, S.y - ny * 2.3 + uy * 0.36)
        .stroke(C.ridge, 0.95);
    cuffPath(pen, r).stroke(C.fold, 2.9);
    cuffPath(pen, r, -0.85).stroke(C.lip, 0.65);
}

function drawBell(pen, [, , from, tip]) {
    const { x, y } = tip;
    pen.begin().circle(x, y, 2.15).stroke(C.ink, 1.6).fill(C.bellLow);
    pen.begin().circle(x - 0.22, y - 0.28, 1.78).fill(C.bell);
    pen.scoped(() => {
        pen.translate(x, y);
        pen.rotate(Math.atan2(y - from.y, x - from.x));
        pen.begin().move(0.75, 0).line(2.05, 0).stroke(C.bellSlit, 0.6);
    });
    pen.begin().circle(x - 0.7, y - 0.8, 0.6).fill(C.bellHot);
}

function drawHeadphones(pen, r) {
    const worn = r.v('phones');
    if (worn < 0.03)
        return;
    const lift = -30 * (1 - worn);
    const ear = side => {
        const [x, y] = r.at(side * 9.3, -8.7);
        return [x, y + lift];
    };
    const top = side => {
        const [x, y] = r.at(side * 9.4, -18.7);
        return [x, Math.max(y, 3.4) + lift];
    };
    const left = ear(-1);
    const right = ear(1);
    pen.begin().move(...left).curve(...top(-1), ...top(1), ...right)
        .stroke(C.ink, 3.9).stroke(C.band, 2.1).stroke(C.bandLight, 0.7);
    for (const [side, [x, y]] of [[-1, left], [1, right]]) {
        pen.scoped(() => {
            pen.translate(x, y);
            pen.rotate(heading(r));
            pen.begin().round(-2.2, -3.6, 4.4, 7.2, 2.1).stroke(C.ink, 1.8).fill(C.silver);
            pen.begin().round(side < 0 ? 0.3 : -2.1, -3.4, 1.8, 6.8, 0.9).fill(C.band);
            pen.begin().round(side < 0 ? -1.55 : 0.25, -2, 1.3, 4, 0.65).fill(C.fold);
        });
    }
}

function drawCharacter(pen, r) {
    const warm = glowOnBody(r);
    const upright = Math.cos(r.v('rot'));
    const frame = hatFrame(r);
    pen.scoped(() => {
        enterBody(pen, r);
        drawBoots(pen, r, true);
        bodyPath(pen);
        pen.stroke(C.ink, 2.2);
    });
    drawCone(pen, frame, C.ink, 1.1);
    drawTail(pen, frame, C.ink, 1.1);
    cuffPath(pen, r).stroke(C.ink, 5);
    pen.scoped(() => {
        enterBody(pen, r);
        drawBoots(pen, r, false);
        bodyPath(pen);
        pen.fill(tone(C.shade, C.shadeWarm, warm));
        pen.scoped(() => {
            pen.translate(-0.55, -0.45 * upright);
            pen.scale(0.92, 0.93);
            bodyPath(pen);
            pen.fill(tone(C.face, C.faceWarm, warm));
        });
        const left = r.v('bL');
        const right = r.v('bR');
        pen.begin().move(-7.9, -11.2 + left).quad(0, -13 + (left + right) / 2, 7.9, -11.2 + right)
            .stroke(tone(C.shade, C.browWarm, warm), 1.25);
        drawFace(pen, r);
    });
    drawHat(pen, r, frame);
    drawBell(pen, frame.beads);
    drawHeadphones(pen, r);
}

function pillowPath(pen, corners, bulges) {
    pen.begin().move(...corners[0]);
    corners.forEach(([x, y], i) => {
        const [nextX, nextY] = corners[(i + 1) % corners.length];
        const dx = nextX - x;
        const dy = nextY - y;
        const length = Math.hypot(dx, dy);
        const nx = dy / length * bulges[i];
        const ny = -dx / length * bulges[i];
        pen.curve(x + dx * 0.2 + nx, y + dy * 0.2 + ny, x + dx * 0.8 + nx, y + dy * 0.8 + ny, nextX, nextY);
    });
    return pen.close();
}

function drawPillow(pen, r, corners, bulges, lightX, lightY) {
    const warm = warmth(r);
    const low = tone(C.plushLow, C.plushLowWarm, warm);
    pillowPath(pen, corners, bulges).stroke(C.ink, 2).fill(low).stroke(low, 0.7);
    const cx = corners.reduce((sum, pt) => sum + pt[0], 0) / corners.length;
    const cy = corners.reduce((sum, pt) => sum + pt[1], 0) / corners.length;
    const inset = corners.map(([x, y]) => [
        mix(x, cx, 0.08) + lightX * 0.45,
        mix(y, cy, 0.08) + lightY * 0.45,
    ]);
    pillowPath(pen, inset, bulges.map(b => b * 0.85)).fill(tone(C.plush, C.plushWarm, warm));
}

function drawSeam(pen, r, width, x, y, ...curve) {
    pen.begin().move(x, y).quad(...curve).stroke(tone(C.plushLight, C.plushLightWarm, warmth(r)), width);
}

function onChair(pen, r, draw) {
    if (r.v('chair') > CHAIR_GONE)
        return;
    pen.scoped(() => {
        ride(pen, r, 1);
        pen.translate(CHAIR + r.v('chair'), FLOOR);
        draw();
    });
}

function drawChair(pen, r) {
    onChair(pen, r, () => {
        pen.bar(1.7, C.frame, 9.4, -2.2, 10.6, -8, 16.6, -20.4);
        drawPillow(pen, r, [[-3, -19.8], [15.2, -22], [12.8, -6], [-3, -6]], [1, 1, 0.3, 0.3], -1.1, -0.5);
        drawSeam(pen, r, 0.7, 9.4, -20.2, 12.2, -20.6, 12.6, -18.4);
        drawPillow(pen, r, [[-14, -11.6], [-5, -13], [-4, -8], [-13.4, -7.4]], [0.9, 0.3, 0.4, 0.8], -0.4, -0.9);
        drawPillow(pen, r, [[-15, -7.9], [8, -8.2], [9, -3.8], [-14, -3.6]], [1.2, 0.3, 0.7, 0.7], -0.3, -1.1);
        drawSeam(pen, r, 0.6, -12.4, -7.2, -10, -8, -7, -7.9);
        pen.bar(1.7, C.frame, -10.2, -3.4, -8.8, -5);
        pen.bar(1.5, C.frame, -9.4, -3.9, 9.6, -3.9);
        pen.bar(1.7, C.frame, 9.4, -3.1, 8.8, -6);
        pen.begin().arc(0, -RUNNER, RUNNER - 0.6, HALF_PI - 0.66, HALF_PI + 0.66)
            .stroke(C.ink, 3.2).stroke(C.frame, 1.7);
        pen.begin().arc(0, -RUNNER, RUNNER - 1, HALF_PI + 0.12, HALF_PI + 0.62).stroke(C.frameLight, 0.55);
    });
}

function drawArmrest(pen, r) {
    onChair(pen, r, () => {
        const sink = 3.4 * clamp(r.v('reach'), 0, 1);
        drawPillow(pen, r, [
            [7.8, -9.8 + sink], [14.6, -11 + sink], [18, -7.4 + sink * 0.55], [8, -5.4 + sink * 0.2],
        ], [0.9, 0.6, 0.9, 0.5], -0.4, -1.2);
        drawSeam(pen, r, 0.7, 9.4, -9.9 + sink, 11.4, -11 + sink, 13.8, -10.4 + sink);
    });
}

function drawLampLight(pen, r) {
    const lit = clamp(r.v('lit'), 0, 1.1);
    const raised = r.v('lamp');
    if (lit < 0.02 || raised < 0.4)
        return;
    const top = FLOOR - 14.6 * raised;
    const cone = (left, right, strength) => {
        for (let layer = 0; layer <= LIGHT_LAYERS; layer++) {
            const depth = 1 - layer / (LIGHT_LAYERS + 1);
            pen.begin().move(LAMP - 5.4, top).line(LAMP + 5.4, top)
                .line(LAMP + mix(5.4, right, depth), mix(top, HEIGHT, depth))
                .line(LAMP - mix(5.4, left, depth), mix(top, HEIGHT, depth)).close()
                .fill(C.glow, strength * lit * (layer ? 0.9 / LIGHT_LAYERS : 1));
        }
    };
    cone(54, 30, 0.17);
    cone(33, 20, 0.16);
    pen.begin().move(LAMP - 4, top - 7.6).line(LAMP + 4, top - 7.6).line(LAMP + 9, 0).line(LAMP - 9, 0).close()
        .fill(C.glow, 0.2 * lit);
    pen.begin().ellipse(LAMP - 20, FLOOR + 1, 33, 1.1).fill(C.glow, 0.34 * lit);
}

function drawLamp(pen, r) {
    const raised = r.v('lamp');
    const lit = warmth(r);
    if (raised < 0.04)
        return;
    pen.scoped(() => {
        const shade = tone(C.lampShade, C.lampShadeWarm, lit);
        pen.translate(LAMP, FLOOR);
        pen.scale(Math.min(1.06, 0.35 + raised * 0.65), raised);
        pen.begin().round(-3.3, -1, 6.6, 1.5, 0.75).fill(C.pole);
        pen.bar(1.25, tone(C.pole, C.poleWarm, lit), 0, -1, 0, -15);
        pen.begin().move(-5, -21.9).line(5, -21.9).line(5.6, -14.4).line(-5.6, -14.4).close()
            .stroke(C.ink, 2).fill(shade).stroke(shade, 0.9);
        pen.begin().rect(-5.6, -16.8, 11.2, 2.4).fill(tone(C.lampShade, C.lampBandWarm, lit));
        pen.bar(0.8, tone(C.lampHem, C.lampHemWarm, lit), -5.5, -14.3, 5.5, -14.3);
        pen.bar(0.7, tone(C.lampTop, C.lampTopWarm, lit), -4.8, -21.7, 4.8, -21.7);
    });
    const chain = clamp((raised - 0.75) * 4, 0, 1);
    if (!chain)
        return;
    const [x, knobY] = KNOB;
    const y = knobY - (1 - chain) * 2 + r.v('pull') * 2.6;
    pen.bar(0.65, C.bell, x, FLOOR - 14.2 * raised, x, y);
    pen.begin().circle(x, y, 0.95).fill(C.bellHot);
}

function drawTurningPage(pen, flip, top, rise) {
    const angle = Math.PI * (1 - flip);
    const across = Math.cos(angle);
    const lift = Math.sin(angle);
    const x = 5.5 * across;
    const y = top - 0.8 - rise * Math.abs(across) - 3.9 * lift;
    pen.begin().move(0, top + 0.4)
        .quad(x * 0.42 - 1.5 * lift * (1 - flip * 0.6), top - 1.2 - 3 * lift, x, y)
        .line(x * 0.96, top + 1.5).line(0, top + 2.5).close()
        .stroke(C.ink, 1.5).fill(C.leaf).stroke(C.pageLow, 0.45);
}

function drawMoon(pen, x, y, color, coverColor) {
    pen.scoped(() => {
        pen.begin().circle(x, y, 1.3).fill(color);
        pen.begin().circle(x + 0.62, y - 0.42, 1.02).fill(coverColor);
    });
}

function drawBook(pen, r) {
    const shown = r.v('book');
    if (shown < 0.05)
        return;
    const [bookX, bookY] = r.at(r.v('bx'), r.v('by'));
    const open = clamp(r.v('open'), 0, 1.06);
    const size = clamp(shown, 0, 1.05);
    const warm = warmth(r);
    const right = mix(4.6, 6.1, open);
    const left = -mix(0.5, 6.1, open);
    const rise = mix(0.35, 1.25, open);
    const top = -2.1;
    const bottom = 3.3;
    const spread = open > 0.12;
    const sides = spread ? [right, left] : [right];
    const board = (edge, from = 0) => pen.begin()
        .move(edge * from, top - rise * from).line(edge, top - rise)
        .line(edge, bottom - rise * 0.75).line(edge * from, bottom - rise * 0.75 * from).close();
    const pages = edge => {
        const end = edge - Math.sign(edge) * 0.55;
        return pen.begin().move(0, top + 0.5).line(0, top - 0.35)
            .curve(end * 0.22, top - 1.25 - rise * 0.3, end * 0.6, top - 0.95 - rise * 0.75, end, top - 0.7 - rise)
            .line(end, top + 1).close();
    };
    const drawCover = (edge, inner, outer) => {
        for (let panel = 0; panel < COVER_PANELS; panel++) {
            board(edge, panel / COVER_PANELS)
                .fill(tone(inner, outer, (panel + 0.5) / COVER_PANELS));
        }
    };
    pen.scoped(() => {
        pen.translate(bookX, bookY);
        pen.rotate(heading(r));
        pen.scale(size, size);
        pen.translate(-2.1 * (1 - open), 0);
        sides.forEach(edge => board(edge).stroke(C.ink, 2));
        sides.forEach(edge => pages(edge).stroke(C.ink, 2));
        if (r.flip > 0 && r.flip < 1)
            drawTurningPage(pen, r.flip, top, rise);
        sides.forEach(edge => pages(edge).fill(tone(C.pageDim, C.page, warm)).stroke(C.pageLow, 0.4));
        const litCover = tone(C.cover, C.coverLit, 0.35 + 0.65 * warm);
        drawCover(right, C.cover, litCover);
        if (spread)
            drawCover(left, C.coverDim, C.coverLow);
        const edgeY = top + 0.2 - rise * 0.1;
        const tipY = top + 0.25 - rise * 0.95;
        pen.bar(0.5, tone(C.coverEdge, C.coverEdgeLit, warm), 0.6, edgeY, right - 0.3, tipY);
        if (spread)
            pen.bar(0.45, C.cover, -0.6, edgeY, left + 0.3, tipY);
        pen.bar(1.5, C.coverDim, 0, top + 0.75, 0, bottom - 0.75);
        pen.bar(0.5, tone(C.coverEdge, C.spineLit, warm), 0.35, top + 0.8, 0.35, bottom - 0.9);
        pen.bar(0.45, C.bell, -0.6, top + 1.7, 0.6, top + 1.7);
        pen.bar(0.45, C.bell, -0.6, bottom - 1.6, 0.6, bottom - 1.6);
        drawMoon(pen, right * 0.36, 0.1 - rise * 0.4, tone(C.bell, C.moonLit, warm),
            tone(C.cover, litCover, 0.375));
    });
}

function starPath(pen, x, y, points, outer, inner, angle) {
    for (let i = 0; i < points * 2; i++) {
        const radius = i % 2 ? inner : outer;
        const turn = angle + Math.PI * i / points;
        const px = x + Math.cos(turn) * radius;
        const py = y + Math.sin(turn) * radius;
        if (i)
            pen.line(px, py);
        else
            pen.move(px, py);
    }
    return pen.close();
}

function inHand(pen, r, size, draw) {
    const [x, y] = r.at(r.v('lx'), r.v('ly'));
    pen.scoped(() => {
        pen.translate(x, y);
        pen.rotate(r.v('rot') + heading(r) + r.v('aim'));
        pen.scale(size, size);
        draw();
    });
}

function drawPopper(pen, r) {
    const size = clamp(r.v('popper'), 0, 1.25);
    if (size < 0.05)
        return;
    const half = x => mix(0.9, 3.3, (x - POPPER_TAIL) / (MUZZLE - POPPER_TAIL));
    const slab = (from, to, top, bottom) => pen.begin()
        .move(from, half(from) * top).line(to, half(to) * top)
        .line(to, half(to) * bottom).line(from, half(from) * bottom).close();
    const stripe = (from, to) => pen.begin()
        .move(from, -half(from)).line(to, -half(to))
        .line(to + 0.9, half(to + 0.9)).line(from + 0.9, half(from + 0.9)).close();
    const cord = clamp(r.v('cord'), 0, 1);
    const angle = r.v('rot') + heading(r) + r.v('aim');
    const [handX, handY] = r.at(r.v('lx'), r.v('ly'));
    const tail = [handX + POPPER_TAIL * size * Math.cos(angle), handY + POPPER_TAIL * size * Math.sin(angle)];
    const pulled = r.at(r.v('rx'), r.v('ry'));
    const end = [mix(tail[0] + 0.8, pulled[0], cord), mix(tail[1] + 3.2, pulled[1], cord)];
    const sag = 1.6 * (1 - cord);
    pen.begin().move(...tail).quad((tail[0] + end[0]) / 2 + sag, (tail[1] + end[1]) / 2 + 0.4, ...end)
        .stroke(C.ink, 2).stroke(C.bell, 0.8);
    if (cord < 0.5)
        pen.begin().circle(end[0], end[1], 0.85).fill(C.bell);
    inHand(pen, r, size, () => {
        slab(POPPER_TAIL, MUZZLE, -1, 1).stroke(C.ink, 2.2);
        pen.begin().ellipse(MUZZLE, 0, 1.35, 3.6).stroke(C.ink, 2);
        slab(POPPER_TAIL, MUZZLE, -1, 1).fill(C.tongue).stroke(C.tongue, 0.5);
        stripe(0.7, 2).fill(C.page);
        stripe(3.5, 4.8).fill(C.page);
        slab(POPPER_TAIL, MUZZLE, 0.45, 1).fill(C.coverLow, 0.32);
        pen.begin().ellipse(MUZZLE, 0, 1.35, 3.6).fill(C.bell);
        pen.begin().ellipse(MUZZLE + 0.2, 0, 0.75, 2.7).fill(C.bellSlit);
    });
}

function drawWand(pen, r) {
    const size = clamp(r.v('wand'), 0, 1.1);
    if (size < 0.05)
        return;
    const blaze = blazing(r);
    inHand(pen, r, size, () => {
        pen.bar(2.2, C.ink, -2.4, 0, WAND, 0);
        pen.bar(0.75, C.frameLight, -2.4, 0, WAND, 0);
        pen.bar(1.25, C.band, 5, 0, WAND - 0.2, 0);
        pen.bar(1.25, tone(C.band, C.bell, clamp(blaze, 0, 1)), WAND - 1.6, 0, WAND - 0.2, 0);
        if (blaze < 0.04)
            return;
        for (let i = 0; i < TIP_SPARKS; i++) {
            const turn = r.t * 3.4 + i / TIP_SPARKS;
            const phase = turn % 1;
            const angle = (Math.floor(turn) * 0.618 + i / TIP_SPARKS) * TAU;
            const from = (2.6 + 2.8 * phase) * blaze;
            const to = from + 2.2 * (1 - phase) * blaze;
            pen.bar(0.8, i % 2 ? C.moonLit : C.bell,
                WAND + Math.cos(angle) * from, Math.sin(angle) * from, WAND + Math.cos(angle) * to, Math.sin(angle) * to);
        }
        const spin = Math.floor(r.t * 15) * 0.4;
        starPath(pen.begin(), WAND, 0, 8, 3.1 * blaze, 1.25 * blaze, spin).fill(C.moonLit);
        starPath(pen.begin(), WAND, 0, 4, 1.9 * blaze, 0.8 * blaze, spin + 0.4).fill(C.white);
    });
}

function solveArm(r, side) {
    const key = side < 0 ? 'l' : 'r';
    const share = name => clamp(r.v(name), 0, 1);
    const grip = share('grip');
    const angle = r.v('rot') + heading(r);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const shoulder = r.at(side * 7.9, -4.9 - (side > 0 ? 1.2 * share('reach') : 0));
    let hand = r.at(r.v(`${key}x`), r.v(`${key}y`));
    const pull = (x, y, amount) => {
        hand = [mix(hand[0], x, amount), mix(hand[1], y, amount)];
    };
    if (side > 0) {
        const rock = r.v('rock');
        const [restX, restY] = [-12.6, RUNNER - 10.4];
        pull(CHAIR + r.v('chair') + RUNNER * rock + restX * Math.cos(rock) - restY * Math.sin(rock),
            FLOOR - RUNNER + restX * Math.sin(rock) + restY * Math.cos(rock), share('haul'));
        pull(KNOB[0] + 0.2, KNOB[1] + r.v('pull') * 2.6, share('reach'));
    }
    pull(HOME - side * 10.8, RIM + 0.6, grip);
    let dx = hand[0] - shoulder[0];
    let dy = hand[1] - shoulder[1];
    let distance = Math.hypot(dx, dy) || 0.01;
    if (distance > REACH) {
        dx *= REACH / distance;
        dy *= REACH / distance;
        distance = REACH;
    }
    const ux = dx / distance;
    const uy = dy / distance;
    const span = Math.max(distance, 1.6);
    const along = clamp((UPPER_ARM ** 2 - FOREARM ** 2 + span ** 2) / (2 * span), 0, UPPER_ARM);
    const height = Math.sqrt(UPPER_ARM ** 2 - along ** 2);
    const outX = side * mix(0.6, 1, grip);
    const outY = mix(0.8, -0.25, grip);
    const facing = clamp((ux * (outX * s + outY * c) - uy * (outX * c - outY * s)) * 1.7, -1, 1);
    const bend = facing * height * smooth(distance, 0.6, 2.6);
    return {
        key, side, grip, angle, distance, shoulder,
        hold: share('hold'),
        busy: side > 0 ? Math.max(share('reach'), share('haul')) : 0,
        elbow: [shoulder[0] + ux * along - uy * bend, shoulder[1] + uy * along + ux * bend],
        wrist: [shoulder[0] + dx, shoulder[1] + dy],
    };
}

function armSpine({ shoulder, elbow, wrist }) {
    return Array.from({ length: ARM_STEPS + 1 }, (_step, i) => {
        const t = i / ARM_STEPS;
        const a = (1 - t) * (1 - t);
        const b = 2 * t * (1 - t) * 1.6;
        const c = t * t;
        const total = a + b + c;
        return [
            (a * shoulder[0] + b * elbow[0] + c * wrist[0]) / total,
            (a * shoulder[1] + b * elbow[1] + c * wrist[1]) / total,
        ];
    });
}

function drawSleeve(pen, r, arm) {
    const spine = armSpine(arm);
    const warm = glowOnBody(r);
    const slim = 0.5 + 0.5 * smooth(arm.distance, 1.9, 3.3);
    const girth = t => (1.5 - 0.42 * t) * slim;
    const sleeve = (color, radius, shiftX = 0, shiftY = 0) => {
        const back = [];
        pen.begin();
        spine.forEach(([x, y], i) => {
            const [beforeX, beforeY] = spine[Math.max(0, i - 1)];
            const [afterX, afterY] = spine[Math.min(ARM_STEPS, i + 1)];
            const t = i / ARM_STEPS;
            const length = Math.hypot(afterX - beforeX, afterY - beforeY) || 1;
            const nx = (beforeY - afterY) / length * radius(t);
            const ny = (afterX - beforeX) / length * radius(t);
            const cx = x + shiftX * t;
            const cy = y + shiftY * t;
            if (i)
                pen.line(cx + nx, cy + ny);
            else
                pen.move(cx + nx, cy + ny);
            back.push([cx - nx, cy - ny]);
        });
        back.reverse().forEach(point => pen.line(...point));
        pen.close().fill(color);
        pen.begin().circle(...arm.shoulder, radius(0)).fill(color);
    };
    sleeve(C.ink, t => girth(t) + 1.05 * smooth(t, 0.1, 0.42) - 0.5 * (1 - smooth(t, 0, 0.2)));
    sleeve(tone(C.shade, C.shadeWarm, warm), girth);
    sleeve(tone(C.face, C.faceWarm, warm), t => girth(t) - 0.3 * t, -0.3, -0.35);
}

function drawMitt(pen, r, { key, side, grip, hold, busy, angle, distance, wrist: [x, y] }) {
    const size = r.v(`${key}s`) * 2.2;
    const thumb = smooth(distance, 3.4, 5.2) * smooth(-r.v(`${key}y`), 3, 5.5) * (1 - grip) * (1 - hold) * (1 - busy);
    const thumbAngle = -HALF_PI - side * 0.85 + angle;
    const thumbReach = size * (0.62 + thumb * 0.42);
    const thumbX = x + Math.cos(thumbAngle) * thumbReach;
    const thumbY = y + Math.sin(thumbAngle) * thumbReach;
    for (const [color, grow] of [[C.ink, 0.95], [C.hat, 0]]) {
        pen.begin().ellipse(x, y, size + grip * 0.25 + grow, size + grip * 0.5 + grow)
            .circle(thumbX, thumbY, 0.95 + grow).fill(color);
    }
    if (grip > 0.6) {
        pen.begin();
        for (const offset of [-0.8, 0.8])
            pen.move(x + offset, y + 0.5).line(x + offset, y + 2.2);
        pen.stroke(C.knuckle, 0.6);
    } else {
        pen.begin().arc(x, y, size * 0.56, -2.7, -1.5).stroke(C.ridge, 0.65);
    }
    if (hold > 0.5) {
        pen.begin();
        for (const offset of [-0.45, 0.75])
            pen.move(x - side * 0.7, y + offset).line(x - side * 1.75, y + offset + 0.1);
        pen.stroke(C.knuckle, 0.5, (hold - 0.5) * 2);
    }
}

function drawCast(pen, r, peeking) {
    const [left, right] = [-1, 1].map(side => solveArm(r, side));
    const bookInFront = r.v('bx') < 4;
    drawLamp(pen, r);
    drawChair(pen, r);
    drawCharacter(pen, r);
    if (!peeking)
        drawSleeve(pen, r, left);
    if (!bookInFront)
        drawBook(pen, r);
    drawArmrest(pen, r);
    if (!peeking)
        drawSleeve(pen, r, right);
    if (bookInFront)
        drawBook(pen, r);
    drawPopper(pen, r);
    drawWand(pen, r);
    if (!peeking) {
        drawMitt(pen, r, left);
        drawMitt(pen, r, right);
    }
}

function drawNote(pen, { x, y, n, age, life }) {
    const k = age / life;
    const color = n % 2 ? C.face : C.ridge;
    const alpha = smooth(k, 0, 0.14) * (1 - smooth(k, 0.68, 1));
    const head = (cx, cy) => pen.begin().ellipse(cx, cy, 1.55, 1.2, -0.35).fill(color, alpha);
    pen.scoped(() => {
        pen.translate(x + 51 * k, y - 3.2 * k + Math.sin(age * 4.2 + n) * 1.5);
        pen.rotate(0.16 * Math.sin(age * 4.2 + n + 1));
        if (n % 3 === 1) {
            head(-2.6, 2.7);
            head(2, 2.1);
            pen.begin().move(-1.4, 2.5).line(-1.4, -3).move(3.2, 1.9).line(3.2, -3.6).stroke(color, 0.95, alpha);
            pen.begin().move(-1.4, -2.6).line(3.2, -3.2).stroke(color, 1.7, alpha);
        } else {
            head(-1, 2.6);
            pen.begin().move(0.2, 2.4).line(0.2, -3.4).quad(0.6, -1.7, 2.6, -0.9).stroke(color, 0.95, alpha);
        }
    });
}

function drawSnore(pen, { x, y, age, life }) {
    const k = age / life;
    const size = 1.5 + 1.3 * k;
    pen.scoped(() => {
        pen.translate(x - 34 * k, y - 5.5 * k + Math.sin(age * 2.4) * 1.3);
        pen.rotate(-0.14 + 0.12 * Math.sin(age * 2));
        pen.begin().move(-size, -size * 1.1).line(size, -size * 1.1).line(-size, size * 1.1).line(size, size * 1.1)
            .stroke(C.snore, 1.15, smooth(k, 0, 0.15) * (1 - smooth(k, 0.6, 1)));
    });
}

function drawRing(pen, { x, y, age, life }) {
    for (const lag of [0, 0.13]) {
        const k = (age - lag) / (life - lag);
        if (k <= 0)
            continue;
        pen.begin().circle(x, y, 3 + (1 - Math.pow(1 - k, 2.1)) * 36)
            .stroke(C.face, 1.3 - k * 0.6, (lag ? 0.28 : 0.62) * Math.pow(1 - k, 1.4));
    }
}

function drawRocket(pen, { x, y, n, age, life }) {
    const at = k => [x + (n % 2 ? -5 : 5) * (1 - k), mix(HEIGHT + 1, y, 1 - (1 - k) * (1 - k))];
    const k = age / life;
    const [headX, headY] = at(k);
    pen.begin().move(...at(Math.max(0, k - 0.2))).line(headX, headY).stroke(C.bell, 0.9);
    pen.begin().circle(headX, headY, 1).fill(C.bellHot);
    for (const lag of [0.3, 0.42]) {
        if (k > lag)
            pen.begin().circle(...at(k - lag), 0.95 - lag * 1.3).fill(C.bell);
    }
}

const BLOOMS = [
    ['moonLit', 'tongue'], ['ridge', 'face'], ['tongue', 'moonLit'], ['bell', 'ridge'], ['ridge', 'moonLit'],
];

function drawBloom(pen, { x, y, n, age, life }) {
    const k = age / life;
    const [main, accent] = BLOOMS[n % BLOOMS.length].map(name => C[name]);
    const grow = 1 - Math.pow(1 - clamp(k / 0.42, 0, 1), 3);
    const left = 1 - smooth(k, 0.5, 1);
    if (left < SPECK)
        return;
    const reach = BLOOM_RADIUS * grow;
    const cy = y + 1.8 * k * k;
    const style = n % 3;
    const petals = [10, 8, 9][style];
    for (let i = 0; i < petals; i++) {
        const angle = TAU * i / petals - HALF_PI;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const hollow = reach * smooth(k, 0.2, 0.8) * 0.86;
        if (style === 0) {
            pen.bar(1.05 * left, main, x + c * hollow, cy + s * hollow, x + c * reach * 0.86, cy + s * reach * 0.86);
            pen.begin().circle(x + c * reach, cy + s * reach, 0.95 * left).fill(accent);
            const between = angle + Math.PI / petals;
            pen.begin().circle(x + Math.cos(between) * reach * 0.56, cy + Math.sin(between) * reach * 0.56, 0.7 * left)
                .fill(main);
        } else if (style === 1) {
            starPath(pen.begin(), x + c * reach, cy + s * reach, 4, 2 * left, 0.7 * left, age * 1.5).fill(main);
            pen.bar(0.85 * left, accent, x + c * hollow * 0.7, cy + s * hollow * 0.7,
                x + c * reach * 0.62, cy + s * reach * 0.62);
        } else {
            const droop = 4.5 * k * k;
            const tipX = x + c * reach;
            const tipY = cy + s * reach + droop;
            pen.begin().move(x + c * hollow, cy + s * hollow + droop * 0.3)
                .quad(x + c * mix(hollow, reach, 0.6), cy + s * mix(hollow, reach, 0.6) - 0.6, tipX, tipY)
                .stroke(main, 1.1 * left);
            pen.begin().circle(tipX, tipY, 0.9 * left).fill(accent);
        }
    }
    const heart = 2.6 * (1 - smooth(k, 0.05, 0.36));
    if (heart > 0.05)
        starPath(pen.begin(), x, cy, 8, heart, heart * 0.45, 0).fill(C.white);
}

const PAPER = [C.tongue, C.ridge, C.moonLit, C.face, C.hat];

function drawConfetti(pen, { x, y, n, age, life }) {
    const small = n > 0;
    const spread = 1 - Math.exp(-4.2 * age);
    const lift = 1 - Math.exp(-5.5 * age);
    const shrink = 1 - smooth(age / life, 0.78, 1);
    if (shrink < SPECK)
        return;
    const fall = 3 * age + (small ? 4 : 1.7) * age * age;
    for (let i = 0; i < (small ? 5 : CONFETTI); i++) {
        const far = scatter(i + 1, 0.618034);
        const high = scatter(i + 1, 0.754878);
        const size = (1.12 + 0.45 * scatter(i, 0.56984)) * shrink * smooth(age, 0, 0.07);
        const dx = small ? 5 - 15 * far : i % 8 === 7 ? 27 + 10 * far : -5 - 76 * far;
        const px = x + dx * spread + Math.sin(age * 3.1 + i * 2) * 1.3 * lift;
        const py = Math.min(y + (small ? -3 - 5 * high : 3 - 17 * high) * lift + fall * (0.75 + 0.5 * far), HEIGHT - 2.6);
        const landed = py >= HEIGHT - 2.6;
        const flip = landed ? 0.45 : 0.35 + 0.65 * Math.abs(Math.cos(age * (4 + 3 * high) + i));
        const color = PAPER[i % PAPER.length];
        pen.scoped(() => {
            pen.translate(px, py);
            pen.rotate(landed ? 0 : age * (2.6 - 5.2 * high) + i);
            pen.scale(1, flip);
            if (i % 3 === 0)
                pen.begin().move(-1.15 * size, 0.9 * size).line(1.15 * size, 0.9 * size).line(0, -1.15 * size).close();
            else if (i % 3 === 1)
                pen.begin().circle(0, 0, 0.92 * size);
            else
                pen.begin().rect(-1.15 * size, -0.7 * size, 2.3 * size, 1.4 * size);
            pen.fill(color);
        });
    }
    const ribbons = small ? [[-7, -5, -2.2, 5]] : [[-24, -8, -2.75, 14], [-44, -3, -3.05, 16], [-9, -11, -2.1, 11]];
    ribbons.forEach(([dx, dy, angle, length], i) => {
        const drawn = length * smooth(age, 0, 0.32) * shrink;
        if (drawn < 0.4)
            return;
        const turn = mix(angle, -Math.PI + 0.12 * Math.sin(age * 2.4 + i), smooth(age, 0.3, 1.5));
        const wave = 1.7 * smooth(age, 0.03, 0.3) * shrink;
        const cy = Math.min(y + dy * lift + fall * 0.8, HEIGHT - 4);
        pen.scoped(() => {
            pen.translate(x + dx * spread, cy);
            pen.rotate(turn);
            pen.begin();
            for (let step = 0; step <= 28; step++) {
                const along = step / 28;
                const curl = along * TAU * length / 5 + age * 3;
                const px = (along - 0.5) * drawn + Math.cos(curl) * wave * 0.75;
                const py = Math.sin(curl) * wave;
                if (step)
                    pen.line(px, py);
                else
                    pen.move(px, py);
            }
            pen.stroke(PAPER[(i + (small ? 2 : 0)) % PAPER.length], 0.95);
        });
    });
}

function drawEmber(pen, { x, y, n, age, life }) {
    const k = age / life;
    const luck = scatter(n, 0.618034);
    const flung = n % 3 === 0;
    const size = (flung ? 2.3 : 1.6) * (1 - k * k);
    if (size < SPECK * 2)
        return;
    const drift = flung ? -(16 + 20 * luck) * k * (2 - k) : (luck - 0.5) * 8 * k;
    const sink = flung ? 13 * k * k - 7 * k : 7 * k * k - 1.2 * k;
    starPath(pen.begin(), x + drift, y + sink, 4, size, size * 0.34, n * 0.7 + age * 2)
        .fill(n % 2 ? C.moonLit : C.bell);
}

const SPARKS = Object.freeze({
    tick: { angles: [-2.35, -3.14, 2.35], radius: 4, color: C.face },
    click: { angles: [0.35, 1.3, 2.5], radius: 4, color: C.bellHot },
    ting: { angles: [-2.45, -3.14, 2.45], radius: 3, color: C.bellHot },
    pop: { angles: [-1.75, -2.6, 2.8], radius: 3.4, color: C.bellHot },
});

function drawSpark(pen, r, { kind, x, y, age, life }) {
    const { angles, radius, color } = SPARKS[kind];
    const k = age / life;
    const from = radius + (1 - (1 - k) * (1 - k)) * 2.4;
    const to = from + 2.4 * (1 - k);
    const center = kind === 'ting' ? r.hat[2] : { x, y };
    pen.begin();
    for (const angle of angles) {
        pen.move(center.x + Math.cos(angle) * from, center.y + Math.sin(angle) * from)
            .line(center.x + Math.cos(angle) * to, center.y + Math.sin(angle) * to);
    }
    pen.stroke(color, 1.1);
}

const DRIFTERS = Object.freeze({
    note: drawNote, z: drawSnore, ring: drawRing, rocket: drawRocket, bloom: drawBloom,
});
const FLURRIES = Object.freeze({ confetti: drawConfetti, ember: drawEmber });

function drawEffect(painters, pen, effect) {
    const paint = painters[effect.kind];
    if (paint)
        paint(pen, effect);
}

function drawRim(pen) {
    pen.ctx.lineCap = 'butt';
    pen.begin().move(HOME - 14, RIM - 1).line(HOME + 13, RIM - 1).stroke(C.ink, 1.3);
    pen.begin().move(HOME - 14, RIM).line(HOME + 13, RIM).stroke(C.rim, 1);
    pen.ctx.lineCap = 'round';
}

function jolt(pen, r) {
    const share = 1 - clamp(r.v('grip'), 0, 1);
    pen.translate(HOME, HEIGHT / 2 + r.v('pdy') * share);
    pen.rotate(r.v('prot') * share);
    pen.translate(-HOME, -HEIGHT / 2);
}

export function paintTuck(ctx, r, pillWidth) {
    const pen = new Pen(ctx);
    const left = WIDTH - pillWidth;
    const peeking = r.isPeeking();
    const insidePill = () => pen.begin().round(left + 1, 1, pillWidth - 2, HEIGHT - 2, 13);

    pen.scoped(() => {
        pen.translate(-left, 0);

        const energy = r.fx.reduce((most, effect) =>
            effect.kind === 'ring' ? Math.max(most, 1 - effect.age / 0.35) : most, 0);
        if (energy > 0)
            pen.begin().round(left + 0.5, 0.5, pillWidth - 1, HEIGHT - 1, 13.5).stroke(C.white, 1, 0.18 * energy);

        const hasBackdropFx = clamp(r.v('lit'), 0, 1.1) >= 0.02 && r.v('lamp') >= 0.4
            || r.fx.some(effect => Boolean(DRIFTERS[effect.kind]));
        if (hasBackdropFx) {
            pen.scoped(() => {
                insidePill().clip();
                drawLampLight(pen, r);
                for (const effect of r.fx)
                    drawEffect(DRIFTERS, pen, effect);
            });
        }
        pen.scoped(() => {
            insidePill();
            if (peeking)
                pen.rect(left, RIM - 1, pillWidth, DROP);
            pen.clip();
            jolt(pen, r);
            drawCast(pen, r, peeking);
        });
        if (r.v('y') > 3)
            drawRim(pen);
        if (peeking) {
            pen.scoped(() => {
                jolt(pen, r);
                for (const side of [-1, 1]) {
                    const arm = solveArm(r, side);
                    drawSleeve(pen, r, arm);
                    drawMitt(pen, r, arm);
                }
            });
        }
        if (r.fx.some(effect => Boolean(SPARKS[effect.kind] || FLURRIES[effect.kind]))) {
            pen.scoped(() => {
                insidePill().clip();
                jolt(pen, r);
                for (const effect of r.fx) {
                    drawEffect(FLURRIES, pen, effect);
                    if (SPARKS[effect.kind])
                        drawSpark(pen, r, effect);
                }
            });
        }
    });
}
