use std::f32::consts::{FRAC_PI_2, PI, TAU};

use tiny_skia::{
    Color, FillRule, LineCap, LineJoin, Mask, Paint, Path, PathBuilder, Pixmap, Stroke, Transform,
};

use crate::core::tuck::{
    clamp, mix, smooth, Chan, FxKind, Tuck, TuckFx, CHAIR, FLOOR, HOME, KNOB, LAMP, MUZZLE, RIM, RUNNER,
    STAGE_DROP, STAGE_HEIGHT, STAGE_WIDTH, WAND,
};

const UPPER_ARM: f32 = 3.6;
const FOREARM: f32 = 4.2;
const REACH: f32 = 7.45;
const ARM_STEPS: usize = 18;
const TAIL_STEPS: usize = 8;
const TAIL_RADII: [f32; 4] = [4.2, 3.6, 2.5, 1.4];
const CHAIR_GONE: f32 = 52.0;
const LIGHT_LAYERS: usize = 6;
const COVER_PANELS: usize = 4;
const POPPER_TAIL: f32 = -3.0;
const CONFETTI: i32 = 30;
const SPECK: f32 = 0.24;
const BLOOM_RADIUS: f32 = 9.0;
const TIP_SPARKS: usize = 7;
const RIBBONS: [[f32; 4]; 3] = [[-24.0, -8.0, -2.75, 14.0], [-44.0, -3.0, -3.05, 16.0], [-9.0, -11.0, -2.1, 11.0]];
const SMALL_RIBBONS: [[f32; 4]; 1] = [[-7.0, -5.0, -2.2, 5.0]];

type Rgb = [u8; 3];

const INK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
const FACE: Rgb = [245, 245, 247];
const FACE_WARM: Rgb = [255, 246, 228];
const SHADE: Rgb = [220, 225, 232];
const SHADE_WARM: Rgb = [240, 201, 135];
const BROW_WARM: Rgb = [235, 211, 168];
const CHEEK: Rgb = [240, 180, 174];
const TONGUE: Rgb = [224, 100, 92];
const HAT: Rgb = [81, 162, 218];
const RIDGE: Rgb = [134, 196, 236];
const FOLD: Rgb = [58, 130, 181];
const LIP: Rgb = [109, 178, 224];
const KNUCKLE: Rgb = [32, 88, 127];
const BOOT: Rgb = [58, 130, 181];
const SOLE: Rgb = [39, 96, 138];
const RIM_COL: Rgb = [46, 47, 51];
const SNORE: Rgb = [196, 196, 202];
const BELL: Rgb = [217, 163, 91];
const BELL_LOW: Rgb = [168, 116, 58];
const BELL_HOT: Rgb = [255, 240, 207];
const BELL_SLIT: Rgb = [74, 46, 16];
const MOON_LIT: Rgb = [255, 221, 154];
const FRAME: Rgb = [92, 97, 109];
const FRAME_LIGHT: Rgb = [146, 152, 165];
const PLUSH: Rgb = [228, 206, 172];
const PLUSH_WARM: Rgb = [251, 221, 162];
const PLUSH_LOW: Rgb = [191, 162, 122];
const PLUSH_LOW_WARM: Rgb = [201, 152, 79];
const PLUSH_LIGHT: Rgb = [246, 233, 208];
const PLUSH_LIGHT_WARM: Rgb = [255, 242, 204];
const POLE: Rgb = [148, 96, 63];
const POLE_WARM: Rgb = [201, 138, 85];
const LAMP_SHADE: Rgb = [169, 155, 132];
const LAMP_SHADE_WARM: Rgb = [255, 230, 174];
const LAMP_BAND_WARM: Rgb = [255, 246, 220];
const LAMP_HEM: Rgb = [138, 125, 104];
const LAMP_HEM_WARM: Rgb = [240, 190, 106];
const LAMP_TOP: Rgb = [198, 185, 159];
const LAMP_TOP_WARM: Rgb = [255, 241, 204];
const GLOW: Rgb = [246, 206, 128];
const COVER: Rgb = [201, 100, 60];
const COVER_LOW: Rgb = [143, 64, 34];
const COVER_DIM: Rgb = [169, 78, 44];
const COVER_LIT: Rgb = [224, 132, 83];
const COVER_EDGE: Rgb = [217, 123, 80];
const COVER_EDGE_LIT: Rgb = [255, 192, 140];
const SPINE_LIT: Rgb = [255, 179, 126];
const PAGE: Rgb = [255, 243, 220];
const PAGE_DIM: Rgb = [239, 224, 194];
const PAGE_LOW: Rgb = [216, 192, 150];
const LEAF: Rgb = [255, 253, 246];
const SILVER: Rgb = [203, 210, 220];
const BAND: Rgb = [74, 79, 91];
const BAND_LIGHT: Rgb = [163, 171, 185];
const PAPER: [Rgb; 5] = [TONGUE, RIDGE, MOON_LIT, FACE, HAT];
const BLOOMS: [[Rgb; 2]; 5] = [
    [MOON_LIT, TONGUE],
    [RIDGE, FACE],
    [TONGUE, MOON_LIT],
    [BELL, RIDGE],
    [RIDGE, MOON_LIT],
];

fn tone(from: Rgb, to: Rgb, k: f32) -> Rgb {
    let a = clamp(k, 0.0, 1.0);
    [
        mix(from[0] as f32, to[0] as f32, a).round() as u8,
        mix(from[1] as f32, to[1] as f32, a).round() as u8,
        mix(from[2] as f32, to[2] as f32, a).round() as u8,
    ]
}

fn paint_of(rgb: Rgb, alpha: f32) -> Paint<'static> {
    let mut paint = Paint::default();
    paint.set_color(Color::from_rgba8(
        rgb[0],
        rgb[1],
        rgb[2],
        (clamp(alpha, 0.0, 1.0) * 255.0).round() as u8,
    ));
    paint.anti_alias = true;
    paint
}

fn round_stroke(width: f32, cap: LineCap) -> Stroke {
    Stroke {
        width,
        line_cap: cap,
        line_join: LineJoin::Round,
        ..Stroke::default()
    }
}

pub fn rounded_rect_path(x: f32, y: f32, w: f32, h: f32, top: f32, bottom: f32) -> Option<Path> {
    let rt = top.min(w * 0.5).min(h * 0.5).max(0.0);
    let rb = bottom.min(w * 0.5).min(h * 0.5).max(0.0);
    let kt = rt * 0.5522848;
    let kb = rb * 0.5522848;
    let r = x + w;
    let b = y + h;
    let mut pb = PathBuilder::new();
    pb.move_to(x + rt, y);
    pb.line_to(r - rt, y);
    pb.cubic_to(r - rt + kt, y, r, y + rt - kt, r, y + rt);
    pb.line_to(r, b - rb);
    pb.cubic_to(r, b - rb + kb, r - rb + kb, b, r - rb, b);
    pb.line_to(x + rb, b);
    pb.cubic_to(x + rb - kb, b, x, b - rb + kb, x, b - rb);
    pb.line_to(x, y + rt);
    pb.cubic_to(x, y + rt - kt, x + rt - kt, y, x + rt, y);
    pb.close();
    pb.finish()
}

fn arc_path(cx: f32, cy: f32, r: f32, from: f32, to: f32) -> Option<Path> {
    let radius = r.max(0.01);
    let sweep = to - from;
    let steps = ((sweep.abs() / 0.25).ceil() as usize).max(4);
    let mut pb = PathBuilder::new();
    for i in 0..=steps {
        let a = from + sweep * (i as f32 / steps as f32);
        let px = cx + radius * a.cos();
        let py = cy + radius * a.sin();
        if i == 0 {
            pb.move_to(px, py);
        } else {
            pb.line_to(px, py);
        }
    }
    pb.finish()
}

fn ellipse_path(cx: f32, cy: f32, rx: f32, ry: f32, angle: f32) -> Option<Path> {
    if rx <= 0.01 || ry <= 0.01 {
        return None;
    }
    let steps = 28;
    let (sa, ca) = angle.sin_cos();
    let mut pb = PathBuilder::new();
    for i in 0..steps {
        let t = TAU * (i as f32 / steps as f32);
        let ex = rx * t.cos();
        let ey = ry * t.sin();
        let px = cx + ex * ca - ey * sa;
        let py = cy + ex * sa + ey * ca;
        if i == 0 {
            pb.move_to(px, py);
        } else {
            pb.line_to(px, py);
        }
    }
    pb.close();
    pb.finish()
}

struct Pen<'a> {
    pm: &'a mut Pixmap,
    tf: Transform,
    mask: Option<Mask>,
}

impl<'a> Pen<'a> {
    fn new(pm: &'a mut Pixmap, tf: Transform) -> Self {
        Self { pm, tf, mask: None }
    }

    fn fill(&mut self, path: &Path, rgb: Rgb, alpha: f32) {
        let paint = paint_of(rgb, alpha);
        self.pm.fill_path(path, &paint, FillRule::Winding, self.tf, self.mask.as_ref());
    }

    fn stroke(&mut self, path: &Path, rgb: Rgb, width: f32, alpha: f32) {
        let paint = paint_of(rgb, alpha);
        let stroke = round_stroke(width, LineCap::Round);
        self.pm.stroke_path(path, &paint, &stroke, self.tf, self.mask.as_ref());
    }

    fn stroke_butt(&mut self, path: &Path, rgb: Rgb, width: f32, alpha: f32) {
        let paint = paint_of(rgb, alpha);
        let stroke = round_stroke(width, LineCap::Butt);
        self.pm.stroke_path(path, &paint, &stroke, self.tf, self.mask.as_ref());
    }

