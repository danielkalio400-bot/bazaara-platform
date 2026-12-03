import Demo from "../components/Demo";
import Shell from "../components/Shell";
export default function Page() {
  return <Shell product="Events" ecosystem={1} headline="Discover gatherings. Plan with confidence." description="Organizer drafts, discovery and admission planning." gates={["Trusted Wallet payment reconciliation", "Organizer and attendee privacy", "Cancellation and refund resolution"]}><Demo /></Shell>;
}
