'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { playPoolShot, POOL_POCKETS, type PoolState, POOL_PRIZES_MINOR } from '@bazaara/contracts';
import { api } from './client';
import { AccountHeader } from './account-ui';
import { Button, Notice } from './ui';
import { useProgramLoad } from './AccountPrograms';
import { useProgramAction } from './program-client';
import type { Role } from './model';
import './pool.css';
type Competition = {
    id: string;
    state: string;
    version: number;
    config: Record<string, string | number>;
};
type Detail = {
    competition: Competition;
    entry: null | {
        id: string;
        state: string;
        alias: string;
        queued: boolean;
    };
    safeToPlay: boolean;
    match: null | {
        id: string;
        state: string;
        version: number;
        table: PoolState;
        seat: number;
        deadline: string;
        winner: string | null;
        endReason: string | null;
    };
    standings: {
        entryId: string;
        alias: string;
        board: string;
        wins: number;
        played: number;
        qualified: boolean;
        you: boolean;
        provisional: boolean;
    }[];
    awards: {
        id: string;
        board: string;
        rank: number;
        amountMinor: number;
        status: string;
        you: boolean;
        ledgerReference?: string;
    }[];
    appeals: {
        id: string;
        text: string;
        state: string;
        resolution: string | null;
    }[];
    rules: string;
};
export default function CelebrationPool({ role, onExit }: {
    role: Role;
    onExit: () => void;
}) {
    const [selected, setSelected] = useState(''), [consent, setConsent] = useState(false), [online, setOnline] = useState(true), [angle, setAngle] = useState(0), [power, setPower] = useState(.5), [cue, setCue] = useState({ x: 240, y: 250 }), [pocket, setPocket] = useState(0), [frame, setFrame] = useState<number[] | null>(null);
    const animation = useRef<ReturnType<typeof setTimeout> | null>(null), action = useProgramAction();
    const list = useProgramLoad<{
        competitions: Competition[];
    }>('/v1/drive/pool');
    const read = useCallback(async () => { const d = await api<Detail>('/v1/drive/pool/' + selected); if (!d.competition?.config || !Array.isArray(d.standings) || !Array.isArray(d.awards) || typeof d.safeToPlay !== 'boolean')
        throw Error('Pool state could not be verified.'); return d; }, [selected]);
    const load = useProgramLoad<Detail>('/v1/drive/pool/' + selected, !!selected, read);
    const reload = useRef(load.reload);
    reload.current = load.reload;
    useEffect(() => { const update = () => { setOnline(navigator.onLine); if (navigator.onLine && document.visibilityState === 'visible' && selected)
        reload.current(); }; update(); const timer = setInterval(update, 2000); window.addEventListener('online', update); window.addEventListener('offline', update); document.addEventListener('visibilitychange', update); return () => { clearInterval(timer); window.removeEventListener('online', update); window.removeEventListener('offline', update); document.removeEventListener('visibilitychange', update); if (animation.current)
        clearTimeout(animation.current); }; }, [selected]);
    const data = load.data?.competition.id === selected ? load.data : null, match = data?.match, table = match?.table, live = data?.competition.state === 'APPROVED' && Date.now() >= Date.parse(String(data.competition.config.opensAt)) && Date.now() < Date.parse(String(data.competition.config.closesAt)), canShoot = online && !load.error && !load.loading && data?.safeToPlay && live && match?.state === 'PLAYING' && table?.turn === match.seat && !action.busy && !frame;
    async function write(path: string, body: unknown) { await action.write(path, body); load.reload(); }
    function move(type: string) { if (!match)
        return; void action.run(() => write('/v1/drive/pool/matches/' + match.id + '/action', { version: match.version, action: type, parked: true })); }
    async function shoot() { if (!match || !table || !canShoot || !consent)
        return; const input = { angle: angle * Math.PI / 180, power, ...(table.ballInHand ? { cue } : {}), pocket }; let preview; try {
        preview = playPoolShot(table, input);
    }
    catch (e) {
        action.setError(String(e));
        return;
    } await action.write('/v1/drive/pool/matches/' + match.id + '/action', { version: match.version, action: 'SHOT', parked: true, shot: input }); if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !document.querySelector('.d-reduced-motion')) {
        let i = 0;
        const frames = preview.frames, step = () => { if (i >= frames.length || document.visibilityState !== 'visible') {
            setFrame(null);
            reload.current();
            return;
        } setFrame(frames[i]!); i += 2; animation.current = setTimeout(step, 25); };
        step();
    }
    else
        load.reload(); }
    const balls = frame ? Array.from({ length: frame.length / 3 }, (_, i) => ({ id: frame[i * 3]!, x: frame[i * 3 + 1]!, y: frame[i * 3 + 2]!, potted: frame[i * 3 + 1]! < 0 })) : table?.balls ?? [];
    return <section className="da-page da-settings d-pool"><AccountHeader title="Bazaara Celebration Pool" onBack={onExit}/><div className="da-body"><p>Nigeria only · free entry · no stake or ride purchase. Only verified final leaderboard awards receive prizes. Drivers must be offline, safely parked and outside active trips.</p><p>Top five: {POOL_PRIZES_MINOR.map(n => '₦' + (n / 100).toLocaleString()).join(' · ')}</p>{(list.error || load.error || action.error) && <Notice error>{list.error || load.error || action.error}</Notice>}{!online && <Notice error>Offline. Play is paused; reconnect to recover the authoritative server turn. Published timeout and appeal rules still apply.</Notice>}
 <label>Approved celebration<select value={selected} onChange={e => { setSelected(e.target.value); setConsent(false); setFrame(null); }}><option value="">Choose a published competition</option>{list.data?.competitions?.map(c => <option key={c.id} value={c.id}>{String(c.config.event)} · {String(c.config.localDate)} · {c.state}</option>)}</select></label>{!list.loading && !list.data?.competitions?.length && <p>No competition is currently published. No prize pool is created automatically by a theme change.</p>}
 {data && <><h2>{String(data.competition.config.event)} · {data.competition.state}</h2><p>{new Date(String(data.competition.config.opensAt)).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })} — {new Date(String(data.competition.config.closesAt)).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })} Africa/Lagos</p><details><summary>Published match, eligibility, ranking and prize terms</summary><p>{data.rules}</p>{Object.entries(data.competition.config).map(([k, v]) => <p key={k}><strong>{k.replace(/([A-Z])/g, ' $1')}</strong>: {String(v)}</p>)}<p>Only match wins count; tied positions require the published independent review. Interrupted connections and accessibility tools alone do not prove cheating.</p></details><label><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>I reviewed these terms and confirm I am safely parked and outside any active trip.</label>{!data.safeToPlay && <Notice error>Pool is unavailable while you are online for driving or have an active booking/trip. Transport controls remain available through Home.</Notice>}
 {!data.entry && <Button disabled={!live || !consent || !online || !data.safeToPlay || action.busy} onClick={() => void action.run(() => write('/v1/drive/pool/' + selected + '/enter', { role, termsAccepted: true, parked: true }))}>Enter free competition</Button>}{data.entry && <p>Your entry: {data.entry.alias} · {data.entry.state}. {data.entry.state === 'PENDING' ? 'Staff must verify identity, published age and one-person eligibility before matching.' : ''}</p>}
 {data.entry?.state === 'ELIGIBLE' && (!match || match.state !== 'PLAYING') && <Button disabled={!live || !consent || !online || !data.safeToPlay || action.busy} onClick={() => void action.run(() => write('/v1/drive/pool/' + selected + '/queue', { parked: true, cancel: false }))}>{data.entry.queued ? 'Check for an opponent' : 'Find a head-to-head match'}</Button>}{data.entry?.queued && <Button secondary disabled={action.busy || !online} onClick={() => void action.run(() => write('/v1/drive/pool/' + selected + '/queue', { parked: true, cancel: true }))}>Leave matching queue</Button>}
 {match && data.safeToPlay && online && !load.error && table && <><p role="status">{match.state === 'PLAYING' ? (table.turn === match.seat ? 'Your turn' : 'Opponent turn') : match.state === 'VOID' ? 'Match void' : match.winner === 'YOU' ? 'Match won — leaderboard still provisional' : 'Match completed'} · {table.last}</p><p>{match.endReason} · Turn deadline {new Date(match.deadline).toLocaleTimeString()} · Groups {table.groups.map(g => g === 1 ? 'solids' : g === 2 ? 'stripes' : 'open').join(' / ')}</p><svg className="d-pool-table" viewBox="-35 -35 1070 570" role="img" aria-label="Pool table. Numbered solids and stripes are shown; use angle and power controls below to play."><rect x="-30" y="-30" width="1060" height="560" rx="35" fill="#603d24"/><rect width="1000" height="500" rx="12" fill="#075e45"/>{POOL_POCKETS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="25" fill="#090d12"/>)}{balls.filter(b => !b.potted).map(b => <g key={b.id}><circle cx={b.x} cy={b.y} r="12" fill={b.id === 0 ? '#fff' : b.id === 8 ? '#111' : b.id > 8 ? '#f7f7f7' : ['#fff', '#f4bd24', '#2350d8', '#dc3030', '#7140aa', '#e57d1f', '#07854e', '#832c2c'][b.id]}/>{b.id > 8 && <path d={'M' + (b.x - 10) + ' ' + b.y + 'h20'} stroke={['#f4bd24', '#2350d8', '#dc3030', '#7140aa', '#e57d1f', '#07854e', '#832c2c'][b.id - 9]} strokeWidth="10"/>}{b.id > 0 && <><circle cx={b.x} cy={b.y} r="7" fill="#fff"/><text x={b.x} y={b.y + 4} textAnchor="middle" fontSize="11" fill="#111">{b.id}</text></>}</g>)}{canShoot && !table.ballInHand && <line x1={table.balls[0]!.x} y1={table.balls[0]!.y} x2={table.balls[0]!.x + Math.cos(angle * Math.PI / 180) * 110} y2={table.balls[0]!.y + Math.sin(angle * Math.PI / 180) * 110} stroke="white" strokeWidth="2" strokeDasharray="6 6"/>}</svg>
 {match.state === 'PLAYING' && <><label>Aim angle {angle}°<input type="range" min={-180} max={180} step={1} value={angle} disabled={!canShoot} onChange={e => setAngle(Number(e.target.value))}/></label><label>Power {Math.round(power * 100)}%<input type="range" min={.03} max={1} step={.01} value={power} disabled={!canShoot} onChange={e => setPower(Number(e.target.value))}/></label>{table.ballInHand && <><p>Ball in hand: choose a clear position inside the table (table units).</p><label>Cue X<input type="number" min={12} max={988} value={cue.x} onChange={e => setCue({ ...cue, x: Number(e.target.value) })}/></label><label>Cue Y<input type="number" min={12} max={488} value={cue.y} onChange={e => setCue({ ...cue, y: Number(e.target.value) })}/></label></>}<label>Called eight-ball pocket<select value={pocket} onChange={e => setPocket(Number(e.target.value))}>{['Top left', 'Top centre', 'Top right', 'Bottom left', 'Bottom centre', 'Bottom right'].map((name, i) => <option value={i} key={name}>{name}</option>)}</select></label><Button disabled={!canShoot || !consent} onClick={() => void action.run(shoot)}>Play shot</Button><Button secondary disabled={action.busy || Date.now() < Date.parse(match.deadline)} onClick={() => move('TIMEOUT')}>Apply published timeout rule</Button><Button secondary disabled={action.busy} onClick={() => move('SAFETY_STOP')}>Stop safely — void match</Button><details><summary>Voluntary forfeit</summary><p>This concedes this match under the published rules.</p><Button secondary disabled={action.busy} onClick={() => move('FORFEIT')}>Confirm forfeit</Button></details></>}
 </>}
 <h2>{['FINAL', 'PAID'].includes(data.competition.state) ? 'Final awards' : 'Provisional standings'}</h2>{data.standings.map(s => <p key={s.entryId}>{s.alias}{s.you ? ' (you)' : ''} · {s.board} · {s.wins} wins / {s.played} matches · {s.qualified ? 'qualified' : 'qualification pending'}</p>)}{data.awards.map(a => <p key={a.board + a.rank}>{a.board} #{a.rank} · ₦{(a.amountMinor / 100).toLocaleString()} · {a.status}{a.you ? ' · your award' : ''}{a.ledgerReference ? ' · ' + a.ledgerReference : ''}{a.you && a.status === 'APPROVED' && <Button disabled={action.busy || !online} onClick={() => void action.run(() => write('/v1/drive/pool/awards/' + a.id + '/accept', { accept: true }))}>Accept prize to my Wallet under published terms</Button>}</p>)}{data.entry && <form className="d-form" onSubmit={e => { e.preventDefault(); const text = String(new FormData(e.currentTarget).get('text') ?? ''); void action.run(() => write('/v1/drive/pool/' + selected + '/appeals', { text })); }}><label>Appeal or suspicious-result report<textarea name="text" required minLength={15} maxLength={2000}/></label><Button type="submit" disabled={action.busy || !online || Date.now() > Date.parse(String(data.competition.config.appealDeadline))}>Submit private appeal</Button></form>}{data.appeals.map(a => <p key={a.id}>{a.state} · {a.text} {a.resolution}</p>)}<Button secondary onClick={load.reload}>Refresh authoritative state</Button></>}
 </div></section>;
}
