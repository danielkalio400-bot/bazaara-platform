import Demo from "../components/Demo";
import Shell from "../components/Shell";
export default function Page() {
  return <Shell product="Video" ecosystem={2} headline="A home for your next long-form story." description="Creator metadata, publishing preparation and livestream planning." gates={["Secure media delivery and unpublished-content access", "Rights review, reporting and moderation", "Broadcast consent, live reliability and replay privacy"]}><Demo /></Shell>;
}