    fn bar(&mut self, width: f32, rgb: Rgb, points: &[[f32; 2]]) {
        if points.len() < 2 {
            return;
        }
        let mut pb = PathBuilder::new();
        pb.move_to(points[0][0], points[0][1]);
        for p in &points[1..] {
            pb.line_to(p[0], p[1]);
        }
        if let Some(path) = pb.finish() {
            self.stroke(&path, rgb, width, 1.0);
        }
    }

    fn scoped<F: FnOnce(&mut Pen<'a>)>(&mut self, draw: F) {
        let saved = self.tf;
        draw(self);
        self.tf = saved;
    }

    fn translate(&mut self, dx: f32, dy: f32) {
        self.tf = self.tf.pre_translate(dx, dy);
    }

    fn rotate(&mut self, rad: f32) {
        self.tf = self.tf.pre_rotate(rad.to_degrees());
    }

    fn scale(&mut self, sx: f32, sy: f32) {
        self.tf = self.tf.pre_scale(sx, sy);
    }
}

fn warmth(r: &Tuck) -> f32 {
    clamp(r.v(Chan::Lit), 0.0, 1.0)
}

fn glow_on_body(r: &Tuck) -> f32 {
    clamp((r.v(Chan::Lit) * r.v(Chan::Sit)).max(r.v(Chan::Blaze) * 0.45), 0.0, 1.0)
}

fn heading(r: &Tuck) -> f32 {
    r.v(Chan::Tilt) + r.v(Chan::Rock) * r.v(Chan::Sit)
}

fn ride(pen: &mut Pen<'_>, r: &Tuck, share: f32) {
    let angle = r.v(Chan::Rock) * share;
    let cx = CHAIR + r.v(Chan::Chair);
    let cy = FLOOR - RUNNER;
    pen.translate(cx + RUNNER * angle, cy);
    pen.rotate(angle);
    pen.translate(-cx, -cy);
}

fn enter_body(pen: &mut Pen<'_>, r: &Tuck) {
    let lean = r.v(Chan::Lean);
    let squash = r.v(Chan::S).max(0.1);
    ride(pen, r, r.v(Chan::Sit));
    pen.translate(HOME + r.v(Chan::X), FLOOR + r.v(Chan::Y) - 8.0);
    pen.rotate(r.v(Chan::Rot));
    pen.translate(0.0, 8.0);
    pen.rotate(r.v(Chan::Tilt));
    pen.scale(lean / squash.powf(0.75), squash * lean);
}

fn body_path(dx: f32, dy: f32) -> Option<Path> {
    let mut pb = PathBuilder::new();
    pb.move_to(-8.6 + dx, -6.6 + dy);
    pb.cubic_to(-8.6 + dx, -2.7 + dy, -5.7 + dx, -1.5 + dy, dx, -1.5 + dy);
    pb.cubic_to(5.7 + dx, -1.5 + dy, 8.6 + dx, -2.7 + dy, 8.6 + dx, -6.6 + dy);
    pb.cubic_to(8.6 + dx, -12.4 + dy, 7.2 + dx, -14.8 + dy, dx, -14.8 + dy);
    pb.cubic_to(-7.2 + dx, -14.8 + dy, -8.6 + dx, -12.4 + dy, -8.6 + dx, -6.6 + dy);
    pb.close();
    pb.finish()
}

fn draw_boots(pen: &mut Pen<'_>, r: &Tuck, outline: bool) {
    let legs = r.v(Chan::Legs);
    let kick = r.kick;
    let upright = if r.v(Chan::Rot).cos() < 0.0 { -1.0 } else { 1.0 };
    for side in [-1.0f32, 1.0] {
        let dangling = legs > 0.3;
        let lift = if dangling { side * kick * 0.9 } else { -(side * kick).max(0.0) };
        let y = -0.7 + 4.2 * legs + lift;
        let x = side * (3.7 - 0.5 * legs) + if dangling { kick * 0.5 } else { 0.0 };
        let cx = x + side * 0.5;
        if legs > 0.06 {
            pen.bar(if outline { 4.2 } else { 2.4 }, if outline { INK } else { FACE }, &[[side * 3.0, -2.0], [x, y]]);
        }
        if let Some(boot) = rounded_rect_path(cx - 3.0, y - 2.05, 6.0, 3.65, 1.9, 1.1) {
            if outline {
                pen.stroke(&boot, INK, 2.0, 1.0);
                continue;
            }
            pen.fill(&boot, BOOT, 1.0);
        }
        if let Some(sole) = rounded_rect_path(cx - 2.85, y + 0.68, 5.7, 0.92, 0.25, 0.85) {
            pen.fill(&sole, SOLE, 1.0);
        }
        pen.bar(0.7, LIP, &[[cx - 1.3, y - 1.05 * upright], [cx + 0.5, y - 1.05 * upright]]);
    }
}

fn draw_eye(pen: &mut Pen<'_>, r: &Tuck, side: f32, x: f32, y: f32, squeeze: f32) {
    let openness = r.v(if side < 0.0 { Chan::EL } else { Chan::ER }).max(0.0);
    if openness <= 0.3 {
        let arc = r.v(if side < 0.0 { Chan::CL } else { Chan::CR });
        let mut pb = PathBuilder::new();
        pb.move_to(x - 1.95 * squeeze, y + arc * 0.8);
        pb.quad_to(x, y - arc * 1.7, x + 1.95 * squeeze, y + arc * 0.8);
        if let Some(p) = pb.finish() {
            pen.stroke(&p, INK, 1.4, 1.0);
        }
        return;
    }
    let width = 1.55 * (0.55 + 0.45 * openness.min(1.35)) * squeeze;
    if let Some(e) = ellipse_path(x, y, width, 2.1 * openness.min(1.28), 0.0) {
        pen.fill(&e, INK, 1.0);
    }
    if openness > 0.75 {
        let upright = r.v(Chan::Rot).cos();
        let glint = clamp(r.v(Chan::Blaze), 0.0, 1.0);
        let gx = x + 0.5 * upright * squeeze - 0.75 * glint;
        if let Some(dot) = PathBuilder::from_circle(gx, y - 0.8 * upright * openness, 0.58 + 0.2 * glint) {
            pen.fill(&dot, tone(WHITE, MOON_LIT, glint), 1.0);
        }
    }
}

fn draw_mouth(pen: &mut Pen<'_>, r: &Tuck, x: f32, y: f32, squeeze: f32) {
    let open = r.v(Chan::Mo);
    let breadth = r.v(Chan::Mw);
    let curl = r.v(Chan::Mc);
    let width = 2.3 * breadth * squeeze;
    let smirk = r.v(Chan::Mx) * 0.7;
    if open > 0.08 && breadth < 0.6 {
        if let Some(e) = ellipse_path(x, y + 0.2, 0.85 + open * 0.95, 0.7 + open * 1.75, 0.0) {
            pen.fill(&e, INK, 1.0);
        }
    } else if open > 0.12 {
        let mut pb = PathBuilder::new();
        pb.move_to(x - width, y - 0.7);
        pb.quad_to(x, y - 0.2, x + width, y - 0.7);
        pb.cubic_to(x + width, y + open * 3.3, x - width, y + open * 3.3, x - width, y - 0.7);
        pb.close();
        if let Some(p) = pb.finish() {
            pen.fill(&p, INK, 1.0);
            pen.stroke(&p, INK, 1.0, 1.0);
        }
        if let Some(t) = ellipse_path(x + 0.15, y + open * 1.45, (width * 0.68).min(1.35 * breadth), open * 0.82, 0.0) {
            pen.fill(&t, TONGUE, 1.0);
        }
    } else {
        let mut pb = PathBuilder::new();
        pb.move_to(x - width, y - curl * 0.55 + smirk * 0.4);
        pb.quad_to(x + smirk * 0.5, y + curl * 1.75, x + width, y - curl * 0.55 - smirk);
        if let Some(p) = pb.finish() {
            pen.stroke(&p, INK, 1.3, 1.0);
        }
    }
}

fn draw_face(pen: &mut Pen<'_>, r: &Tuck) {
    let squeeze = r.yaw.cos();
    if squeeze < 0.12 {
        return;
    }
    let angle = -(r.v(Chan::Rot) + r.v(Chan::Tilt));
    let (sa, ca) = angle.sin_cos();
    let gaze_x = r.v(Chan::Gx) * ca - r.v(Chan::Gy) * sa;
    let gaze_y = r.v(Chan::Gx) * sa + r.v(Chan::Gy) * ca;
    let x = gaze_x * 2.2 + r.yaw.sin() * 7.6;
    let y = gaze_y * 1.15;
    let blush = clamp(r.v(Chan::Blush), 0.0, 1.0);
    for side in [-1.0f32, 1.0] {
        if let Some(e) = ellipse_path(x * 0.75 + side * 5.7 * squeeze, -5.5 + y * 0.6, 1.75 * squeeze, 1.15, 0.0) {
            pen.fill(&e, CHEEK, blush);
        }
    }
    for side in [-1.0f32, 1.0] {
        draw_eye(pen, r, side, x + side * 3.45 * squeeze, -8.5 + y, squeeze);
    }
    draw_mouth(pen, r, x * 1.05 + r.v(Chan::Mx) * 1.1, -4.6 + y * 0.9, squeeze);
}

struct HatFrame {
    crown: [f32; 2],
    up: [f32; 2],
    dx: f32,
    dy: f32,
    length: f32,
    normal: [f32; 2],
    along: [f32; 2],
    brim_left: [f32; 2],
    brim_right: [f32; 2],
    sag: [f32; 2],
    base_left: [f32; 2],
    base_right: [f32; 2],
    beads: [[f32; 2]; 4],
}

