'use client';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { POOL_RULE_VERSION, POOL_RULES } from '@bazaara/contracts';
import { createApiClient } from '../../lib/operations-api';
const api = createApiClient({ baseUrl: 'http://operations.invalid' }), base = '/v1/admin/drive/pool';
type Competition = {
    id: string;
    state: string;
    version: number;
    config: Record<string, string | number>;
};
type Entry = {
    id: string;
    userId: string;
    alias: string;
    role: string;
    board: string;
    state: string;
    version: number;
};
type Detail = {
    competition: Competition;
    entries: Entry[];
    standings: {
        entryId: string;
        alias: string;
        board: string;
        wins: number;
        played: number;
    }[];
    matches: {
        id: string;
        state: string;
        playerA: string;
        playerB: string;
        winnerUserId: string | null;
        endReason: string | null;
        version: number;
        reviewRequestedBy: string | null;
    }[];
    appeals: {
        id: string;
        userId: string;
        text: string;
        state: string;
        resolution: string | null;
    }[];
    awards: {
        id: string;
        board: string;
        rank: number;
        amountMinor: number;
        status: string;
        ledgerReference: string | null;
    }[];
};
const details = ['eligibility', 'tieRules', 'disconnectRules', 'matchmakingRules', 'overlapDecision', 'suspiciousResults', 'prizeAcceptance', 'unclaimedPrizes', 'appealRules', 'support', 'reason'];
export default function PoolManagement() {
    const [rows, setRows] = useState<Competition[]>([]), [selected, setSelected] = useState(''), [data, setData] = useState<Detail | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [matchEvidence, setMatchEvidence] = useState<unknown>(null);
    const lock = useRef(false), keys = useRef(new Map<string, string>());
    const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
    async function load(selection = selected) { const list = await api.get<{
        competitions: Competition[];
    }>(base, { cache: 'no-store' }); if (!Array.isArray(list.competitions))
        throw Error('Competition records unavailable.'); setRows(list.competitions); if (selection) {
        const next = await api.get<Detail>(base + '/' + selection, { cache: 'no-store' });
        if (!next.competition || !Array.isArray(next.entries) || !Array.isArray(next.matches) || !Array.isArray(next.appeals))
            throw Error('Competition review records unavailable.');
        setData(next);
    }
    else
        setData(null); }
    useEffect(() => { void load(selected).catch(e => setError(String(e))); }, [selected]);
    function submit(path: string, body: (f: FormData) => unknown) { return (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (lock.current)
        return; const f = new FormData(e.currentTarget); lock.current = true; setBusy(true); setError(''); void (async () => { try {
        const payload = body(f), identity = path + JSON.stringify(payload);
        let key = keys.current.get(identity);
        if (!key) {
            key = crypto.randomUUID();
            keys.current.set(identity, key);
        }
        await api.post(base + path, payload, { idempotencyKey: key, maxRetries: 0 });
        await load();
        keys.current.delete(identity);
    }
    catch (e) {
        setError(String(e));
    }
    finally {
        lock.current = false;
        setBusy(false);
    } })(); }; }
    const c = data?.competition;
    return <section aria-label="Celebration Pool management"><h2>Nigeria Celebration Pool</h2><p>Free entry. One funded prize pool per approved board: ₦30,000 / ₦25,000 / ₦20,000 / ₦15,000 / ₦10,000. Shared board ₦100,000; separate Rider and Driver boards ₦200,000. No automatic launches from seasonal themes. Pool results never select Drivers’ Day flight recipients.</p><details><summary>Supported original engine rules</summary><p>{POOL_RULES}</p><p>Matchmaking uses the oldest safe eligible queued opponent, without repeat opponents. Qualification uses the published minimum completed matches; the maximum is enforced. Provisional ranking uses authoritative wins; ties need the published independently reviewed procedure. Safety stops and unfinished matches at closing are void, never evidence of cheating. Each match has a 500-shot processing cap and then voids.</p></details>{error && <p role="alert">{error}</p>}<button disabled={busy} onClick={() => void load().catch(e => setError(String(e)))}>Refresh pool records</button>
 <details><summary>Draft an explicit competition</summary><form onSubmit={submit('', f => Object.fromEntries([...['event', 'localDate', 'reviewedMothersDay', 'opensAt', 'closesAt', 'appealDeadline', 'prizeAcceptanceDeadline', 'boardMode', 'timeout', ...details].filter(k => k !== 'reviewedMothersDay' || text(f, k)).map(k => [k, text(f, k)]), ...['maxEntrants', 'minMatches', 'maxMatches', 'turnSeconds', 'minAge'].map(k => [k, Number(text(f, k))]), ['ranking', 'WINS_THEN_REVIEWED_TIE'], ['rulesVersion', POOL_RULE_VERSION], ['payout', 'APPROVED_BAZAARA_WALLET']]))}><fieldset disabled={busy}><label>Approved event ID<input name="event" required/></label><label>Celebration local date YYYY-MM-DD<input name="localDate" type="date" required/></label><label>Reviewed country Mother’s Day (only if applicable)<input name="reviewedMothersDay" type="date"/></label>{['opensAt', 'closesAt', 'appealDeadline', 'prizeAcceptanceDeadline'].map(k => <label key={k}>{k} · UTC ISO timestamp<input name={k} required placeholder="YYYY-MM-DDTHH:mm:ssZ"/></label>)}<label>Leaderboard budget<select name="boardMode" required defaultValue=""><option value="">Choose explicitly approved structure</option><option value="SHARED">Shared · ₦100,000</option><option value="SEPARATE">Separate · ₦200,000</option></select></label><label>Disconnect timeout outcome<select name="timeout" required defaultValue=""><option value="">Choose reviewed policy</option><option>VOID</option><option>FORFEIT</option></select></label>{[['maxEntrants', 10, 200], ['minMatches', 1, 20], ['maxMatches', 1, 20], ['turnSeconds', 30, 300], ['minAge', 18, 100]].map(([k, min, max]) => <label key={k}>{k}<input name={String(k)} type="number" min={Number(min)} max={Number(max)} required/></label>)}{details.map(k => <label key={k}>{k.replace(/([A-Z])/g, ' $1')}<textarea name={k} required minLength={15} maxLength={2000}/></label>)}<button>Save unpublished competition</button></fieldset></form></details>
 <label>Competition<select value={selected} onChange={e => { setSelected(e.target.value); setMatchEvidence(null); }}><option value="">Select review record</option>{rows.map(r => <option key={r.id} value={r.id}>{String(r.config.event)} · {String(r.config.localDate)} · {r.state}</option>)}</select></label>
 {data && c && <><h3>{String(c.config.event)} · {c.state}</h3><details><summary>Exact proposed or published terms</summary>{Object.entries(c.config).map(([k, v]) => <p key={k}>{k}: {String(v)}</p>)}</details>{['DRAFT', 'APPROVED', 'RESULTS_PROPOSED', 'FINAL'].includes(c.state) && <form onSubmit={submit('/' + c.id + '/decision', f => ({ version: c.version, action: c.state === 'DRAFT' ? 'APPROVE' : 'WITHDRAW', authorizeBudget: f.get('budget') === 'on', rulesReviewed: f.get('rules') === 'on', reason: text(f, 'reason') }))}><fieldset disabled={busy}>{c.state === 'DRAFT' && <><label><input type="checkbox" name="rules" required/>I independently reviewed all terms, eligibility, safety, overlaps, ranking, ties, appeals and the original engine rules.</label><label><input type="checkbox" name="budget" required/>I authorize exactly {c.config.boardMode === 'SHARED' ? '₦100,000' : '₦200,000'} from the dedicated pool funding Wallet into this competition escrow.</label></>}<label>Decision reason<input name="reason" required minLength={15}/></label><button>{c.state === 'DRAFT' ? 'Approve and reserve exact prize budget' : 'Withdraw and return unpaid budget'}</button></fieldset></form>}
 <h3>Entrants and one-person checks</h3>{data.entries.map(e => <article key={e.id}><p>{e.alias} · {e.board} · {e.state} · user {e.userId}</p>{e.state === 'PENDING' && <form onSubmit={submit('/entries/' + e.id + '/review', f => ({ version: e.version, eligible: text(f, 'decision') === 'ELIGIBLE', identityAndAgeChecked: f.get('verified') === 'on', dedupeReference: text(f, 'dedupe'), evidenceReference: text(f, 'evidence'), reason: text(f, 'reason') }))}><fieldset disabled={busy}><label>Decision<select name="decision"><option>REJECTED</option><option>ELIGIBLE</option></select></label><label>Private stable verified-person reference<input name="dedupe" required minLength={10} autoComplete="off"/></label><p>Use the same approved verification reference for the same person. It is hashed per competition; do not use a display name.</p><label>Controlled identity and age evidence reference<input name="evidence" required minLength={15}/></label><label><input name="verified" type="checkbox"/>Identity, published minimum age, one-person account and eligibility are checked.</label><label>Review reason<input name="reason" required minLength={15}/></label><button>Save independent eligibility review</button></fieldset></form>}</article>)}
 <h3>Server match records</h3>{data.matches.map(m => <article key={m.id}><p>{m.id} · {m.state} · {m.endReason}</p><button disabled={busy} onClick={() => void api.get(base + '/matches/' + m.id, { cache: 'no-store' }).then(setMatchEvidence).catch(e => setError(String(e)))}>Review authoritative shots for {m.id}</button>{m.state === 'COMPLETED' && ['APPROVED', 'RESULTS_PROPOSED'].includes(c.state) && <form onSubmit={submit('/matches/' + m.id + '/review', f => ({ version: m.version, action: text(f, 'action'), reason: text(f, 'reason') }))}><label>Evidence review<select name="action">{(m.reviewRequestedBy ? ['REJECT_VOID', 'APPROVE_VOID'] : ['REQUEST_VOID']).map(a => <option key={a}>{a}</option>)}</select></label><label>Reviewed match evidence and reason<textarea name="reason" required minLength={15}/></label><button disabled={busy}>Save evidenced match review</button></form>}</article>)}{matchEvidence !== null && <details open><summary>Private shot inputs, outcomes and state hashes</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(matchEvidence, null, 2)}</pre></details>}
 <h3>Appeals</h3>{data.appeals.map(a => <article key={a.id}><p>{a.userId} · {a.state} · {a.text} · {a.resolution}</p><button disabled={busy} onClick={() => void api.get(base + '/appeals/' + a.id, { cache: 'no-store' }).then(setMatchEvidence).catch(e => setError(String(e)))}>Read full private appeal</button>{a.state === 'OPEN' && <form onSubmit={submit('/appeals/' + a.id + '/resolve', f => ({ resolution: text(f, 'resolution') }))}><label>Reviewed resolution<textarea name="resolution" required minLength={15}/></label><button disabled={busy}>Resolve private appeal</button></form>}</article>)}
 <h3>Provisional authoritative standings</h3>{data.standings.map(s => <p key={s.entryId}>{s.alias} · {s.board} · {s.wins} wins / {s.played} matches</p>)}{['APPROVED', 'RESULTS_PROPOSED'].includes(c.state) && <form onSubmit={submit('/' + c.id + '/results', f => ({ version: c.version, boards: (c.config.boardMode === 'SHARED' ? ['ALL'] : ['RIDER', 'DRIVER']).map(board => ({ board, entryIds: Array.from({ length: 5 }, (_, i) => text(f, board + i)) })), matchRecordsReviewed: f.get('reviewed') === 'on', tieResolutionReference: text(f, 'ties'), reason: text(f, 'reason') }))}><fieldset disabled={busy}>{(c.config.boardMode === 'SHARED' ? ['ALL'] : ['RIDER', 'DRIVER']).map(board => <fieldset key={board}><legend>{board} top five</legend>{Array.from({ length: 5 }, (_, i) => <label key={i}>Rank {i + 1}<select name={board + i} required><option value="">Choose verified qualified entrant</option>{data.standings.filter(s => s.board === board && s.played >= Number(c.config.minMatches)).map(s => <option key={s.entryId} value={s.entryId}>{s.alias} · {s.wins} wins</option>)}</select></label>)}</fieldset>)}<label><input name="reviewed" type="checkbox" required/>All winning match records and suspicious results were reviewed.</label><label>Published tie resolution and reviewed evidence<textarea name="ties" required minLength={15}/></label><label>Results reason<input name="reason" required minLength={15}/></label><button>Propose reviewed final positions</button></fieldset></form>}
 {c.state === 'RESULTS_PROPOSED' && <form onSubmit={submit('/' + c.id + '/finalize', f => ({ version: c.version, resultsAndAppealsChecked: f.get('checked') === 'on', reason: text(f, 'reason') }))}><fieldset disabled={busy}><label><input name="checked" type="checkbox" required/>I independently checked the proposed positions, ties, suspicious matches and all appeals.</label><label>Final approval reason<input name="reason" required minLength={15}/></label><button>Approve final awards independently</button></fieldset></form>}
 {data.awards.map(a => <p key={a.id}>{a.board} #{a.rank} · ₦{a.amountMinor / 100} · {a.status} · {a.ledgerReference}</p>)}{c.state === 'FINAL' && <form onSubmit={submit('/' + c.id + '/payout', f => ({ version: c.version, authorizeExactBudget: f.get('budget') === 'on', acceptanceAndWalletsChecked: f.get('wallets') === 'on', reason: text(f, 'reason') }))}><fieldset disabled={busy}><label><input name="wallets" type="checkbox" required/>Winner acceptance, eligibility and existing active NGN Wallets are verified.</label><label><input name="budget" type="checkbox" required/>I authorize the displayed accepted unpaid awards from this funded budget, with no entrant debit.</label><label>Finance reason<input name="reason" required minLength={15}/></label><button>Authorize final Wallet credits</button></fieldset></form>}{c.state === 'FINAL' && <form onSubmit={submit('/' + c.id + '/unclaimed', f => ({ version: c.version, publishedUnclaimedTermsChecked: f.get('checked') === 'on', authorizeRelease: f.get('release') === 'on', reason: text(f, 'reason') }))}><fieldset disabled={busy}><p>After the published acceptance deadline, return only unaccepted awards to dedicated programme funding. Accepted awards remain owed.</p><label><input name="checked" type="checkbox" required/>Published unclaimed-prize terms and expired acceptance deadline are verified.</label><label><input name="release" type="checkbox" required/>I authorize release of the displayed unaccepted prize amounts only.</label><label>Finance resolution reason<textarea name="reason" required minLength={15}/></label><button>Resolve expired unaccepted awards</button></fieldset></form>}</>}
 </section>;
}
