import { FACES } from './tokens.js';

export function computeLayout(face, metrics) {
    const { monitorX, monitorY, monitorWidth } = metrics;
    const scale = metrics.scaleFactor > 0 ? metrics.scaleFactor : 1;
    const center = monitorX + monitorWidth / 2;
    const peek = face.tag === 'peek';
    const [w, h, r] = FACES[peek ? face.base : face.tag];
    const room = Math.min(center - (metrics.leftEdge ?? monitorX),
        (metrics.rightEdge ?? monitorX + monitorWidth) - center, monitorWidth / 2);
    const maxWidth = Math.max(1, Math.floor(2 * (room - 8 * scale)));
    const width = Math.min((w + (peek ? 8 : 0)) * scale, maxWidth);
    const height = (h + (peek ? 4 : 0)) * scale;
    return {
        x: Math.round(center - width / 2),
        y: monitorY + 2 * scale,
        width,
        height,
        maxWidth,
        radius: Math.min(width / 2, (r + (peek ? 2 : 0)) * scale),
    };
}