fn hat_frame(r: &Tuck) -> HatFrame {
    let left = r.v(Chan::BL);
    let right = r.v(Chan::BR);
    let crown = r.crown;
    let up = r.at(0.0, -12.0);
    let dx = crown[0] - up[0];
    let dy = crown[1] - up[1];
    let length = dx.hypot(dy).max(1.0);
    HatFrame {
        crown,
        up,
        dx,
        dy,
        length,
        normal: [-dy / length, dx / length],
        along: [dx / length * 4.6, dy / length * 4.6],
        brim_left: r.at(-8.3, -13.1 + left),
        brim_right: r.at(8.3, -13.1 + right),
        sag: r.at(0.0, -15.4 + (left + right) / 2.0),
        base_left: r.at(-8.2, -14.2 + left * 0.8),
        base_right: r.at(8.2, -14.2 + right * 0.8),
        beads: [crown, [r.hat[0].x, r.hat[0].y], [r.hat[1].x, r.hat[1].y], [r.hat[2].x, r.hat[2].y]],
    }
}

fn cuff_path(r: &Tuck, lift: f32) -> Option<Path> {
    let left = r.v(Chan::BL);
    let right = r.v(Chan::BR);
    let from = r.at(-8.0, -12.9 + left + lift);
    let middle = r.at(0.0, -15.0 + (left + right) / 2.0 + lift);
    let to = r.at(8.0, -12.9 + right + lift);
    let mut pb = PathBuilder::new();
    pb.move_to(from[0], from[1]);
    pb.quad_to(middle[0], middle[1], to[0], to[1]);
    pb.finish()
}

fn draw_cone(pen: &mut Pen<'_>, f: &HatFrame, rgb: Rgb, grow: f32) {
    let [sx, sy] = f.crown;
    let [nx, ny] = f.normal;
    let [ux, uy] = f.along;
    let l = f.base_left;
    let q = f.base_right;
    let mut pb = PathBuilder::new();
    pb.move_to(f.brim_left[0], f.brim_left[1]);
    pb.line_to(l[0], l[1]);
    pb.quad_to(mix(l[0], sx, 0.45) - nx * 3.6, mix(l[1], sy, 0.45) - ny * 3.6, sx - nx * 4.9, sy - ny * 4.9);
    pb.cubic_to(sx - nx * 4.0 + ux, sy - ny * 4.0 + uy, sx + nx * 4.0 + ux, sy + ny * 4.0 + uy, sx + nx * 4.9, sy + ny * 4.9);
    pb.quad_to(mix(q[0], sx, 0.45) + nx * 3.6, mix(q[1], sy, 0.45) + ny * 3.6, q[0], q[1]);
    pb.line_to(f.brim_right[0], f.brim_right[1]);
    pb.quad_to(f.sag[0], f.sag[1], f.brim_left[0], f.brim_left[1]);
    pb.close();
    if let Some(p) = pb.finish() {
        if grow > 0.0 {
            pen.stroke(&p, rgb, grow * 2.0, 1.0);
        }
        pen.fill(&p, rgb, 1.0);
    }
}

fn spline(a: f32, b: f32, c: f32, d: f32, t: f32) -> f32 {
    0.5 * (2.0 * b + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t)
}

fn draw_tail(pen: &mut Pen<'_>, f: &HatFrame, rgb: Rgb, grow: f32) {
    let [nx, ny] = f.normal;
    for i in 0..3 {
        let b = f.beads[i];
        let c = f.beads[i + 1];
        let a = if i > 0 { f.beads[i - 1] } else { b };
        let d = if i + 2 < 4 { f.beads[i + 2] } else { c };
        let start = if i > 0 { 0 } else { 2 };
        for n in start..=TAIL_STEPS {
            let t = n as f32 / TAIL_STEPS as f32;
            let x = spline(a[0], b[0], c[0], d[0], t);
            let y = spline(a[1], b[1], c[1], d[1], t);
            let aside = ((x - f.up[0]) * nx + (y - f.up[1]) * ny).abs();
            let room = (((x - f.up[0]) * f.dx + (y - f.up[1]) * f.dy) / f.length - if i > 0 { 1.3 } else { 2.6 }).max(1.2);
            let taper = mix(TAIL_RADII[i], TAIL_RADII[i + 1], t);
            let limit = if i > 0 { mix(room, taper, smooth(aside, 4.0, 6.5)) } else { room };
            if let Some(circle) = PathBuilder::from_circle(x, y, taper.min(limit) + grow) {
                pen.fill(&circle, rgb, 1.0);
            }
        }
    }
}

fn draw_hat(pen: &mut Pen<'_>, r: &Tuck, f: &HatFrame) {
    draw_cone(pen, f, HAT, 0.0);
    draw_tail(pen, f, HAT, 0.0);
    let [sx, sy] = f.crown;
    let [nx, ny] = f.normal;
    let [ux, uy] = f.along;
    let l = f.base_left;
    let mut pb = PathBuilder::new();
    pb.move_to(mix(l[0], sx, 0.5) - nx * 0.9, mix(l[1], sy, 0.5) - ny * 0.9);
    pb.quad_to(sx - nx * 3.4, sy - ny * 3.4, sx - nx * 2.3 + ux * 0.36, sy - ny * 2.3 + uy * 0.36);
    if let Some(p) = pb.finish() {
        pen.stroke(&p, RIDGE, 0.95, 1.0);
    }
    if let Some(cuff) = cuff_path(r, 0.0) {
        pen.stroke(&cuff, FOLD, 2.9, 1.0);
    }
    if let Some(lip) = cuff_path(r, -0.85) {
        pen.stroke(&lip, LIP, 0.65, 1.0);
    }
}

fn draw_bell(pen: &mut Pen<'_>, beads: &[[f32; 2]; 4]) {
    let from = beads[2];
    let [x, y] = beads[3];
    if let Some(c) = PathBuilder::from_circle(x, y, 2.15) {
        pen.stroke(&c, INK, 1.6, 1.0);
        pen.fill(&c, BELL_LOW, 1.0);
    }
    if let Some(c) = PathBuilder::from_circle(x - 0.22, y - 0.28, 1.78) {
        pen.fill(&c, BELL, 1.0);
    }
    pen.scoped(|pen| {
        pen.translate(x, y);
        pen.rotate((y - from[1]).atan2(x - from[0]));
        pen.bar(0.6, BELL_SLIT, &[[0.75, 0.0], [2.05, 0.0]]);
    });
    if let Some(c) = PathBuilder::from_circle(x - 0.7, y - 0.8, 0.6) {
        pen.fill(&c, BELL_HOT, 1.0);
    }
}

fn draw_headphones(pen: &mut Pen<'_>, r: &Tuck) {
    let worn = r.v(Chan::Phones);
    if worn < 0.03 {
        return;
    }
    let lift = -30.0 * (1.0 - worn);
    let ear = |side: f32| {
        let [x, y] = r.at(side * 9.3, -8.7);
        [x, y + lift]
    };
    let top = |side: f32| {
        let [x, y] = r.at(side * 9.4, -18.7);
        [x, y.max(3.4) + lift]
    };
    let left = ear(-1.0);
    let right = ear(1.0);
    let tl = top(-1.0);
    let tr = top(1.0);
    let mut pb = PathBuilder::new();
    pb.move_to(left[0], left[1]);
    pb.cubic_to(tl[0], tl[1], tr[0], tr[1], right[0], right[1]);
    if let Some(p) = pb.finish() {
        pen.stroke(&p, INK, 3.9, 1.0);
        pen.stroke(&p, BAND, 2.1, 1.0);
        pen.stroke(&p, BAND_LIGHT, 0.7, 1.0);
    }
    for (side, [x, y]) in [(-1.0f32, left), (1.0, right)] {
        pen.scoped(|pen| {
            pen.translate(x, y);
            pen.rotate(heading(r));
            if let Some(p) = rounded_rect_path(-2.2, -3.6, 4.4, 7.2, 2.1, 2.1) {
                pen.stroke(&p, INK, 1.8, 1.0);
                pen.fill(&p, SILVER, 1.0);
            }
            if let Some(p) = rounded_rect_path(if side < 0.0 { 0.3 } else { -2.1 }, -3.4, 1.8, 6.8, 0.9, 0.9) {
                pen.fill(&p, BAND, 1.0);
            }
            if let Some(p) = rounded_rect_path(if side < 0.0 { -1.55 } else { 0.25 }, -2.0, 1.3, 4.0, 0.65, 0.65) {
                pen.fill(&p, FOLD, 1.0);
            }
        });
    }
}

fn draw_character(pen: &mut Pen<'_>, r: &Tuck) {
    let warm = glow_on_body(r);
    let upright = r.v(Chan::Rot).cos();
    let frame = hat_frame(r);
    pen.scoped(|pen| {
        enter_body(pen, r);
        draw_boots(pen, r, true);
        if let Some(bp) = body_path(0.0, 0.0) {
            pen.stroke(&bp, INK, 2.2, 1.0);
        }
    });
    draw_cone(pen, &frame, INK, 1.1);
    draw_tail(pen, &frame, INK, 1.1);
    if let Some(cuff) = cuff_path(r, 0.0) {
        pen.stroke(&cuff, INK, 5.0, 1.0);
    }
    pen.scoped(|pen| {
        enter_body(pen, r);
        draw_boots(pen, r, false);
        if let Some(bp) = body_path(0.0, 0.0) {
            pen.fill(&bp, tone(SHADE, SHADE_WARM, warm), 1.0);
        }
        pen.scoped(|pen| {
            pen.translate(-0.55, -0.45 * upright);
            pen.scale(0.92, 0.93);
            if let Some(bp) = body_path(0.0, 0.0) {
                pen.fill(&bp, tone(FACE, FACE_WARM, warm), 1.0);
            }
        });
        let left = r.v(Chan::BL);
        let right = r.v(Chan::BR);
        let mut pb = PathBuilder::new();
        pb.move_to(-7.9, -11.2 + left);
        pb.quad_to(0.0, -13.0 + (left + right) / 2.0, 7.9, -11.2 + right);
        if let Some(p) = pb.finish() {
            pen.stroke(&p, tone(SHADE, BROW_WARM, warm), 1.25, 1.0);
        }
        draw_face(pen, r);
    });
    draw_hat(pen, r, &frame);
    draw_bell(pen, &frame.beads);
    draw_headphones(pen, r);
}

