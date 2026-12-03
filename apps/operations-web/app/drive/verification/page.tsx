import { OpsShell } from "../../components/OpsShell";
import DriverVerificationReview from "../DriverVerificationReview";

export default async function DriveVerificationOperations({
  searchParams,
}: {
  searchParams: Promise<{ userId?: string | string[] }>;
}) {
  const { userId } = await searchParams;
  const driverId = typeof userId === "string" && userId.length <= 120 ? userId : undefined;

  return (
    <OpsShell active="/drive">
      <header className="ops-page-head">
        <div>
          <p className="ops-kicker">Drive operations</p>
          <h1>Vehicle &amp; identity verification</h1>
          <p>Review each application, compare the private evidence and confirm vehicle eligibility before approval.</p>
        </div>
        <a href={driverId ? "/drive/verification" : "/drive"}>
          {driverId ? "All driver applications" : "Back to Drive operations"} →
        </a>
      </header>
      <DriverVerificationReview key={driverId} driverId={driverId} />
    </OpsShell>
  );
}
