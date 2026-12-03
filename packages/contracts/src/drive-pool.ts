// Original bounded deterministic top-down simulator. Server state is authoritative.
export const POOL_RULE_VERSION = 'bazaara-8ball-1';
export const POOL_PRIZES_MINOR = [3000000, 2500000, 2000000, 1500000, 1000000] as const;
export type PoolBall = {
    id: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    potted: boolean;
};
export type PoolState = {
    balls: PoolBall[];
    turn: 0 | 1;
    groups: [
        number,
        number
    ];
    break: boolean;
    ballInHand: boolean;
    winner: number | null;
    shot: number;
    last: string;
};
export type PoolInput = {
    angle: number;
    power: number;
    cue?: {
        x: number;
        y: number;
    };
    pocket?: number;
};
export const POOL_POCKETS = [[0, 0], [500, 0], [1000, 0], [0, 500], [500, 500], [1000, 500]] as const;
const R = 12, DT = 1 / 240, STOP = 3;
export function rackPool(turn: 0 | 1 = 0): PoolState { const balls: PoolBall[] = [{ id: 0, x: 240, y: 250, vx: 0, vy: 0, potted: false }], order = [1, 9, 2, 10, 8, 3, 4, 11, 5, 12, 6, 13, 7, 14, 15]; let k = 0; for (let row = 0; row < 5; row++)
    for (let j = 0; j <= row; j++)
        balls.push({ id: order[k++]!, x: 690 + row * 21.1, y: 250 + (j - row / 2) * 24.5, vx: 0, vy: 0, potted: false }); return { balls, turn, groups: [0, 0], break: true, ballInHand: false, winner: null, shot: 0, last: 'Opening break: at least four object balls must contact a cushion or an object ball must be potted.' }; }