fn pillow_path(corners: &[[f32; 2]; 4], bulges: &[f32; 4]) -> Option<Path> {
    let mut pb = PathBuilder::new();
    pb.move_to(corners[0][0], corners[0][1]);
    for i in 0..4 {
        let [x, y] = corners[i];
        let [nx_p, ny_p] = corners[(i + 1) % 4];
        let dx = nx_p - x;
        let dy = ny_p - y;
        let len = dx.hypot(dy).max(0.01);
        let nx = dy / len * bulges[i];
        let ny = -dx / len * bulges[i];
        pb.cubic_to(x + dx * 0.2 + nx, y + dy * 0.2 + ny, x + dx * 0.8 + nx, y + dy * 0.8 + ny, nx_p, ny_p);
    }
    pb.close();
    pb.finish()
}

fn draw_pillow(pen: &mut Pen<'_>, r: &Tuck, corners: [[f32; 2]; 4], bulges: [f32; 4], light_x: f32, light_y: f32) {
    let warm = warmth(r);
    let low = tone(PLUSH_LOW, PLUSH_LOW_WARM, warm);
    if let Some(p) = pillow_path(&corners, &bulges) {
        pen.stroke(&p, INK, 2.0, 1.0);
        pen.fill(&p, low, 1.0);
        pen.stroke(&p, low, 0.7, 1.0);
    }
    let cx = corners.iter().map(|c| c[0]).sum::<f32>() * 0.25;
    let cy = corners.iter().map(|c| c[1]).sum::<f32>() * 0.25;
    let mut inset = [[0.0f32; 2]; 4];
    for i in 0..4 {
        inset[i] = [mix(corners[i][0], cx, 0.08) + light_x * 0.45, mix(corners[i][1], cy, 0.08) + light_y * 0.45];
    }
    let inner_b = [bulges[0] * 0.85, bulges[1] * 0.85, bulges[2] * 0.85, bulges[3] * 0.85];
    if let Some(p) = pillow_path(&inset, &inner_b) {
        pen.fill(&p, tone(PLUSH, PLUSH_WARM, warm), 1.0);
    }
}

fn draw_seam(pen: &mut Pen<'_>, r: &Tuck, width: f32, p0: [f32; 2], c: [f32; 2], p1: [f32; 2]) {
    let mut pb = PathBuilder::new();
    pb.move_to(p0[0], p0[1]);
    pb.quad_to(c[0], c[1], p1[0], p1[1]);
    if let Some(p) = pb.finish() {
        pen.stroke(&p, tone(PLUSH_LIGHT, PLUSH_LIGHT_WARM, warmth(r)), width, 1.0);
    }
}

fn on_chair<F: FnOnce(&mut Pen<'_>)>(pen: &mut Pen<'_>, r: &Tuck, draw: F) {
    if r.v(Chan::Chair) > CHAIR_GONE {
        return;
    }
    pen.scoped(|pen| {
        ride(pen, r, 1.0);
        pen.translate(CHAIR + r.v(Chan::Chair), FLOOR);
        draw(pen);
    });
}

fn draw_chair(pen: &mut Pen<'_>, r: &Tuck) {
    on_chair(pen, r, |pen| {
        pen.bar(1.7, FRAME, &[[9.4, -2.2], [10.6, -8.0], [16.6, -20.4]]);
        draw_pillow(pen, r, [[-3.0, -19.8], [15.2, -22.0], [12.8, -6.0], [-3.0, -6.0]], [1.0, 1.0, 0.3, 0.3], -1.1, -0.5);
        draw_seam(pen, r, 0.7, [9.4, -20.2], [12.2, -20.6], [12.6, -18.4]);
        draw_pillow(pen, r, [[-14.0, -11.6], [-5.0, -13.0], [-4.0, -8.0], [-13.4, -7.4]], [0.9, 0.3, 0.4, 0.8], -0.4, -0.9);
        draw_pillow(pen, r, [[-15.0, -7.9], [8.0, -8.2], [9.0, -3.8], [-14.0, -3.6]], [1.2, 0.3, 0.7, 0.7], -0.3, -1.1);
        draw_seam(pen, r, 0.6, [-12.4, -7.2], [-10.0, -8.0], [-7.0, -7.9]);
        pen.bar(1.7, FRAME, &[[-10.2, -3.4], [-8.8, -5.0]]);
        pen.bar(1.5, FRAME, &[[-9.4, -3.9], [9.6, -3.9]]);
        pen.bar(1.7, FRAME, &[[9.4, -3.1], [8.8, -6.0]]);
        if let Some(a) = arc_path(0.0, -RUNNER, RUNNER - 0.6, FRAC_PI_2 - 0.66, FRAC_PI_2 + 0.66) {
            pen.stroke(&a, INK, 3.2, 1.0);
            pen.stroke(&a, FRAME, 1.7, 1.0);
        }
        if let Some(a) = arc_path(0.0, -RUNNER, RUNNER - 1.0, FRAC_PI_2 + 0.12, FRAC_PI_2 + 0.62) {
            pen.stroke(&a, FRAME_LIGHT, 0.55, 1.0);
        }
    });
}

fn draw_armrest(pen: &mut Pen<'_>, r: &Tuck) {
    on_chair(pen, r, |pen| {
        let sink = 3.4 * clamp(r.v(Chan::Reach), 0.0, 1.0);
        draw_pillow(
            pen,
            r,
            [[7.8, -9.8 + sink], [14.6, -11.0 + sink], [18.0, -7.4 + sink * 0.55], [8.0, -5.4 + sink * 0.2]],
            [0.9, 0.6, 0.9, 0.5],
            -0.4,
            -1.2,
        );
        draw_seam(pen, r, 0.7, [9.4, -9.9 + sink], [11.4, -11.0 + sink], [13.8, -10.4 + sink]);
    });
}

fn draw_lamp_light(pen: &mut Pen<'_>, r: &Tuck) {
    let lit = clamp(r.v(Chan::Lit), 0.0, 1.1);
    let raised = r.v(Chan::Lamp);
    if lit < 0.02 || raised < 0.4 {
        return;
    }
    let top = FLOOR - 14.6 * raised;
    for (left, right, strength) in [(54.0f32, 30.0f32, 0.17f32), (33.0, 20.0, 0.16)] {
        for layer in 0..=LIGHT_LAYERS {
            let depth = 1.0 - layer as f32 / (LIGHT_LAYERS + 1) as f32;
            let mut pb = PathBuilder::new();
            pb.move_to(LAMP - 5.4, top);
            pb.line_to(LAMP + 5.4, top);
            pb.line_to(LAMP + mix(5.4, right, depth), mix(top, STAGE_HEIGHT, depth));
            pb.line_to(LAMP - mix(5.4, left, depth), mix(top, STAGE_HEIGHT, depth));
            pb.close();
            if let Some(p) = pb.finish() {
                let mult = if layer > 0 { 0.9 / LIGHT_LAYERS as f32 } else { 1.0 };
                pen.fill(&p, GLOW, strength * lit * mult);
            }
        }
    }
    let mut pb = PathBuilder::new();
    pb.move_to(LAMP - 4.0, top - 7.6);
    pb.line_to(LAMP + 4.0, top - 7.6);
    pb.line_to(LAMP + 9.0, 0.0);
    pb.line_to(LAMP - 9.0, 0.0);
    pb.close();
    if let Some(p) = pb.finish() {
        pen.fill(&p, GLOW, 0.2 * lit);
    }
    if let Some(e) = ellipse_path(LAMP - 20.0, FLOOR + 1.0, 33.0, 1.1, 0.0) {
        pen.fill(&e, GLOW, 0.34 * lit);
    }
}

fn draw_lamp(pen: &mut Pen<'_>, r: &Tuck) {
    let raised = r.v(Chan::Lamp);
    let lit = warmth(r);
    if raised < 0.04 {
        return;
    }
    pen.scoped(|pen| {
        let shade = tone(LAMP_SHADE, LAMP_SHADE_WARM, lit);
        pen.translate(LAMP, FLOOR);
        pen.scale((0.35 + raised * 0.65).min(1.06), raised);
        if let Some(p) = rounded_rect_path(-3.3, -1.0, 6.6, 1.5, 0.75, 0.75) {
            pen.fill(&p, POLE, 1.0);
        }
        pen.bar(1.25, tone(POLE, POLE_WARM, lit), &[[0.0, -1.0], [0.0, -15.0]]);
        let mut pb = PathBuilder::new();
        pb.move_to(-5.0, -21.9);
        pb.line_to(5.0, -21.9);
        pb.line_to(5.6, -14.4);
        pb.line_to(-5.6, -14.4);
        pb.close();
        if let Some(p) = pb.finish() {
            pen.stroke(&p, INK, 2.0, 1.0);
            pen.fill(&p, shade, 1.0);
            pen.stroke(&p, shade, 0.9, 1.0);
        }
        if let Some(p) = rounded_rect_path(-5.6, -16.8, 11.2, 2.4, 0.0, 0.0) {
            pen.fill(&p, tone(LAMP_SHADE, LAMP_BAND_WARM, lit), 1.0);
        }
        pen.bar(0.8, tone(LAMP_HEM, LAMP_HEM_WARM, lit), &[[-5.5, -14.3], [5.5, -14.3]]);
        pen.bar(0.7, tone(LAMP_TOP, LAMP_TOP_WARM, lit), &[[-4.8, -21.7], [4.8, -21.7]]);
    });
    let chain = clamp((raised - 0.75) * 4.0, 0.0, 1.0);
    if chain <= 0.0 {
        return;
    }
    let [x, knob_y] = KNOB;
    let y = knob_y - (1.0 - chain) * 2.0 + r.v(Chan::Pull) * 2.6;
    pen.bar(0.65, BELL, &[[x, FLOOR - 14.2 * raised], [x, y]]);
    if let Some(c) = PathBuilder::from_circle(x, y, 0.95) {
        pen.fill(&c, BELL_HOT, 1.0);
    }
}

