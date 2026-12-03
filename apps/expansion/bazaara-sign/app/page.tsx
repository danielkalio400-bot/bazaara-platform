import Demo from "../components/Demo";
import Shell from "../components/Shell";
export default function Page() {
  return <Shell product="Sign" ecosystem={3} headline="Make agreement workflows clear." description="Recipients, explicit consent and agreement preparation." gates={["Jurisdiction and identity-assurance review", "Explicit signer action and consent", "Tamper-evident completion and authorized document access"]}><Demo /></Shell>;
}
