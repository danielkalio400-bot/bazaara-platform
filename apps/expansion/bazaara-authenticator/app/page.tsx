import Demo from "../components/Demo";
import Shell from "../components/Shell";
export default function Page() {
  return <Shell product="Authenticator" ecosystem={3} headline="Account security, under your control." description="Device protection and enrollment planning without storing secrets." gates={["Independent cryptography and device-keystore review", "Offline TOTP, recovery and lost-device tests", "Secure migration, revocation and accessibility"]}><Demo /></Shell>;
}