fn draw_book(pen: &mut Pen<'_>, r: &Tuck) {
    let shown = r.v(Chan::Book);
    if shown < 0.05 {
        return;
    }
    let [book_x, book_y] = r.at(r.v(Chan::Bx), r.v(Chan::By));
    let open = clamp(r.v(Chan::Open), 0.0, 1.06);
    let size = clamp(shown, 0.0, 1.05);
    let warm = warmth(r);
    let right = mix(4.6, 6.1, open);
    let left = -mix(0.5, 6.1, open);
    let rise = mix(0.35, 1.25, open);
    let top = -2.1;
    let bottom = 3.3;
    let spread = open > 0.12;
    let board = |edge: f32, from: f32| {
        let mut pb = PathBuilder::new();
        pb.move_to(edge * from, top - rise * from);
        pb.line_to(edge, top - rise);
        pb.line_to(edge, bottom - rise * 0.75);
        pb.line_to(edge * from, bottom - rise * 0.75 * from);
        pb.close();
        pb.finish()
    };
    let pages = |edge: f32| {
        let end = edge - edge.signum() * 0.55;
        let mut pb = PathBuilder::new();
        pb.move_to(0.0, top + 0.5);
        pb.line_to(0.0, top - 0.35);
        pb.cubic_to(end * 0.22, top - 1.25 - rise * 0.3, end * 0.6, top - 0.95 - rise * 0.75, end, top - 0.7 - rise);
        pb.line_to(end, top + 1.0);
        pb.close();
        pb.finish()
    };
    pen.scoped(|pen| {
        pen.translate(book_x, book_y);
        pen.rotate(heading(r));
        pen.scale(size, size);
        pen.translate(-2.1 * (1.0 - open), 0.0);
        let sides: &[f32] = if spread { &[right, left] } else { &[right] };
        for &edge in sides {
            if let Some(p) = board(edge, 0.0) {
                pen.stroke(&p, INK, 2.0, 1.0);
            }
        }
        for &edge in sides {
            if let Some(p) = pages(edge) {
                pen.stroke(&p, INK, 2.0, 1.0);
            }
        }
        if r.flip > 0.0 && r.flip < 1.0 {
            let angle = PI * (1.0 - r.flip);
            let across = angle.cos();
            let lift = angle.sin();
            let x = 5.5 * across;
            let y = top - 0.8 - rise * across.abs() - 3.9 * lift;
            let mut pb = PathBuilder::new();
            pb.move_to(0.0, top + 0.4);
            pb.quad_to(x * 0.42 - 1.5 * lift * (1.0 - r.flip * 0.6), top - 1.2 - 3.0 * lift, x, y);
            pb.line_to(x * 0.96, top + 1.5);
            pb.line_to(0.0, top + 2.5);
            pb.close();
            if let Some(p) = pb.finish() {
                pen.stroke(&p, INK, 1.5, 1.0);
                pen.fill(&p, LEAF, 1.0);
                pen.stroke(&p, PAGE_LOW, 0.45, 1.0);
            }
        }
        for &edge in sides {
            if let Some(p) = pages(edge) {
                pen.fill(&p, tone(PAGE_DIM, PAGE, warm), 1.0);
                pen.stroke(&p, PAGE_LOW, 0.4, 1.0);
            }
        }
        let lit_cover = tone(COVER, COVER_LIT, 0.35 + 0.65 * warm);
        for panel in 0..COVER_PANELS {
            if let Some(p) = board(right, panel as f32 / COVER_PANELS as f32) {
                pen.fill(&p, tone(COVER, lit_cover, (panel as f32 + 0.5) / COVER_PANELS as f32), 1.0);
            }
            if spread {
                if let Some(p) = board(left, panel as f32 / COVER_PANELS as f32) {
                    pen.fill(&p, tone(COVER_DIM, COVER_LOW, (panel as f32 + 0.5) / COVER_PANELS as f32), 1.0);
                }
            }
        }
        let edge_y = top + 0.2 - rise * 0.1;
        let tip_y = top + 0.25 - rise * 0.95;
        pen.bar(0.5, tone(COVER_EDGE, COVER_EDGE_LIT, warm), &[[0.6, edge_y], [right - 0.3, tip_y]]);
        if spread {
            pen.bar(0.45, COVER, &[[-0.6, edge_y], [left + 0.3, tip_y]]);
        }
        pen.bar(1.5, COVER_DIM, &[[0.0, top + 0.75], [0.0, bottom - 0.75]]);
        pen.bar(0.5, tone(COVER_EDGE, SPINE_LIT, warm), &[[0.35, top + 0.8], [0.35, bottom - 0.9]]);
        pen.bar(0.45, BELL, &[[-0.6, top + 1.7], [0.6, top + 1.7]]);
        pen.bar(0.45, BELL, &[[-0.6, bottom - 1.6], [0.6, bottom - 1.6]]);
        let mx = right * 0.36;
        let my = 0.1 - rise * 0.4;
        if let Some(c) = PathBuilder::from_circle(mx, my, 1.3) {
            pen.fill(&c, tone(BELL, MOON_LIT, warm), 1.0);
        }
        if let Some(c) = PathBuilder::from_circle(mx + 0.62, my - 0.42, 1.02) {
            pen.fill(&c, tone(COVER, lit_cover, 0.375), 1.0);
        }
    });
}

fn blazing(r: &Tuck) -> f32 {
    clamp(r.v(Chan::Blaze), 0.0, 1.25)
}

fn scatter(i: i32, step: f32) -> f32 {
    (i as f32 * step).rem_euclid(1.0)
}

fn polygon_path(points: &[[f32; 2]]) -> Option<Path> {
    let mut pb = PathBuilder::new();
    for (i, p) in points.iter().enumerate() {
        if i == 0 {
            pb.move_to(p[0], p[1]);
        } else {
            pb.line_to(p[0], p[1]);
        }
    }
    pb.close();
    pb.finish()
}

fn draw_star(pen: &mut Pen<'_>, center: [f32; 2], points: usize, outer: f32, inner: f32, angle: f32, rgb: Rgb) {
    let mut pb = PathBuilder::new();
    for i in 0..points * 2 {
        let radius = if i % 2 != 0 { inner } else { outer };
        let turn = angle + PI * i as f32 / points as f32;
        let px = center[0] + turn.cos() * radius;
        let py = center[1] + turn.sin() * radius;
        if i == 0 {
            pb.move_to(px, py);
        } else {
            pb.line_to(px, py);
        }
    }
    pb.close();
    if let Some(p) = pb.finish() {
        pen.fill(&p, rgb, 1.0);
    }
}

fn draw_dot(pen: &mut Pen<'_>, x: f32, y: f32, radius: f32, rgb: Rgb) {
    if let Some(c) = PathBuilder::from_circle(x, y, radius) {
        pen.fill(&c, rgb, 1.0);
    }
}

fn enter_hand(pen: &mut Pen<'_>, r: &Tuck, size: f32) {
    let [x, y] = r.at(r.v(Chan::Lx), r.v(Chan::Ly));
    pen.translate(x, y);
    pen.rotate(r.v(Chan::Rot) + heading(r) + r.v(Chan::Aim));
    pen.scale(size, size);
}

