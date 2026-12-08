'use client';
import {DriveSkeleton} from './DriveSkeleton';


import { useProgramLoad } from './AccountPrograms';
import { useProgramAction } from './program-client';
import { AccountHeader } from './account-ui';
import { Button, Notice } from './ui';

type Nomination = { id: string; version: number; state: string; decisionReason: string | null };
type Programme = { id: string; version: number; title: string; state: string; year: number;
  date: string; hostCity: string; selectionPolicy: string; travelTerms: string; nomination: Nomination | null };
const base = '/v1/drive/driver/recognition';

export default function DriversDay({ onExit }: { onExit: () => void }) {
  const load = useProgramLoad<{ programmes: Programme[] }>(base);
  const action = useProgramAction();
  return <section className="da-page">
    <AccountHeader title="Bazaara Drivers’ Day" onBack={onExit}/>
    <div className="da-body">
      <p>Celebrate Bazaara drivers every September 30. Approved programmes explain selection and travel arrangements.</p>
      {load.loading&&!load.data&&<DriveSkeleton label="Loading programmes"/>}
      {(load.error || action.error) && <Notice error>{load.error || action.error}</Notice>}
      {load.error && <Button secondary onClick={load.reload}>Retry</Button>}
      {load.data?.programmes.length === 0 && <Notice>Programme details will appear after approval.</Notice>}
      {load.data?.programmes.map(programme => <article className="da-card" key={programme.id} style={{ padding: 18 }}>
        <h2>{programme.title}</h2>
        <p>September 30, {programme.year} · {programme.hostCity} · {programme.state.toLowerCase()}</p>
        <details><summary>Selection policy</summary><p style={{ whiteSpace: 'pre-line' }}>{programme.selectionPolicy}</p></details>
        <details><summary>Travel arrangements</summary><p style={{ whiteSpace: 'pre-line' }}>{programme.travelTerms}</p></details>
        {programme.nomination && <>
          <p role="status">Your nomination · {programme.nomination.state.toLowerCase()}</p>
          {programme.nomination.decisionReason && <p>{programme.nomination.decisionReason}</p>}
        </>}
        {programme.state === 'APPROVED' && !programme.nomination && <form onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void action.run(async () => {
            await action.write(base + '/' + programme.id + '/nominate', {
              version: programme.version, statement: String(data.get('statement')), consent: true,
            });
            load.reload();
          });
        }}>
          <label>Your nomination statement<textarea name="statement" required minLength={10} maxLength={2000}/></label>
          <label><input type="checkbox" required/>I agree to review of this nomination under the published selection policy.</label>
          <Button type="submit" disabled={action.busy}>Submit nomination</Button>
        </form>}
        {programme.state === 'APPROVED' && programme.nomination?.state === 'INVITED' && <>
          <p>Review the selection policy and travel arrangements before responding. Acceptance records your response to this invitation.</p>
          {(['ACCEPTED', 'DECLINED'] as const).map(decision => <Button key={decision} secondary disabled={action.busy} onClick={() => void action.run(async () => {
            await action.write(base + '/nominations/' + programme.nomination!.id + '/respond', {
              version: programme.nomination!.version, decision,
            });
            load.reload();
          })}>{decision === 'ACCEPTED' ? 'Accept invitation' : 'Decline invitation'}</Button>)}
        </>}
      </article>)}
    </div>
  </section>;
}
