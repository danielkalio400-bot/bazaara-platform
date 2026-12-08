'use client';
import {DriveSkeleton} from './DriveSkeleton';


import { useEffect, useState } from 'react';
import { VEHICLE_PHOTO_KINDS, type DriverVerificationCase, type VerificationKind } from '@bazaara/contracts';
import { api, errorText } from './client';
import { Button, Notice } from './ui';

type EvidenceStatus = 'VERIFIED' | 'PENDING' | 'EXPIRED' | 'UPDATE_REQUIRED' | 'REJECTED';
type VerificationResponse = {
  case: DriverVerificationCase | null;
  evidenceStatus: Partial<Record<VerificationKind, EvidenceStatus>>;
};

const requirements = [
  ['Driver’s licence', 'DRIVER_LICENCE', 2],
  ['Vehicle insurance', 'VEHICLE_INSURANCE', 4],
  ['Roadworthiness', 'VEHICLE_INSPECTION', 3],
  ['Vehicle licence', 'VEHICLE_REGISTRATION', 5],
  ['Proof of ownership or authorization', 'OWNERSHIP_PROOF', 6],
] as const;

const statusLabels = {
  VERIFIED: 'Verified',
  PENDING: 'Pending review',
  EXPIRED: 'Expired',
  UPDATE_REQUIRED: 'Correction required',
  REJECTED: 'Rejected',
} satisfies Record<EvidenceStatus, string>;

export default function DriverVerificationStatus({ canGoOnline, approvalStatus, onApplication }: {
  canGoOnline: boolean;
  approvalStatus?: string;
  onApplication: (stage?: number) => void;
}) {
  const [result, setResult] = useState<VerificationResponse | null>(null);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api<VerificationResponse>('/v1/drive/driver/verification')
      .then(response => { if (active) setResult(response); })
      .catch(cause => { if (active) setProblem(errorText(cause)); });
    return () => { active = false; };
  }, [attempt]);

  if (problem) return <>
    <Notice error>{problem}</Notice>
    <Button secondary onClick={() => { setProblem(''); setAttempt(value => value + 1); }}>Retry</Button>
  </>;
  if (!result) return <DriveSkeleton label="Loading verification status" shape="profile" rows={1}/>;
  const application = result.case;
  if (!application) return <p>There is no verification application to display.</p>;

  const evidence = result.evidenceStatus ?? {};
  const photos = VEHICLE_PHOTO_KINDS.filter(kind => kind !== 'VEHICLE_PLATE');
  const photoStatus = photos.some(kind => ['UPDATE_REQUIRED', 'REJECTED'].includes(evidence[kind] ?? ''))
    ? 'Correction required' : photos.every(kind => evidence[kind] === 'VERIFIED') && application.status === 'APPROVED'
      ? 'Verified' : photos.every(kind => evidence[kind]) ? 'Pending vehicle comparison' : 'Missing photographs';
  const plate = evidence.VEHICLE_PLATE;
  const plateStatus = plate === 'VERIFIED' && application.status !== 'APPROVED'
    ? 'Pending plate comparison' : plate ? statusLabels[plate] : 'No plate photograph submitted';
  const face = application.providerStatus === 'PASSED' && application.providerSolution === 'DOCUMENT_SELFIE'
    ? 'Document and selfie check passed'
    : application.providerStatus === 'NOT_STARTED' && !application.providerConfigured
      ? 'Not configured' : application.providerStatus.replaceAll('_', ' ').toLowerCase();

  const editable = ['DRAFT', 'NEEDS_CHANGES', 'CATALOG_REVIEW', 'REJECTED'].includes(application.status);
  return <>
    <p>Application status <strong>{application.status.replaceAll('_', ' ').toLowerCase()}</strong></p>
    {application.reviewNote && <Notice>{application.reviewNote}</Notice>}
    <dl>
      <dt>NIN identity</dt><dd>{application.ninStatus === 'NOT_CONFIGURED' ? 'Not configured' : 'Status unavailable'}</dd>
      <dt>Live face</dt><dd>{face}</dd>
      {requirements.map(([label, kind, stage]) => <div key={kind}>
        <dt>{label}</dt><dd>{evidence[kind] ? statusLabels[evidence[kind]] : 'Not submitted'}
          {editable && <button type="button" className="d-text-button" onClick={() => onApplication(stage)}>Open {label.toLowerCase()} stage</button>}
        </dd>
      </div>)}
      <dt>Vehicle photographs</dt><dd>{photoStatus}{editable && <button type="button" className="d-text-button" onClick={() => onApplication(8)}>Open vehicle photographs stage</button>}</dd>
      <dt>Number plate</dt><dd>{plateStatus}</dd>
      <dt>Go Online</dt><dd>{approvalStatus === 'SUSPENDED' ? 'Locked · account suspended' : canGoOnline ? 'Unlocked' : 'Locked'}</dd>
    </dl>
    <Button secondary onClick={() => onApplication()}>Open verification application</Button>
  </>;
}