fn draw_popper(pen: &mut Pen<'_>, r: &Tuck) {
    let size = clamp(r.v(Chan::Popper), 0.0, 1.25);
    if size < 0.05 {
        return;
    }
    let half = |x: f32| mix(0.9, 3.3, (x - POPPER_TAIL) / (MUZZLE - POPPER_TAIL));
    let slab = |from: f32, to: f32, top: f32, bottom: f32| {
        polygon_path(&[
            [from, half(from) * top],
            [to, half(to) * top],
            [to, half(to) * bottom],
            [from, half(from) * bottom],
        ])
    };
    let stripe = |from: f32, to: f32| {
        polygon_path(&[
            [from, -half(from)],
            [to, -half(to)],
            [to + 0.9, half(to + 0.9)],
            [from + 0.9, half(from + 0.9)],
        ])
    };
    let cord = clamp(r.v(Chan::Cord), 0.0, 1.0);
    let angle = r.v(Chan::Rot) + heading(r) + r.v(Chan::Aim);
    let hand = r.at(r.v(Chan::Lx), r.v(Chan::Ly));
    let tail = [hand[0] + POPPER_TAIL * size * angle.cos(), hand[1] + POPPER_TAIL * size * angle.sin()];
    let pulled = r.at(r.v(Chan::Rx), r.v(Chan::Ry));
    let end = [mix(tail[0] + 0.8, pulled[0], cord), mix(tail[1] + 3.2, pulled[1], cord)];
    let sag = 1.6 * (1.0 - cord);
    let mut pb = PathBuilder::new();
    pb.move_to(tail[0], tail[1]);
    pb.quad_to((tail[0] + end[0]) / 2.0 + sag, (tail[1] + end[1]) / 2.0 + 0.4, end[0], end[1]);
    if let Some(p) = pb.finish() {
        pen.stroke(&p, INK, 2.0, 1.0);
        pen.stroke(&p, BELL, 0.8, 1.0);
    }
    if cord < 0.5 {
        draw_dot(pen, end[0], end[1], 0.85, BELL);
    }
    pen.scoped(|pen| {
        enter_hand(pen, r, size);
        let body = slab(POPPER_TAIL, MUZZLE, -1.0, 1.0);
        let rim = ellipse_path(MUZZLE, 0.0, 1.35, 3.6, 0.0);
        if let Some(p) = &body {
            pen.stroke(p, INK, 2.2, 1.0);
        }
        if let Some(p) = &rim {
            pen.stroke(p, INK, 2.0, 1.0);
        }
        if let Some(p) = &body {
            pen.fill(p, TONGUE, 1.0);
            pen.stroke(p, TONGUE, 0.5, 1.0);
        }
        for band in [stripe(0.7, 2.0), stripe(3.5, 4.8)].iter().flatten() {
            pen.fill(band, PAGE, 1.0);
        }
        if let Some(p) = slab(POPPER_TAIL, MUZZLE, 0.45, 1.0) {
            pen.fill(&p, COVER_LOW, 0.32);
        }
        if let Some(p) = &rim {
            pen.fill(p, BELL, 1.0);
        }
        if let Some(p) = ellipse_path(MUZZLE + 0.2, 0.0, 0.75, 2.7, 0.0) {
            pen.fill(&p, BELL_SLIT, 1.0);
        }
    });
}

fn draw_wand(pen: &mut Pen<'_>, r: &Tuck) {
    let size = clamp(r.v(Chan::Wand), 0.0, 1.1);
    if size < 0.05 {
        return;
    }
    let blaze = blazing(r);
    pen.scoped(|pen| {
        enter_hand(pen, r, size);
        pen.bar(2.2, INK, &[[-2.4, 0.0], [WAND, 0.0]]);
        pen.bar(0.75, FRAME_LIGHT, &[[-2.4, 0.0], [WAND, 0.0]]);
        pen.bar(1.25, BAND, &[[5.0, 0.0], [WAND - 0.2, 0.0]]);
        pen.bar(1.25, tone(BAND, BELL, blaze), &[[WAND - 1.6, 0.0], [WAND - 0.2, 0.0]]);
        if blaze < 0.04 {
            return;
        }
        for i in 0..TIP_SPARKS {
            let share = i as f32 / TIP_SPARKS as f32;
            let turn = r.t * 3.4 + share;
            let phase = turn.fract();
            let (s, c) = ((turn.floor() * 0.618 + share) * TAU).sin_cos();
            let from = (2.6 + 2.8 * phase) * blaze;
            let to = from + 2.2 * (1.0 - phase) * blaze;
            let rgb = if i % 2 != 0 { MOON_LIT } else { BELL };
            pen.bar(0.8, rgb, &[[WAND + c * from, s * from], [WAND + c * to, s * to]]);
        }
        let spin = (r.t * 15.0).floor() * 0.4;
        draw_star(pen, [WAND, 0.0], 8, 3.1 * blaze, 1.25 * blaze, spin, MOON_LIT);
        draw_star(pen, [WAND, 0.0], 4, 1.9 * blaze, 0.8 * blaze, spin + 0.4, WHITE);
    });
}

struct Arm {
    side: f32,
    grip: f32,
    hold: f32,
    busy: f32,
    angle: f32,
    distance: f32,
    shoulder: [f32; 2],
    elbow: [f32; 2],
    wrist: [f32; 2],
}

fn solve_arm(r: &Tuck, side: f32) -> Arm {
    let grip = clamp(r.v(Chan::Grip), 0.0, 1.0);
    let reach = clamp(r.v(Chan::Reach), 0.0, 1.0);
    let haul = clamp(r.v(Chan::Haul), 0.0, 1.0);
    let hold = clamp(r.v(Chan::Hold), 0.0, 1.0);
    let angle = r.v(Chan::Rot) + heading(r);
    let (s, c) = angle.sin_cos();
    let shoulder = r.at(side * 7.9, -4.9 - if side > 0.0 { 1.2 * reach } else { 0.0 });
    let mut hand = r.at(
        r.v(if side < 0.0 { Chan::Lx } else { Chan::Rx }),
        r.v(if side < 0.0 { Chan::Ly } else { Chan::Ry }),
    );
    if side > 0.0 {
        let rock = r.v(Chan::Rock);
        let (sr, cr) = rock.sin_cos();
        let rx = -12.6;
        let ry = RUNNER - 10.4;
        let hx = CHAIR + r.v(Chan::Chair) + RUNNER * rock + rx * cr - ry * sr;
        let hy = FLOOR - RUNNER + rx * sr + ry * cr;
        hand = [mix(hand[0], hx, haul), mix(hand[1], hy, haul)];
        hand = [mix(hand[0], KNOB[0] + 0.2, reach), mix(hand[1], KNOB[1] + r.v(Chan::Pull) * 2.6, reach)];
    }
    hand = [mix(hand[0], HOME - side * 10.8, grip), mix(hand[1], RIM + 0.6, grip)];
    let mut dx = hand[0] - shoulder[0];
    let mut dy = hand[1] - shoulder[1];
    let mut distance = dx.hypot(dy).max(0.01);
    if distance > REACH {
        dx *= REACH / distance;
        dy *= REACH / distance;
        distance = REACH;
    }
    let ux = dx / distance;
    let uy = dy / distance;
    let span = distance.max(1.6);
    let along = clamp((UPPER_ARM * UPPER_ARM - FOREARM * FOREARM + span * span) / (2.0 * span), 0.0, UPPER_ARM);
    let height = (UPPER_ARM * UPPER_ARM - along * along).max(0.0).sqrt();
    let out_x = side * mix(0.6, 1.0, grip);
    let out_y = mix(0.8, -0.25, grip);
    let facing = clamp((ux * (out_x * s + out_y * c) - uy * (out_x * c - out_y * s)) * 1.7, -1.0, 1.0);
    let bend = facing * height * smooth(distance, 0.6, 2.6);
    Arm {
        side,
        grip,
        hold,
        busy: if side > 0.0 { reach.max(haul) } else { 0.0 },
        angle,
        distance,
        shoulder,
        elbow: [shoulder[0] + ux * along - uy * bend, shoulder[1] + uy * along + ux * bend],
        wrist: [shoulder[0] + dx, shoulder[1] + dy],
    }
}

fn draw_sleeve(pen: &mut Pen<'_>, r: &Tuck, arm: &Arm) {
    let mut spine = [[0.0f32; 2]; ARM_STEPS + 1];
    for i in 0..=ARM_STEPS {
        let t = i as f32 / ARM_STEPS as f32;
        let a = (1.0 - t) * (1.0 - t);
        let b = 2.0 * t * (1.0 - t) * 1.6;
        let c = t * t;
        let total = a + b + c;
        spine[i] = [
            (a * arm.shoulder[0] + b * arm.elbow[0] + c * arm.wrist[0]) / total,
            (a * arm.shoulder[1] + b * arm.elbow[1] + c * arm.wrist[1]) / total,
        ];
    }
    let warm = glow_on_body(r);
    let slim = 0.5 + 0.5 * smooth(arm.distance, 1.9, 3.3);
    let girth = |t: f32| (1.5 - 0.42 * t) * slim;
    let draw_layer = |pen: &mut Pen<'_>, rgb: Rgb, radius: &dyn Fn(f32) -> f32, shift_x: f32, shift_y: f32| {
        let mut back = [[0.0f32; 2]; ARM_STEPS + 1];
        let mut pb = PathBuilder::new();
        for i in 0..=ARM_STEPS {
            let [x, y] = spine[i];
            let [bx, by] = spine[i.saturating_sub(1)];
            let [ax, ay] = spine[(i + 1).min(ARM_STEPS)];
            let t = i as f32 / ARM_STEPS as f32;
            let len = (ax - bx).hypot(ay - by).max(1.0);
            let rad = radius(t);
            let nx = (by - ay) / len * rad;
            let ny = (ax - bx) / len * rad;
            let cx = x + shift_x * t;
            let cy = y + shift_y * t;
            if i == 0 {
                pb.move_to(cx + nx, cy + ny);
            } else {
                pb.line_to(cx + nx, cy + ny);
            }
            back[i] = [cx - nx, cy - ny];
        }
        for p in back.iter().rev() {
            pb.line_to(p[0], p[1]);
        }
        pb.close();
        if let Some(p) = pb.finish() {
            pen.fill(&p, rgb, 1.0);
        }
        if let Some(c) = PathBuilder::from_circle(arm.shoulder[0], arm.shoulder[1], radius(0.0).max(0.1)) {
            pen.fill(&c, rgb, 1.0);
        }
    };
    draw_layer(pen, INK, &|t| girth(t) + 1.05 * smooth(t, 0.1, 0.42) - 0.5 * (1.0 - smooth(t, 0.0, 0.2)), 0.0, 0.0);
    draw_layer(pen, tone(SHADE, SHADE_WARM, warm), &girth, 0.0, 0.0);
    draw_layer(pen, tone(FACE, FACE_WARM, warm), &|t| girth(t) - 0.3 * t, -0.3, -0.35);
}

