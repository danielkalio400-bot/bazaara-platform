import type { LegalSlug } from './site';

type Section = { heading: string; paragraphs: string[] };
type Article = { subtitle: string; sections: Section[] };
export const legalContent: Record<LegalSlug, Article> = {
  terms: {
    subtitle: 'General framework for using the Bazaara Drive website and connected mobility services.',
    sections: [
      { heading: '1. Purpose and scope', paragraphs: ['These draft terms describe the intended relationship between users and the entity that will operate Bazaara Drive. The operating legal entity, registered address, service areas and effective date must be confirmed before adoption.', 'The public information website may describe features that are planned, under testing or available only in certain versions or areas. Website descriptions are not a promise that any specific ride will be available.'] },
      { heading: '2. Eligibility and accounts', paragraphs: ['Users should provide accurate registration and contact details and maintain the confidentiality of their credentials. Applicable age, identity and account eligibility requirements must be approved and reflected in the actual app.', 'Account access and verification may be restricted when there are credible security, fraud or safety concerns, subject to applicable law and a fair review process.'] },
      { heading: '3. Booking, fares and payment', paragraphs: ['A ride request becomes subject to any booking confirmation and allocation process implemented in the app. Estimated fares, final charges and available vehicle classes should be shown clearly at the relevant step.', 'Bazaara Wallet is the intended payment integration for Drive. Final terms must identify the licensed payment provider where applicable, the responsibilities of each party, refunds and charge handling.'] },
      { heading: '4. Conduct and safety', paragraphs: ['Users must act lawfully, treat others respectfully and follow relevant pickup and ride verification instructions. A verification code should not be shared outside its intended step.', 'Emergency situations require contacting appropriate local emergency services. App-based support is not a substitute for emergency assistance.'] },
      { heading: '5. Availability, complaints and changes', paragraphs: ['Service availability, support channels, limitations and changes must be accurately disclosed before these terms are published.', 'The final document must contain enforceable complaint channels, legally reviewed liability terms, governing law, notice and dispute-resolution processes.'] },
    ],
  },
  privacy: {
    subtitle: 'Proposed transparency framework for personal data and location information.',
    sections: [
      { heading: '1. Controller and contact details', paragraphs: ['Identify the actual legal entity responsible for processing Drive user information, its address, privacy contact and any required data-protection officer or representative. These details are not yet populated.'] },
      { heading: '2. Categories of information', paragraphs: ['Depending on the deployed services, relevant categories may include account identifiers, contact information, identity and driver verification records, location data, route requests, trip history, payment references, support messages and device diagnostics.', 'Only list data that the final applications actually collect, and distinguish information that is mandatory from information requested with consent.'] },
      { heading: '3. Why information is used', paragraphs: ['Potential purposes include creating accounts, facilitating ride requests, estimating routes, verifying trips, detecting misuse, processing support requests and meeting legal requirements.', 'The final policy must identify the lawful basis for each processing purpose under applicable data-protection rules, including the Nigeria Data Protection Act where applicable.'] },
      { heading: '4. Sharing and processors', paragraphs: ['The approved policy must identify relevant categories of recipients, such as matched riders and drivers, mapping providers, hosting providers, customer support suppliers, payment service providers and authorities where lawfully required.', 'Do not claim end-to-end encryption, data localisation or particular security certifications without supporting implementation evidence.'] },
      { heading: '5. Retention and security', paragraphs: ['Publish actual retention schedules for location logs, identity records, trip records and support tickets. Explain safeguards and breach-response practices only after they are verified.', 'Users should be told whether data is transferred internationally and what protections apply.'] },
      { heading: '6. Your choices and rights', paragraphs: ['Provide reliable routes for applicable access, correction, deletion, objection, withdrawal of consent and complaint requests. A data request process must work before this notice is considered effective.'] },
    ],
  },
  'rider-terms': {
    subtitle: 'The responsibilities and expectations associated with requesting a trip.',
    sections: [
      { heading: '1. Requesting a trip', paragraphs: ['Riders should set an accurate pickup and destination, review the displayed fare and ride option, and confirm only trips they intend to take.', 'Availability, driver assignment, arrival estimates and vehicle category eligibility may vary.'] },
      { heading: '2. At pickup', paragraphs: ['Riders should verify the driver and vehicle against the in-app details, follow the trip PIN workflow and avoid sharing verification codes in advance.', 'The final service terms must reflect the actual permitted waiting period and any applicable charges.'] },
      { heading: '3. During the journey', paragraphs: ['Respect the driver and vehicle. Use available safety and reporting features to raise concerns. Do not ask a driver to break road-safety rules.'] },
      { heading: '4. Payment, cancellations and disputes', paragraphs: ['Trip payments are intended to use Bazaara Wallet. The actual fare schedule, waiting charges, cancellation rules, refund routes and any taxes must be disclosed in the final product.', 'Disputes should be reviewable through accessible support channels without requiring users to publish sensitive trip information.'] },
    ],
  },
  'driver-terms': {
    subtitle: 'A draft outline for drivers and eligible vehicle partners.',
    sections: [
      { heading: '1. Onboarding and eligibility', paragraphs: ['Before approval, applicable licensing, identity, vehicle, insurance and roadworthiness requirements must be verified for each operating territory.', 'Driver access is conditional on completing any lawful eligibility and verification process.'] },
      { heading: '2. Trip requests and fulfilment', paragraphs: ['Drivers should assess a request before accepting and comply with confirmed pickup, passenger safety and trip-verification procedures.', 'Drivers must not falsely report arrival, trip start or completion.'] },
      { heading: '3. Fees, payouts and responsibilities', paragraphs: ['A legally reviewed fee and payout schedule should explain gross fares, platform charges, third-party deductions, settlement timing, chargebacks and dispute handling.', 'No earnings amounts, fee rates or guarantees are adopted by this draft. The actual driver agreement must match the operational payment flows.'] },
      { heading: '4. Safety and conduct', paragraphs: ['Drivers should comply with applicable traffic, vehicle, insurance and passenger-safety rules. Support and incident-reporting procedures must be described accurately.', 'The final agreement needs a fair investigation, appeal and suspension process, plus an accurate statement of employment or independent-contractor status based on local law and the actual relationship.'] },
    ],
  },
  'cancellations-refunds': {
    subtitle: 'Editorial policy review based on recent Drive planning decisions — not binding consumer terms.',
    sections: [
      { heading: '1. Scope of this draft', paragraphs: ['This draft summarises an internal product-policy baseline. It is not effective as public terms, and a formal review must reconcile the planning document, actual app implementation, local consumer law and payment partner arrangements.', 'A booking screen should show the final charge, grace period, reason and refund treatment before any applicable fee becomes payable.'] },
      { heading: '2. Booking and fare security', paragraphs: ['The current planning approach secures 100% of the accepted base fare through Bazaara Wallet: 50% is debited and 50% reserved when the booking is confirmed. Wallet holds, captures and refunds must be reflected accurately in the rider interface.', 'An amount held in Wallet must not be displayed as spent, and a refund initiated must not be described as funds already available.'] },
      { heading: '3. Cancellation / breaking fee', paragraphs: ['The latest explicit product-owner clarification specifies a 20% breaking fee after the pickup PIN has been entered and verified; before pickup-PIN verification, that particular breaking fee must not apply.', 'Separate booking cancellation timing logic and no-show policies exist in earlier working specifications and source changes. Their final interaction, exceptional safety cases, charge triggers and dispute rights require a single approved policy before public launch.'] },
      { heading: '4. Driver cancellation and no-show', paragraphs: ['The October 2026 planning baseline records a driver cancellation adjustment of 20% of the accepted fare, and driver no-show of 30% with a full rider refund. These describe internal driver-side adjustments, not a basis for claiming the service is operational.', 'No charge or penalty may be represented as automatic without the approved evidence, review and applicable consumer, labour or contract protections.'] },
      { heading: '5. Waiting charges', paragraphs: ['The master product planning baseline allows five minutes free from verified arrival and rider notification, followed by ₦100 per billable additional minute with a ₦1,500 maximum at 20 elapsed minutes. Rounding, edge cases, and extra-wallet authorizations must be defined before production.', 'A later app voice prompt or UI label is not itself proof of a legally approved waiting fee.'] },
      { heading: '6. Refunds, reporting and disputes', paragraphs: ['In-app receipts should state what was charged, held, refunded or released. Refund timing must reflect actual payment-provider processing. Users should be able to raise a fee dispute through a functioning in-app channel.', 'No fixed refund deadline or regulator contact is claimed by this editorial draft. The final legal notice must publish the actual operator details and legally required consumer-rights process.'] },
    ],
  },
  community: {
    subtitle: 'Shared expectations for respect, security and responsible mobility.',
    sections: [
      { heading: '1. Respect and non-discrimination', paragraphs: ['Riders and drivers should treat one another with dignity. Harassment, threats, discriminatory conduct and abuse have no place in the Drive experience.'] },
      { heading: '2. Safe trips', paragraphs: ['Follow traffic laws, vehicle safety expectations and required in-app pickup and trip verification processes.', 'Do not pressure anyone to circumvent identity checks, share private account information or disregard safety instructions.'] },
      { heading: '3. Honest use', paragraphs: ['Do not manipulate trip locations, payments, fare information, ratings or complaint processes. Fraud or impersonation concerns should be investigated proportionately.'] },
      { heading: '4. Reporting and review', paragraphs: ['Users should be able to report concerns through available channels. Published enforcement processes must explain fairness, possible restrictions and opportunities to appeal when required.'] },
    ],
  },
  cookies: {
    subtitle: 'A framework for transparent use of website cookies and similar technologies.',
    sections: [
      { heading: '1. Current preview', paragraphs: ['This standalone website package does not deliberately add advertising trackers, analytics pixels or tracking cookies in its own source code.', 'Hosting providers, browsers or later third-party integrations may introduce additional technologies. A production audit is required before publication.'] },
      { heading: '2. Essential technologies', paragraphs: ['If the final deployed site uses cookies needed for session state, security or language preferences, identify their names, purposes, providers and expiry periods.'] },
      { heading: '3. Optional cookies', paragraphs: ['Do not enable optional advertising, analytics or personalisation cookies without reviewing whether consent or another legal basis is required. Provide a working preference mechanism when necessary.'] },
      { heading: '4. Your controls', paragraphs: ['Visitors may use their browser controls to manage stored site data. The published notice must accurately reflect any additional consent controls added to the production site.'] },
    ],
  },
  'data-requests': {
    subtitle: 'Information on future access, correction and deletion request channels.',
    sections: [
      { heading: '1. Rights requests', paragraphs: ['Depending on applicable law, people may be entitled to request access, correction, deletion, restriction or other actions relating to personal information.', 'The published privacy notice must identify the applicable rights and a functioning contact channel.'] },
      { heading: '2. Verification and response', paragraphs: ['The process should securely verify the requester without gathering unnecessary additional data and acknowledge requests within an appropriate period.', 'Response deadlines, exceptions and retention obligations require legal confirmation.'] },
      { heading: '3. Deleting an account', paragraphs: ['Do not advertise a self-service deletion control unless the actual app provides it. Where a request-based method is used, explain how it works and what data must be retained under the law.'] },
      { heading: '4. Appeals and complaints', paragraphs: ['Offer a clear way to raise concerns about unresolved requests and identify relevant regulators after confirming the jurisdiction and operator.'] },
    ],
  },
  accessibility: {
    subtitle: 'An ongoing commitment to more inclusive product experiences.',
    sections: [
      { heading: '1. Design intention', paragraphs: ['The Drive website is being built with semantic navigation, keyboard focus styles, readable contrast and layouts that adapt to different screen sizes.', 'Accessibility is an ongoing process. No independent audit or formal conformance certification is claimed at this stage.'] },
      { heading: '2. Feedback', paragraphs: ['A public accessibility contact should be configured and tested before launch. Users should be able to explain barriers and request reasonable assistance.'] },
      { heading: '3. Known limitations', paragraphs: ['Visual design, third-party content and future product integrations should undergo review against current accessibility criteria before any conformance statement is made.'] },
    ],
  },
};