const group = (id: number) => id === 0 || id === 8 ? 0 : id < 8 ? 1 : 2;
export function playPoolShot(previous: PoolState, input: PoolInput) {
    if (previous.winner !== null || !Number.isFinite(input.angle) || input.angle < -Math.PI || input.angle > Math.PI || !Number.isFinite(input.power) || input.power < 0.03 || input.power > 1)
        throw Error('Invalid shot or completed game.');
    const s: PoolState = structuredClone(previous), cue = s.balls.find(b => b.id === 0)!;
    if (s.ballInHand) {
        if (!input.cue || !Number.isFinite(input.cue.x) || !Number.isFinite(input.cue.y) || input.cue.x < R || input.cue.x > 1000 - R || input.cue.y < R || input.cue.y > 500 - R || s.balls.some(b => b.id !== 0 && !b.potted && Math.hypot(b.x - input.cue!.x, b.y - input.cue!.y) < 2 * R + 0.1))
            throw Error('Place cue ball inside the table, clear of other balls.');
        cue.x = input.cue.x;
        cue.y = input.cue.y;
        cue.potted = false;
    }
    else if (input.cue)
        throw Error('Cue placement requires ball in hand.');
    if (input.pocket !== undefined && (!Number.isInteger(input.pocket) || input.pocket < 0 || input.pocket > 5))
        throw Error('Choose one of six pockets.');
    const own = s.groups[s.turn], remaining = s.balls.filter(b => !b.potted && group(b.id) === own && own !== 0).length, onEight = own !== 0 && remaining === 0;
    if (onEight && input.pocket === undefined)
        throw Error('Call a pocket before playing the eight ball.');
    cue.vx = Math.cos(input.angle) * input.power * 1800;
    cue.vy = Math.sin(input.angle) * input.power * 1800;
    let first: number | null = null, railAfterContact = false, collision = false, eightPocket = -1;
    const rails = new Set<number>(), potted: number[] = [], frames: number[][] = [];
    for (let tick = 0; tick < 2400; tick++) {
        let moving = false;
        for (const b of s.balls) {
            if (b.potted)
                continue;
            b.x += b.vx * DT;
            b.y += b.vy * DT;
            const pocket = POOL_POCKETS.findIndex(([x, y]) => Math.hypot(b.x - x, b.y - y) < 24);
            if (pocket >= 0) {
                b.potted = true;
                b.vx = b.vy = 0;
                potted.push(b.id);
                if (b.id === 8)
                    eightPocket = pocket;
                continue;
            }
            let rail = false;
            if (b.x < R) {
                b.x = R;
                b.vx = Math.abs(b.vx) * .86;
                rail = true;
            }
            if (b.x > 1000 - R) {
                b.x = 1000 - R;
                b.vx = -Math.abs(b.vx) * .86;
                rail = true;
            }
            if (b.y < R) {
                b.y = R;
                b.vy = Math.abs(b.vy) * .86;
                rail = true;
            }
            if (b.y > 500 - R) {
                b.y = 500 - R;
                b.vy = -Math.abs(b.vy) * .86;
                rail = true;
            }
            if (rail) {
                if (b.id)
                    rails.add(b.id);
                if (first !== null)
                    railAfterContact = true;
            }
            const speed = Math.hypot(b.vx, b.vy), next = Math.max(0, speed - 260 * DT);
            if (next < STOP)
                b.vx = b.vy = 0;
            else {
                b.vx *= next / speed;
                b.vy *= next / speed;
                moving = true;
            }
        }
        for (let i = 0; i < s.balls.length; i++)
            for (let j = i + 1; j < s.balls.length; j++) {
                const a = s.balls[i]!, b = s.balls[j]!;
                if (a.potted || b.potted)
                    continue;
                const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
                if (d >= 2 * R)
                    continue;
                const nx = d ? dx / d : 1, ny = d ? dy / d : 0, overlap = (2 * R - d) / 2 + .001;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;
                const relative = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
                if (relative > 0) {
                    const impulse = relative * .98;
                    a.vx -= impulse * nx;
                    a.vy -= impulse * ny;
                    b.vx += impulse * nx;
                    b.vy += impulse * ny;
                    moving = true;
                    collision = true;
                    if (first === null && (a.id === 0 || b.id === 0))
                        first = a.id === 0 ? b.id : a.id;
                }
            }
        if (tick % 12 === 0)
            frames.push(s.balls.flatMap(b => [b.id, b.potted ? -1 : Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10]));
        if (!moving && tick > 1)
            break;
    }
    for (const b of s.balls) {
        b.vx = b.vy = 0;
        b.x = Math.round(b.x * 10000) / 10000;
        b.y = Math.round(b.y * 10000) / 10000;
    }
    const scratched = potted.includes(0), legalFirst = first !== null && (previous.break || own === 0 ? first !== 8 : onEight ? first === 8 : group(first) === own), foul = scratched || !legalFirst || (!potted.length && !railAfterContact) || (previous.break && !potted.some(id => id > 0) && rails.size < 4);
    s.shot++;
    if (previous.break && potted.includes(8)) {
        const rerack = rackPool((foul ? 1 - s.turn : s.turn) as 0 | 1);
        rerack.shot = s.shot;
        rerack.last = 'Eight on the break: re-rack; no cash or match win awarded.';
        return { state: rerack, frames: [], outcome: { potted, first, rails: [...rails], foul, eightPocket } };
    }
    if (potted.includes(8)) {
        s.winner = !foul && onEight && input.pocket === eightPocket ? s.turn : 1 - s.turn;
        s.last = s.winner === s.turn ? 'Eight legally potted in the called pocket.' : 'Eight potted early, on a foul or in the wrong pocket.';
    }
    else {
        if (!previous.break && !foul && own === 0) {
            const groups = new Set(potted.map(group).filter(Boolean));
            if (groups.size === 1) {
                const g = [...groups][0]!;
                s.groups = [s.turn === 0 ? g : 3 - g, s.turn === 1 ? g : 3 - g];
            }
        }
        const scored = potted.some(id => id !== 8 && id > 0 && (s.groups[s.turn] === 0 || group(id) === s.groups[s.turn]));
        if (foul || !scored)
            s.turn = (1 - s.turn) as 0 | 1;
        s.ballInHand = foul;
        s.last = foul ? 'Foul. Opponent has ball in hand.' : scored ? 'Legal pot. Continue.' : 'No legal pot. Opponent turn.';
        s.break = false;
    }
    if (scratched) {
        cue.potted = false;
        cue.x = 240;
        cue.y = 250;
    }
    return { state: s, frames, outcome: { potted, first, rails: [...rails], foul, eightPocket, collision } };
}
export const POOL_RULES = 'Original Bazaara 8-ball v1: fixed 2D no-spin physics; open table after break; at least four different object balls contact cushions or an object ball pots on the break; eight on break re-racks. Groups assign after a legal non-break pot of one group only. Hit own group first (eight only after clearing your group); a pot or cushion after contact is required. Fouls give opponent ball in hand anywhere. Call the eight pocket; early/wrong-pocket/foul eight loses. Legal own pot retains turn. No client result submissions.';