fn draw_mitt(pen: &mut Pen<'_>, r: &Tuck, arm: &Arm) {
    let size = r.v(if arm.side < 0.0 { Chan::Ls } else { Chan::Rs }) * 2.2;
    let hand_y = r.v(if arm.side < 0.0 { Chan::Ly } else { Chan::Ry });
    let thumb = smooth(arm.distance, 3.4, 5.2) * smooth(-hand_y, 3.0, 5.5) * (1.0 - arm.grip) * (1.0 - arm.hold) * (1.0 - arm.busy);
    let thumb_angle = -FRAC_PI_2 - arm.side * 0.85 + arm.angle;
    let thumb_reach = size * (0.62 + thumb * 0.42);
    let [x, y] = arm.wrist;
    let tx = x + thumb_angle.cos() * thumb_reach;
    let ty = y + thumb_angle.sin() * thumb_reach;
    for (rgb, grow) in [(INK, 0.95f32), (HAT, 0.0)] {
        if let Some(e) = ellipse_path(x, y, size + arm.grip * 0.25 + grow, size + arm.grip * 0.5 + grow, 0.0) {
            pen.fill(&e, rgb, 1.0);
        }
        if let Some(c) = PathBuilder::from_circle(tx, ty, 0.95 + grow) {
            pen.fill(&c, rgb, 1.0);
        }
    }
    if arm.grip > 0.6 {
        for offset in [-0.8f32, 0.8] {
            pen.bar(0.6, KNUCKLE, &[[x + offset, y + 0.5], [x + offset, y + 2.2]]);
        }
    } else if let Some(a) = arc_path(x, y, size * 0.56, -2.7, -1.5) {
        pen.stroke(&a, RIDGE, 0.65, 1.0);
    }
    if arm.hold > 0.5 {
        let alpha = (arm.hold - 0.5) * 2.0;
        for offset in [-0.45f32, 0.75] {
            let mut pb = PathBuilder::new();
            pb.move_to(x - arm.side * 0.7, y + offset);
            pb.line_to(x - arm.side * 1.75, y + offset + 0.1);
            if let Some(p) = pb.finish() {
                pen.stroke(&p, KNUCKLE, 0.5, alpha);
            }
        }
    }
}

fn draw_cast(pen: &mut Pen<'_>, r: &Tuck, peeking: bool) {
    let left = solve_arm(r, -1.0);
    let right = solve_arm(r, 1.0);
    let book_in_front = r.v(Chan::Bx) < 4.0;
    draw_lamp(pen, r);
    draw_chair(pen, r);
    draw_character(pen, r);
    if !peeking {
        draw_sleeve(pen, r, &left);
    }
    if !book_in_front {
        draw_book(pen, r);
    }
    draw_armrest(pen, r);
    if !peeking {
        draw_sleeve(pen, r, &right);
    }
    if book_in_front {
        draw_book(pen, r);
    }
    draw_popper(pen, r);
    draw_wand(pen, r);
    if !peeking {
        draw_mitt(pen, r, &left);
        draw_mitt(pen, r, &right);
    }
}

fn draw_fx_drifter(pen: &mut Pen<'_>, e: &TuckFx) {
    let k = e.age / e.life;
    match e.kind {
        FxKind::Note => {
            let rgb = if e.n % 2 != 0 { FACE } else { RIDGE };
            let alpha = smooth(k, 0.0, 0.14) * (1.0 - smooth(k, 0.68, 1.0));
            pen.scoped(|pen| {
                pen.translate(e.x + 51.0 * k, e.y - 3.2 * k + (e.age * 4.2 + e.n as f32).sin() * 1.5);
                pen.rotate(0.16 * (e.age * 4.2 + e.n as f32 + 1.0).sin());
                if e.n % 3 == 1 {
                    for (cx, cy) in [(-2.6, 2.7), (2.0, 2.1)] {
                        if let Some(el) = ellipse_path(cx, cy, 1.55, 1.2, -0.35) {
                            pen.fill(&el, rgb, alpha);
                        }
                    }
                    for pts in [[[-1.4, 2.5], [-1.4, -3.0]], [[3.2, 1.9], [3.2, -3.6]]] {
                        let mut pb = PathBuilder::new();
                        pb.move_to(pts[0][0], pts[0][1]);
                        pb.line_to(pts[1][0], pts[1][1]);
                        if let Some(p) = pb.finish() {
                            pen.stroke(&p, rgb, 0.95, alpha);
                        }
                    }
                    let mut pb = PathBuilder::new();
                    pb.move_to(-1.4, -2.6);
                    pb.line_to(3.2, -3.2);
                    if let Some(p) = pb.finish() {
                        pen.stroke(&p, rgb, 1.7, alpha);
                    }
                } else {
                    if let Some(el) = ellipse_path(-1.0, 2.6, 1.55, 1.2, -0.35) {
                        pen.fill(&el, rgb, alpha);
                    }
                    let mut pb = PathBuilder::new();
                    pb.move_to(0.2, 2.4);
                    pb.line_to(0.2, -3.4);
                    pb.quad_to(0.6, -1.7, 2.6, -0.9);
                    if let Some(p) = pb.finish() {
                        pen.stroke(&p, rgb, 0.95, alpha);
                    }
                }
            });
        }
        FxKind::Z => {
            let size = 1.5 + 1.3 * k;
            let alpha = smooth(k, 0.0, 0.15) * (1.0 - smooth(k, 0.6, 1.0));
            pen.scoped(|pen| {
                pen.translate(e.x - 34.0 * k, e.y - 5.5 * k + (e.age * 2.4).sin() * 1.3);
                pen.rotate(-0.14 + 0.12 * (e.age * 2.0).sin());
                let mut pb = PathBuilder::new();
                pb.move_to(-size, -size * 1.1);
                pb.line_to(size, -size * 1.1);
                pb.line_to(-size, size * 1.1);
                pb.line_to(size, size * 1.1);
                if let Some(p) = pb.finish() {
                    pen.stroke(&p, SNORE, 1.15, alpha);
                }
            });
        }
        FxKind::Ring => {
            for lag in [0.0f32, 0.13] {
                let rk = (e.age - lag) / (e.life - lag);
                if rk <= 0.0 {
                    continue;
                }
                if let Some(c) = PathBuilder::from_circle(e.x, e.y, 3.0 + (1.0 - (1.0 - rk).powf(2.1)) * 36.0) {
                    pen.stroke(&c, FACE, 1.3 - rk * 0.6, if lag > 0.0 { 0.28 } else { 0.62 } * (1.0 - rk).powf(1.4));
                }
            }
        }
        FxKind::Rocket => draw_rocket(pen, e),
        FxKind::Bloom => draw_bloom(pen, e),
        _ => {}
    }
}

fn draw_rocket(pen: &mut Pen<'_>, e: &TuckFx) {
    let at = |k: f32| {
        [
            e.x + if e.n % 2 != 0 { -5.0 } else { 5.0 } * (1.0 - k),
            mix(STAGE_HEIGHT + 1.0, e.y, 1.0 - (1.0 - k) * (1.0 - k)),
        ]
    };
    let k = e.age / e.life;
    let head = at(k);
    pen.bar(0.9, BELL, &[at((k - 0.2).max(0.0)), head]);
    draw_dot(pen, head[0], head[1], 1.0, BELL_HOT);
    for lag in [0.3f32, 0.42] {
        if k > lag {
            let [x, y] = at(k - lag);
            draw_dot(pen, x, y, 0.95 - lag * 1.3, BELL);
        }
    }
}

fn draw_bloom(pen: &mut Pen<'_>, e: &TuckFx) {
    let k = e.age / e.life;
    let [main, accent] = BLOOMS[e.n as usize % BLOOMS.len()];
    let grow = 1.0 - (1.0 - clamp(k / 0.42, 0.0, 1.0)).powi(3);
    let left = 1.0 - smooth(k, 0.5, 1.0);
    if left < SPECK {
        return;
    }
    let reach = BLOOM_RADIUS * grow;
    let x = e.x;
    let cy = e.y + 1.8 * k * k;
    let style = e.n % 3;
    let petals = [10, 8, 9][style as usize];
    let hollow = reach * smooth(k, 0.2, 0.8) * 0.86;
    for i in 0..petals {
        let angle = TAU * i as f32 / petals as f32 - FRAC_PI_2;
        let (s, c) = angle.sin_cos();
        if style == 0 {
            pen.bar(1.05 * left, main, &[[x + c * hollow, cy + s * hollow], [x + c * reach * 0.86, cy + s * reach * 0.86]]);
            draw_dot(pen, x + c * reach, cy + s * reach, 0.95 * left, accent);
            let (bs, bc) = (angle + PI / petals as f32).sin_cos();
            draw_dot(pen, x + bc * reach * 0.56, cy + bs * reach * 0.56, 0.7 * left, main);
        } else if style == 1 {
            draw_star(pen, [x + c * reach, cy + s * reach], 4, 2.0 * left, 0.7 * left, e.age * 1.5, main);
            pen.bar(0.85 * left, accent, &[
                [x + c * hollow * 0.7, cy + s * hollow * 0.7],
                [x + c * reach * 0.62, cy + s * reach * 0.62],
            ]);
        } else {
            let droop = 4.5 * k * k;
            let tip = [x + c * reach, cy + s * reach + droop];
            let bend = mix(hollow, reach, 0.6);
            let mut pb = PathBuilder::new();
            pb.move_to(x + c * hollow, cy + s * hollow + droop * 0.3);
            pb.quad_to(x + c * bend, cy + s * bend - 0.6, tip[0], tip[1]);
            if let Some(p) = pb.finish() {
                pen.stroke(&p, main, 1.1 * left, 1.0);
            }
            draw_dot(pen, tip[0], tip[1], 0.9 * left, accent);
        }
    }
    let heart = 2.6 * (1.0 - smooth(k, 0.05, 0.36));
    if heart > 0.05 {
        draw_star(pen, [x, cy], 8, heart, heart * 0.45, 0.0, WHITE);
    }
}

