import Demo from "../components/Demo";
import Shell from "../components/Shell";
export default function Page() {
  return <Shell product="Support" ecosystem={1} headline="Every request has a clear next step." description="Case intake, tenant boundaries and a traceable local workflow." gates={["Organization and customer isolation", "Authorized agent access and audit history", "Dedicated approvals for recovery and disputes"]}><Demo /></Shell>;
}
