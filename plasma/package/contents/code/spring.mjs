export function sampleSpring(from, to, velocity, elapsedMs, spring) {
    const { damping, frequency, duration } = spring;
    if (elapsedMs >= duration)
        return { value: to, velocity: 0 };
    if (elapsedMs <= 0)
        return { value: from, velocity };
    const t = elapsedMs / 1000;
    const decay = damping * frequency;
    const omega = frequency * Math.sqrt(1 - damping ** 2);
    const a = from - to;
    const b = (velocity + decay * a) / omega;
    const envelope = Math.exp(-decay * t);
    const sin = Math.sin(omega * t);
    const cos = Math.cos(omega * t);
    const displacement = envelope * (a * cos + b * sin);
    return {
        value: to + displacement,
        velocity: envelope * omega * (b * cos - a * sin) - decay * displacement,
    };
}