fn draw_confetti(pen: &mut Pen<'_>, e: &TuckFx) {
    let age = e.age;
    let small = e.n > 0;
    let spread = 1.0 - (-4.2 * age).exp();
    let lift = 1.0 - (-5.5 * age).exp();
    let shrink = 1.0 - smooth(age / e.life, 0.78, 1.0);
    if shrink < SPECK {
        return;
    }
    let fall = 3.0 * age + if small { 4.0 } else { 1.7 } * age * age;
    let floor = STAGE_HEIGHT - 2.6;
    for i in 0..if small { 5 } else { CONFETTI } {
        let far = scatter(i + 1, 0.618034);
        let high = scatter(i + 1, 0.754878);
        let size = (1.12 + 0.45 * scatter(i, 0.56984)) * shrink * smooth(age, 0.0, 0.07);
        let dx = if small {
            5.0 - 15.0 * far
        } else if i % 8 == 7 {
            27.0 + 10.0 * far
        } else {
            -5.0 - 76.0 * far
        };
        let rise = if small { -3.0 - 5.0 * high } else { 3.0 - 17.0 * high };
        let px = e.x + dx * spread + (age * 3.1 + i as f32 * 2.0).sin() * 1.3 * lift;
        let py = (e.y + rise * lift + fall * (0.75 + 0.5 * far)).min(floor);
        let landed = py >= floor;
        let flip = if landed { 0.45 } else { 0.35 + 0.65 * (age * (4.0 + 3.0 * high) + i as f32).cos().abs() };
        let shape = match i % 3 {
            0 => polygon_path(&[[-1.15 * size, 0.9 * size], [1.15 * size, 0.9 * size], [0.0, -1.15 * size]]),
            1 => PathBuilder::from_circle(0.0, 0.0, 0.92 * size),
            _ => polygon_path(&[
                [-1.15 * size, -0.7 * size],
                [1.15 * size, -0.7 * size],
                [1.15 * size, 0.7 * size],
                [-1.15 * size, 0.7 * size],
            ]),
        };
        pen.scoped(|pen| {
            pen.translate(px, py);
            pen.rotate(if landed { 0.0 } else { age * (2.6 - 5.2 * high) + i as f32 });
            pen.scale(1.0, flip);
            if let Some(p) = shape {
                pen.fill(&p, PAPER[i as usize % PAPER.len()], 1.0);
            }
        });
    }
    let ribbons: &[[f32; 4]] = if small { &SMALL_RIBBONS } else { &RIBBONS };
    for (i, &[dx, dy, angle, length]) in ribbons.iter().enumerate() {
        let drawn = length * smooth(age, 0.0, 0.32) * shrink;
        if drawn < 0.4 {
            continue;
        }
        let turn = mix(angle, -PI + 0.12 * (age * 2.4 + i as f32).sin(), smooth(age, 0.3, 1.5));
        let wave = 1.7 * smooth(age, 0.03, 0.3) * shrink;
        let cy = (e.y + dy * lift + fall * 0.8).min(STAGE_HEIGHT - 4.0);
        let mut pb = PathBuilder::new();
        for step in 0..=28 {
            let along = step as f32 / 28.0;
            let (s, c) = (along * TAU * length / 5.0 + age * 3.0).sin_cos();
            let px = (along - 0.5) * drawn + c * wave * 0.75;
            let py = s * wave;
            if step == 0 {
                pb.move_to(px, py);
            } else {
                pb.line_to(px, py);
            }
        }
        pen.scoped(|pen| {
            pen.translate(e.x + dx * spread, cy);
            pen.rotate(turn);
            if let Some(p) = pb.finish() {
                pen.stroke(&p, PAPER[(i + if small { 2 } else { 0 }) % PAPER.len()], 0.95, 1.0);
            }
        });
    }
}

fn draw_ember(pen: &mut Pen<'_>, e: &TuckFx) {
    let k = e.age / e.life;
    let luck = scatter(e.n, 0.618034);
    let flung = e.n % 3 == 0;
    let size = if flung { 2.3 } else { 1.6 } * (1.0 - k * k);
    if size < SPECK * 2.0 {
        return;
    }
    let drift = if flung { -(16.0 + 20.0 * luck) * k * (2.0 - k) } else { (luck - 0.5) * 8.0 * k };
    let sink = if flung { 13.0 * k * k - 7.0 * k } else { 7.0 * k * k - 1.2 * k };
    let rgb = if e.n % 2 != 0 { MOON_LIT } else { BELL };
    draw_star(pen, [e.x + drift, e.y + sink], 4, size, size * 0.34, e.n as f32 * 0.7 + e.age * 2.0, rgb);
}

fn draw_fx_spark(pen: &mut Pen<'_>, r: &Tuck, e: &TuckFx) {
    let (angles, radius, rgb): ([f32; 3], f32, Rgb) = match e.kind {
        FxKind::Tick => ([-2.35, -3.14, 2.35], 4.0, FACE),
        FxKind::Click => ([0.35, 1.3, 2.5], 4.0, BELL_HOT),
        FxKind::Ting => ([-2.45, -3.14, 2.45], 3.0, BELL_HOT),
        FxKind::Pop => ([-1.75, -2.6, 2.8], 3.4, BELL_HOT),
        FxKind::Confetti => return draw_confetti(pen, e),
        FxKind::Ember => return draw_ember(pen, e),
        _ => return,
    };
    let k = e.age / e.life;
    let from = radius + (1.0 - (1.0 - k) * (1.0 - k)) * 2.4;
    let to = from + 2.4 * (1.0 - k);
    let (cx, cy) = if e.kind == FxKind::Ting {
        (r.hat[2].x, r.hat[2].y)
    } else {
        (e.x, e.y)
    };
    for angle in angles {
        pen.bar(1.1, rgb, &[[cx + angle.cos() * from, cy + angle.sin() * from], [cx + angle.cos() * to, cy + angle.sin() * to]]);
    }
}

fn jolt(pen: &mut Pen<'_>, r: &Tuck) {
    let share = 1.0 - clamp(r.v(Chan::Grip), 0.0, 1.0);
    pen.translate(HOME, STAGE_HEIGHT / 2.0 + r.v(Chan::Pdy) * share);
    pen.rotate(r.v(Chan::Prot) * share);
    pen.translate(-HOME, -STAGE_HEIGHT / 2.0);
}

fn build_mask(width: u32, height: u32, tf: Transform, paths: &[Option<Path>]) -> Option<Mask> {
    let mut mask = Mask::new(width, height)?;
    for path in paths.iter().flatten() {
        mask.fill_path(path, FillRule::Winding, true, tf);
    }
    Some(mask)
}

pub fn paint_tuck(pm: &mut Pixmap, r: &Tuck, origin_x: f32, origin_y: f32, pill_width: f32, scale: f32) {
    let left = STAGE_WIDTH - pill_width;
    let peeking = r.is_peeking();
    let base_tf = Transform::from_scale(scale, scale)
        .pre_translate(origin_x - left, origin_y);
    let pill_path = rounded_rect_path(left + 1.0, 1.0, pill_width - 2.0, STAGE_HEIGHT - 2.0, 13.0, 13.0);
    let drop_path = if peeking {
        rounded_rect_path(left, RIM - 1.0, pill_width, STAGE_DROP, 0.0, 0.0)
    } else {
        None
    };

    let pill_mask = build_mask(pm.width(), pm.height(), base_tf, &[pill_path.clone()]);
    let cast_mask = build_mask(pm.width(), pm.height(), base_tf, &[pill_path.clone(), drop_path]);

    let mut pen = Pen::new(pm, base_tf);
    let energy = r.fx.iter().fold(0.0f32, |most, fx| {
        if fx.kind == FxKind::Ring {
            most.max(1.0 - fx.age / 0.35)
        } else {
            most
        }
    });
    if energy > 0.0 {
        if let Some(p) = rounded_rect_path(left + 0.5, 0.5, pill_width - 1.0, STAGE_HEIGHT - 1.0, 13.5, 13.5) {
            pen.stroke(&p, WHITE, 1.0, 0.18 * energy);
        }
    }

    pen.mask = pill_mask.clone();
    draw_lamp_light(&mut pen, r);
    for fx in &r.fx {
        draw_fx_drifter(&mut pen, fx);
    }

    pen.mask = cast_mask;
    pen.scoped(|pen| {
        jolt(pen, r);
        draw_cast(pen, r, peeking);
    });

    pen.mask = None;
    if r.v(Chan::Y) > 3.0 {
        let mut pb1 = PathBuilder::new();
        pb1.move_to(HOME - 14.0, RIM - 1.0);
        pb1.line_to(HOME + 13.0, RIM - 1.0);
        if let Some(p) = pb1.finish() {
            pen.stroke_butt(&p, INK, 1.3, 1.0);
        }
        let mut pb2 = PathBuilder::new();
        pb2.move_to(HOME - 14.0, RIM);
        pb2.line_to(HOME + 13.0, RIM);
        if let Some(p) = pb2.finish() {
            pen.stroke_butt(&p, RIM_COL, 1.0, 1.0);
        }
    }
    if peeking {
        pen.scoped(|pen| {
            jolt(pen, r);
            for side in [-1.0f32, 1.0] {
                let arm = solve_arm(r, side);
                draw_sleeve(pen, r, &arm);
                draw_mitt(pen, r, &arm);
            }
        });
    }

    pen.mask = pill_mask;
    pen.scoped(|pen| {
        jolt(pen, r);
        for fx in &r.fx {
            draw_fx_spark(pen, r, fx);
        }
    });
}
