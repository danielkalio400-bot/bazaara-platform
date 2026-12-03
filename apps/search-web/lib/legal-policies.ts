export type LegalPolicyGroup =
  | 'AI & Technology'
  | 'Commerce & Payments'
  | 'Platform & Legal';

export interface LegalPolicySection {
  id: string;
  title: string;
  paragraphs: string[];
}

export interface LegalPolicy {
  number: number;
  slug: string;
  title: string;
  summary: string;
  group: LegalPolicyGroup;
  sections: LegalPolicySection[];
}

export const legalPolicyGroups: LegalPolicyGroup[] = [
  'AI & Technology',
  'Commerce & Payments',
  'Platform & Legal',
];

export const legalSuiteMetadata = {
  source: 'Bazaara Legal Policy Suite',
  status: 'Draft for legal review',
  legalEntity: null,
  registeredAddress: null,
  effectiveDate: null,
  lastUpdated: null,
  legalContact: null,
  supportContact: null,
  placeholders: {
    legalEntity: '[Bazaara Technologies Ltd.]',
    registeredAddress: '[Registered Address]',
    effectiveDate: '[Date]',
    lastUpdated: '[Date]',
    legalContact: 'legal@[bazaara-domain]',
    supportContact: 'support@[bazaara-domain]',
  },
  notice:
    'This document is a product/legal drafting template, not jurisdiction-specific legal advice. Replace all bracketed placeholders and obtain qualified legal review before publication, especially for payments, minors, consumer protection, privacy, advertising, marketplace activity, and dispute resolution.',
  missingPrimaryDocuments: ['Terms of Service', 'Privacy Policy', 'Cookie Policy'],
} as const;

export const legalSuiteDescription =
  'Comprehensive platform terms, commerce rules, payment terms, developer policies, advertising standards, refund rules, and account enforcement framework.';

export const legalSuiteIntroduction = [
  'These policies are designed as a modular legal framework for the Bazaara ecosystem. The general Bazaara Terms of Service and Privacy Policy should remain the primary platform-wide documents. The policies in this suite supplement those general terms for specific services, features, and regulated activities.',
  'If a service-specific policy conflicts with a general term on the same subject, the more specific service policy should ordinarily govern that service, subject to applicable law and any mandatory consumer rights.',
];

// Wording and clause numbers are retained from the supplied draft policy suite.
export const legalPolicies: LegalPolicy[] = [
  {
    number: 1,
    slug: 'ai-terms',
    title: 'Bazaara AI Terms of Use',
    summary: 'AI features, user inputs, generated output, safeguards, and service limits.',
    group: 'AI & Technology',
    sections: [
      {
        id: '1.1',
        title: 'Scope',
        paragraphs: [
          'These Bazaara AI Terms govern your use of artificial-intelligence features provided through Bazaara, including conversational assistants, search assistants, summarization tools, image tools, writing tools, coding tools, recommendation systems, translation tools, research tools, automated agents, productivity assistants, and related AI-powered functionality. These AI Terms supplement the general Bazaara Terms of Service. If there is a conflict between these AI Terms and the general Terms concerning an AI feature, these AI Terms apply to that feature.',
        ],
      },
      {
        id: '1.2',
        title: 'Nature of AI Services',
        paragraphs: [
          'Bazaara AI generates responses using automated systems. AI-generated output may include text, images, recommendations, classifications, translations, summaries, software code, calculations, or other generated material. Artificial intelligence can make mistakes. Outputs may occasionally be inaccurate, incomplete, outdated, offensive, misleading, or inappropriate for a particular purpose. You are responsible for evaluating AI outputs before relying on them.',
        ],
      },
      {
        id: '1.3',
        title: 'High-Impact Decisions',
        paragraphs: [
          'Bazaara AI should not be treated as the sole decision-maker for significant decisions involving healthcare, medicine, legal rights, financial services, credit, employment, housing, education admissions, insurance, public benefits, law enforcement, or other high-impact matters. Where Bazaara provides AI features intended for professional environments, additional professional or enterprise terms may apply.',
        ],
      },
      {
        id: '1.4',
        title: 'Medical Information',
        paragraphs: [
          'AI-generated health information is informational unless Bazaara expressly states that a particular service is a regulated healthcare service. It does not automatically constitute diagnosis, treatment, or medical advice. Users should consult qualified healthcare professionals regarding significant medical concerns.',
        ],
      },
      {
        id: '1.5',
        title: 'Legal and Financial Information',
        paragraphs: [
          'AI responses concerning legal or financial matters are informational and should not automatically be treated as professional legal, investment, tax, accounting, or financial advice. Users are responsible for seeking qualified professional assistance where appropriate.',
        ],
      },
      {
        id: '1.6',
        title: 'User Inputs',
        paragraphs: [
          "You may provide prompts, documents, images, audio, data, code, and other materials to Bazaara AI. You represent that you have the necessary rights or authorization to submit such material. You must not knowingly upload material that unlawfully violates another person's rights.",
        ],
      },
      {
        id: '1.7',
        title: 'Ownership of Inputs',
        paragraphs: [
          'As between you and Bazaara, you retain ownership of content that you owned before submitting it to Bazaara AI. Submitting content does not automatically transfer ownership to Bazaara.',
        ],
      },
      {
        id: '1.8',
        title: 'AI Outputs',
        paragraphs: [
          'Subject to applicable law and third-party rights, Bazaara does not claim ownership over AI output generated specifically for you unless otherwise stated for a particular product. Because AI systems can produce similar responses for different users, Bazaara cannot guarantee that output will be unique. Another user may receive identical or similar output.',
        ],
      },
      {
        id: '1.9',
        title: 'Intellectual Property',
        paragraphs: [
          'You are responsible for ensuring that your use of generated output complies with copyright, trademark, publicity, privacy, and other applicable rights. Bazaara does not guarantee that every generated output can be copyrighted, trademarked, patented, or exclusively owned.',
        ],
      },
      {
        id: '1.10',
        title: 'Prohibited AI Uses',
        paragraphs: [
          'Users may not use Bazaara AI to facilitate serious illegal activity, fraud, impersonation, malicious software activity, exploitation, unauthorized access, abuse, harassment, violations of privacy, intellectual-property infringement, or other conduct prohibited by Bazaara policies. Bazaara may implement technical safeguards designed to prevent misuse. Attempting to intentionally defeat those safeguards may result in restrictions.',
        ],
      },
      {
        id: '1.11',
        title: 'Automated Actions',
        paragraphs: [
          'Certain Bazaara AI services may be capable of taking actions on behalf of users. For example, an AI agent may prepare documents, interact with applications, organize information, schedule actions, or initiate transactions. Bazaara may require confirmation before carrying out significant actions. Users remain responsible for reviewing important actions before authorizing them.',
        ],
      },
      {
        id: '1.12',
        title: 'AI Memory and Personalization',
        paragraphs: [
          'Certain AI features may remember preferences or information to personalize future experiences. Where available, users will receive controls relating to AI memory and personalization. Handling of personal data is governed by the Bazaara Privacy Policy.',
        ],
      },
      {
        id: '1.13',
        title: 'AI Training and Service Improvement',
        paragraphs: [
          "Whether user content is used to improve Bazaara AI systems will depend on the product, user's privacy settings, contractual arrangement, and applicable law. Business and enterprise services may have different data-use conditions. Bazaara will describe applicable data practices in its Privacy Policy and relevant product documentation.",
        ],
      },
      {
        id: '1.14',
        title: 'Third-Party AI Models',
        paragraphs: [
          'Some Bazaara services may integrate AI technology from external providers. Where third-party technology is involved, additional terms may apply.',
        ],
      },
      {
        id: '1.15',
        title: 'Availability',
        paragraphs: [
          'AI features may change over time. Models may be replaced, improved, restricted, or discontinued. Bazaara does not guarantee that a particular model or capability will remain permanently available.',
        ],
      },
      {
        id: '1.16',
        title: 'Usage Limits',
        paragraphs: [
          'Bazaara may impose rate limits, message limits, computing limits, storage limits, model-access restrictions, or other usage restrictions. Limits may vary between Free, Premium, Business, Developer, and Enterprise plans.',
        ],
      },
      {
        id: '1.17',
        title: 'AI Disclaimer',
        paragraphs: [
          'AI outputs are provided subject to applicable law and the general Bazaara Terms. Bazaara does not guarantee that AI outputs will always be correct or appropriate for every situation.',
        ],
      },
    ],
  },
  {
    number: 2,
    slug: 'marketplace-terms',
    title: 'Bazaara Marketplace Terms',
    summary: 'Marketplace accounts, listings, orders, delivery, protection, and disputes.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '2.1',
        title: 'Purpose',
        paragraphs: [
          'Bazaara Marketplace enables buyers and sellers to discover, offer, purchase, and sell eligible goods and services. Unless expressly stated otherwise, Bazaara operates as a marketplace intermediary and is not automatically the seller of every item listed.',
        ],
      },
      {
        id: '2.2',
        title: 'Marketplace Accounts',
        paragraphs: [
          'Users may be required to maintain a Bazaara account to buy or sell. Additional identity verification may be required for sellers, high-value transactions, regulated categories, suspicious activity, or payment services.',
        ],
      },
      {
        id: '2.3',
        title: 'Relationship Between Buyers and Sellers',
        paragraphs: [
          'When an independent seller lists a product, the sales contract generally exists between the buyer and the seller. The seller is responsible for fulfilling the order according to the listing and applicable law. Bazaara may provide payment processing, buyer protection, shipping support, dispute resolution, fraud prevention, and other marketplace services.',
        ],
      },
      {
        id: '2.4',
        title: 'Product Listings',
        paragraphs: [
          'Listings must accurately describe the product or service being offered. Sellers must not intentionally misrepresent the condition, authenticity, availability, origin, dimensions, specifications, warranty, price, or other material characteristics of an item.',
        ],
      },
      {
        id: '2.5',
        title: 'Pricing',
        paragraphs: [
          'Sellers are generally responsible for determining their prices unless Bazaara directly sells the item. Any mandatory fees known before purchase should be displayed before checkout where required by law.',
        ],
      },
      {
        id: '2.6',
        title: 'Orders',
        paragraphs: [
          'An order may not become final until payment is confirmed and the seller accepts or begins fulfilling it. Bazaara may cancel orders involving technical errors, suspected fraud, prohibited products, payment failures, inventory errors, or legal requirements.',
        ],
      },
      {
        id: '2.7',
        title: 'Payments',
        paragraphs: [
          'Marketplace transactions may be processed through Bazaara Pay or approved third-party payment providers. Bazaara may temporarily hold payments to protect buyers and sellers from fraud or disputes.',
        ],
      },
      {
        id: '2.8',
        title: 'Shipping and Delivery',
        paragraphs: [
          'Sellers must meet disclosed processing and delivery commitments. Buyers must provide accurate delivery information. Delivery estimates are estimates unless specifically guaranteed.',
        ],
      },
      {
        id: '2.9',
        title: 'Local Pickup',
        paragraphs: [
          'Where local pickup is supported, buyers and sellers are responsible for following Bazaara safety guidance. Bazaara may provide confirmation codes or other mechanisms to document completion of a pickup transaction.',
        ],
      },
      {
        id: '2.10',
        title: 'Buyer Protection',
        paragraphs: [
          'Eligible transactions may be protected under a Bazaara Buyer Protection Program. Coverage may apply when an item is not received, materially different from its description, damaged before delivery, counterfeit, or otherwise covered by the applicable protection rules. Bazaara may require supporting evidence before approving a claim.',
        ],
      },
      {
        id: '2.11',
        title: 'Seller Protection',
        paragraphs: [
          'Eligible sellers may receive protection against certain fraudulent claims, unauthorized payment disputes, or other covered losses. Seller Protection may require proof of shipment, tracking, fulfillment, or delivery.',
        ],
      },
      {
        id: '2.12',
        title: 'Returns',
        paragraphs: [
          "Return eligibility depends on the seller's stated return policy, the nature of the item, Bazaara's Buyer Protection rules, and applicable consumer law. Some products may be excluded from ordinary returns where legally permitted.",
        ],
      },
      {
        id: '2.13',
        title: 'Counterfeit Goods',
        paragraphs: [
          'Counterfeit products are prohibited. Bazaara may remove suspected counterfeit listings and request evidence of authenticity. Repeated or serious violations may result in permanent selling restrictions.',
        ],
      },
      {
        id: '2.14',
        title: 'Prohibited Products',
        paragraphs: [
          'Sellers may not offer goods or services prohibited by applicable law or Bazaara policy. Bazaara may maintain a separate Prohibited and Restricted Products Policy.',
        ],
      },
      {
        id: '2.15',
        title: 'Taxes',
        paragraphs: [
          'Sellers are responsible for understanding taxes applicable to their activities. Where legally required, Bazaara may calculate, collect, remit, report, or withhold certain taxes.',
        ],
      },
      {
        id: '2.16',
        title: 'Disputes',
        paragraphs: [
          'Buyers and sellers should first attempt to resolve ordinary disputes through the Bazaara resolution system where available. Bazaara may review messages, transaction records, tracking information, product listings, photographs, payment records, and other evidence relevant to a dispute.',
        ],
      },
      {
        id: '2.17',
        title: 'Marketplace Enforcement',
        paragraphs: [
          'Bazaara may remove listings, restrict sales, place funds on hold, require verification, cancel orders, suspend accounts, or terminate marketplace access to protect users or enforce these Terms.',
        ],
      },
    ],
  },
  {
    number: 3,
    slug: 'business-terms',
    title: 'Bazaara Business Terms',
    summary: 'Business accounts, customer data, team access, integrations, and subscriptions.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '3.1',
        title: 'Business Services',
        paragraphs: [
          'Bazaara Business may provide tools for businesses, entrepreneurs, creators, merchants, organizations, and professionals. Services may include business profiles, CRM, advertising, customer communications, invoicing, inventory, analytics, appointment management, payment tools, customer support, employee-management features, procurement, accounting integrations, AI tools, developer tools, and related services.',
        ],
      },
      {
        id: '3.2',
        title: 'Authority',
        paragraphs: [
          'If you create or manage a Bazaara Business account on behalf of an organization, you represent that you have authority to accept these Terms on behalf of that organization.',
        ],
      },
      {
        id: '3.3',
        title: 'Accurate Business Information',
        paragraphs: [
          'Businesses must provide accurate and current information. Bazaara may request verification documents. This can include registration documents, tax information, identification, business addresses, beneficial-owner information, or other verification materials where legally required.',
        ],
      },
      {
        id: '3.4',
        title: 'Business Profiles',
        paragraphs: [
          'Businesses are responsible for content published on their profiles. Descriptions, prices, opening hours, contact information, products, services, and other public details should be accurate.',
        ],
      },
      {
        id: '3.5',
        title: 'Customer Data',
        paragraphs: [
          'Businesses using Bazaara to manage customer information must comply with applicable privacy and data-protection laws. Businesses must not use customer data for unauthorized purposes.',
        ],
      },
      {
        id: '3.6',
        title: 'Business Communications',
        paragraphs: [
          'Businesses must not send unlawful spam or deceptive messages through Bazaara. Marketing communications may require user consent depending on applicable law.',
        ],
      },
      {
        id: '3.7',
        title: 'Employees and Team Members',
        paragraphs: [
          'Business administrators may invite employees or contractors to access a business account. The business is responsible for managing permissions appropriately. Administrators should remove access when a person no longer requires it.',
        ],
      },
      {
        id: '3.8',
        title: 'Business Integrations',
        paragraphs: [
          'Businesses may connect external services to Bazaara. The business is responsible for understanding the permissions granted to those services.',
        ],
      },
      {
        id: '3.9',
        title: 'Business Subscriptions',
        paragraphs: [
          'Some business features may require paid subscriptions. Plan pricing, usage limits, billing intervals, and included functionality will be presented before purchase.',
        ],
      },
      {
        id: '3.10',
        title: 'Business Records',
        paragraphs: [
          'Bazaara may provide tools for generating business records. Businesses remain responsible for maintaining records required under applicable law.',
        ],
      },
      {
        id: '3.11',
        title: 'Tax and Accounting',
        paragraphs: [
          "Bazaara software may assist with calculations, invoices, and accounting workflows. Unless expressly stated otherwise, Bazaara does not act as the business's accountant or tax adviser.",
        ],
      },
      {
        id: '3.12',
        title: 'Business Suspension',
        paragraphs: [
          'Bazaara may restrict business accounts involving fraud, deceptive practices, unlawful sales, repeated consumer complaints, misuse of customer information, payment abuse, or other serious policy violations.',
        ],
      },
    ],
  },
  {
    number: 4,
    slug: 'pay-terms',
    title: 'Bazaara Pay Terms',
    summary: 'Payment eligibility, verification, fees, holds, balances, and transaction disputes.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '4.1',
        title: 'Scope',
        paragraphs: [
          'Bazaara Pay enables eligible users and businesses to make, receive, manage, or facilitate payments through Bazaara. Depending on the region, Bazaara Pay may be provided directly by Bazaara or through licensed payment institutions, banks, card networks, mobile-money providers, or other partners.',
        ],
      },
      {
        id: '4.2',
        title: 'Eligibility',
        paragraphs: [
          'Users may be required to meet minimum age requirements and complete identity verification before accessing payment features. Certain services may only be available to verified adults or registered businesses.',
        ],
      },
      {
        id: '4.3',
        title: 'Identity Verification',
        paragraphs: [
          'To comply with financial regulations, Bazaara or its payment partners may request information such as legal name, date of birth, identification documents, business registration information, address, bank details, or tax information. Payment functionality may be limited until verification is completed.',
        ],
      },
      {
        id: '4.4',
        title: 'Payment Methods',
        paragraphs: [
          'Supported payment methods may include payment cards, bank transfers, mobile money, wallets, account balances, or other approved methods. Availability varies by location.',
        ],
      },
      {
        id: '4.5',
        title: 'Authorization',
        paragraphs: [
          'When you initiate a transaction, you authorize Bazaara and relevant payment providers to process the payment.',
        ],
      },
      {
        id: '4.6',
        title: 'Payment Holds',
        paragraphs: [
          'Bazaara may temporarily delay or hold funds where reasonably necessary due to fraud risk, chargebacks, disputes, identity verification, unusual transaction activity, legal requirements, or marketplace protection.',
        ],
      },
      {
        id: '4.7',
        title: 'Fees',
        paragraphs: [
          'Applicable fees will be disclosed where required before completing a transaction. Fees may vary based on transaction type, business plan, payment method, currency, or country.',
        ],
      },
      {
        id: '4.8',
        title: 'Currency Conversion',
        paragraphs: [
          'Where currency conversion is provided, the exchange rate and applicable fees may be shown before confirmation. Exchange rates may change.',
        ],
      },
      {
        id: '4.9',
        title: 'Failed Payments',
        paragraphs: [
          'Payments may fail because of insufficient funds, issuer rejection, incorrect payment information, technical problems, fraud screening, regulatory restrictions, or other reasons. Bazaara may retry certain authorized subscription payments where permitted.',
        ],
      },
      {
        id: '4.10',
        title: 'Unauthorized Transactions',
        paragraphs: [
          'Users should report suspected unauthorized transactions promptly. Bazaara may investigate reported transactions and may temporarily restrict the account while investigating.',
        ],
      },
      {
        id: '4.11',
        title: 'Chargebacks',
        paragraphs: [
          'A chargeback occurs when a cardholder disputes a card transaction through their financial institution. Sellers may be required to provide transaction evidence. Funds relating to a disputed transaction may be temporarily held or recovered.',
        ],
      },
      {
        id: '4.12',
        title: 'Account Balances',
        paragraphs: [
          'If Bazaara offers stored balances, additional e-money or wallet terms may apply depending on jurisdiction. Unless legally structured as a deposit account, a Bazaara balance should not be described as a bank deposit.',
        ],
      },
      {
        id: '4.13',
        title: 'Withdrawals',
        paragraphs: [
          'Eligible users may withdraw available balances using supported methods. Withdrawal times may vary.',
        ],
      },
      {
        id: '4.14',
        title: 'Restricted Activity',
        paragraphs: [
          'Bazaara Pay must not be used for money laundering, fraud, terrorist financing, illegal trade, sanctions evasion, unauthorized financial services, or other prohibited financial activity.',
        ],
      },
      {
        id: '4.15',
        title: 'Transaction Monitoring',
        paragraphs: [
          'Transactions may be reviewed using fraud-prevention and compliance systems. Bazaara may delay, reject, reverse, or report transactions when required or permitted by applicable law.',
        ],
      },
      {
        id: '4.16',
        title: 'Payment Account Closure',
        paragraphs: [
          'Payment features may be closed separately from a general Bazaara account where required for financial or compliance reasons. Certain transaction records may remain stored after closure as required by law.',
        ],
      },
    ],
  },
  {
    number: 5,
    slug: 'developer-api-terms',
    title: 'Bazaara Developer and API Terms',
    summary: 'API access, credentials, permissions, data security, limits, and developer fees.',
    group: 'AI & Technology',
    sections: [
      {
        id: '5.1',
        title: 'Developer Platform',
        paragraphs: [
          'The Bazaara Developer Platform may provide APIs, software development kits, authentication services, artificial-intelligence APIs, commerce APIs, payment interfaces, developer tools, documentation, test environments, cloud services, and other technologies.',
        ],
      },
      {
        id: '5.2',
        title: 'Developer Account',
        paragraphs: [
          'Developers may be required to register applications and provide accurate information. Bazaara may review applications before allowing access to sensitive APIs.',
        ],
      },
      {
        id: '5.3',
        title: 'API Credentials',
        paragraphs: [
          'API keys, client secrets, access tokens, certificates, and other credentials must be protected. Developers must not expose secret credentials publicly.',
        ],
      },
      {
        id: '5.4',
        title: 'Authorized Access',
        paragraphs: [
          'Applications may only access user information for which the user has granted appropriate permission. Developers must not attempt to obtain additional user information through undocumented or unauthorized methods.',
        ],
      },
      {
        id: '5.5',
        title: 'Permission Minimization',
        paragraphs: [
          'Applications should request only permissions reasonably necessary for their functionality.',
        ],
      },
      {
        id: '5.6',
        title: 'User Consent',
        paragraphs: [
          'Where API access involves user information, applications must clearly communicate what data they request and why.',
        ],
      },
      {
        id: '5.7',
        title: 'Data Use',
        paragraphs: [
          'Developer data must only be used for legitimate purposes consistent with user expectations, permissions, Bazaara policies, and applicable law. Developers must not sell Bazaara user data where prohibited.',
        ],
      },
      {
        id: '5.8',
        title: 'Data Security',
        paragraphs: [
          'Developers must implement appropriate technical and organizational safeguards. Security incidents affecting Bazaara data should be reported promptly.',
        ],
      },
      {
        id: '5.9',
        title: 'API Rate Limits',
        paragraphs: [
          'Bazaara may impose rate limits or quotas. Developers may not intentionally bypass technical limits by creating multiple accounts, rotating credentials, or using other circumvention methods.',
        ],
      },
      {
        id: '5.10',
        title: 'API Changes',
        paragraphs: [
          'Bazaara may update APIs. Where reasonable, Bazaara may provide migration periods for significant changes. Beta APIs may change without long transition periods.',
        ],
      },
      {
        id: '5.11',
        title: 'Automated Abuse',
        paragraphs: [
          'Developers must not use APIs for spam, credential theft, unauthorized scraping, malware, denial-of-service attacks, fraud, account manipulation, or other abusive activity.',
        ],
      },
      {
        id: '5.12',
        title: 'Branding',
        paragraphs: [
          'Use of Bazaara trademarks, logos, names, or badges must follow Bazaara Brand Guidelines.',
        ],
      },
      {
        id: '5.13',
        title: 'Application Review',
        paragraphs: [
          'Bazaara may review applications for privacy, security, compliance, and user experience. Approval does not constitute endorsement.',
        ],
      },
      {
        id: '5.14',
        title: 'Developer Fees',
        paragraphs: [
          'Certain APIs may be billed based on requests, tokens, computing usage, storage, transactions, bandwidth, or other metered usage. Pricing may vary by plan.',
        ],
      },
      {
        id: '5.15',
        title: 'Suspension',
        paragraphs: [
          'Bazaara may revoke developer access when an application poses security, privacy, legal, financial, or platform-integrity risks.',
        ],
      },
      {
        id: '5.16',
        title: 'Open Source',
        paragraphs: [
          'Certain Bazaara software may be provided under open-source licenses. Where an open-source license applies, its terms govern that software.',
        ],
      },
    ],
  },
  {
    number: 6,
    slug: 'advertising-terms',
    title: 'Bazaara Advertising Terms and Policy',
    summary: 'Advertising standards, restricted categories, targeting, review, and billing.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '6.1',
        title: 'Advertising Platform',
        paragraphs: [
          'Bazaara may allow advertisers to purchase advertisements, promoted listings, sponsored recommendations, search placements, business promotions, and other advertising products.',
        ],
      },
      {
        id: '6.2',
        title: 'Advertiser Responsibility',
        paragraphs: [
          "Advertisers are responsible for ensuring their advertisements comply with applicable law. Advertising approval by Bazaara does not remove the advertiser's legal responsibility.",
        ],
      },
      {
        id: '6.3',
        title: 'Truthfulness',
        paragraphs: [
          'Advertisements must not intentionally contain false, misleading, deceptive, or materially incomplete claims.',
        ],
      },
      {
        id: '6.4',
        title: 'Advertiser Identity',
        paragraphs: [
          'Bazaara may require identity or business verification before allowing certain advertisements.',
        ],
      },
      {
        id: '6.5',
        title: 'Restricted Categories',
        paragraphs: [
          'Certain industries may require additional review. Bazaara may prohibit or restrict advertisements involving regulated financial products, medical products, gambling, political advertising, alcohol, age-restricted goods, weapons, or other sensitive categories. Regional rules may differ.',
        ],
      },
      {
        id: '6.6',
        title: 'Advertising to Minors',
        paragraphs: [
          "Bazaara may apply stronger restrictions to advertisements shown to younger users. Advertisers must not exploit minors' vulnerability or lack of experience.",
        ],
      },
      {
        id: '6.7',
        title: 'Sensitive Targeting',
        paragraphs: [
          'Advertisers may not target users based on sensitive categories where prohibited by Bazaara policy or applicable law.',
        ],
      },
      {
        id: '6.8',
        title: 'Sponsored Content Identification',
        paragraphs: [
          'Paid advertisements should be clearly distinguishable from ordinary content through labels such as "Sponsored", "Ad", or equivalent wording.',
        ],
      },
      {
        id: '6.9',
        title: 'Landing Pages',
        paragraphs: [
          'Landing pages connected to advertisements must function properly and accurately reflect the advertisement.',
        ],
      },
      {
        id: '6.10',
        title: 'Malware and Deceptive Destinations',
        paragraphs: [
          'Ads may not direct users to malicious software, phishing pages, fraudulent websites, deceptive subscriptions, or other harmful destinations.',
        ],
      },
      {
        id: '6.11',
        title: 'Ad Review',
        paragraphs: [
          'Bazaara may use automated and human review systems. Approval may be revoked if an advertisement later violates policy.',
        ],
      },
      {
        id: '6.12',
        title: 'Ad Accounts',
        paragraphs: [
          'Repeated or severe violations may lead to advertisement rejection, spending restrictions, account suspension, or termination.',
        ],
      },
      {
        id: '6.13',
        title: 'Billing',
        paragraphs: [
          'Advertisers may be charged based on impressions, clicks, actions, conversions, fixed placements, auctions, or another disclosed pricing model.',
        ],
      },
      {
        id: '6.14',
        title: 'Invalid Activity',
        paragraphs: [
          'Bazaara may exclude fraudulent clicks, artificial impressions, bot activity, or other invalid advertising traffic from billing or reporting where detected.',
        ],
      },
      {
        id: '6.15',
        title: 'Performance',
        paragraphs: [
          'Bazaara does not guarantee specific advertising results unless expressly stated in a written agreement.',
        ],
      },
    ],
  },
  {
    number: 7,
    slug: 'seller-policy',
    title: 'Bazaara Seller Policy',
    summary: 'Seller standards, authentic listings, fulfillment, customer service, and enforcement.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '7.1',
        title: 'Seller Standards',
        paragraphs: ['Sellers must act honestly and fulfill orders professionally.'],
      },
      {
        id: '7.2',
        title: 'Accurate Listings',
        paragraphs: [
          'Sellers must provide accurate titles, descriptions, photographs, specifications, product condition, prices, delivery expectations, and return information.',
        ],
      },
      {
        id: '7.3',
        title: 'Product Availability',
        paragraphs: [
          'Sellers should not knowingly advertise products they cannot reasonably provide.',
        ],
      },
      {
        id: '7.4',
        title: 'Authenticity',
        paragraphs: [
          'Sellers are responsible for ensuring that branded products are authentic. Bazaara may require invoices, certificates, supplier information, serial numbers, or other evidence.',
        ],
      },
      {
        id: '7.5',
        title: 'Intellectual Property',
        paragraphs: [
          "Sellers must not unlawfully use another person's photographs, trademarks, product designs, or copyrighted material.",
        ],
      },
      {
        id: '7.6',
        title: 'Product Safety',
        paragraphs: [
          'Products must comply with applicable safety requirements. Bazaara may remove products subject to safety recalls or credible safety warnings.',
        ],
      },
      {
        id: '7.7',
        title: 'Prohibited Goods',
        paragraphs: [
          "Sellers must not list products prohibited by law or Bazaara's Prohibited Products Policy.",
        ],
      },
      {
        id: '7.8',
        title: 'Order Fulfillment',
        paragraphs: ['Sellers must process valid orders within the time stated in their listings.'],
      },
      {
        id: '7.9',
        title: 'Tracking',
        paragraphs: [
          'Where shipping is used, sellers may be required to provide valid tracking information.',
        ],
      },
      {
        id: '7.10',
        title: 'Cancellations',
        paragraphs: ['Excessive seller cancellations may negatively affect seller status.'],
      },
      {
        id: '7.11',
        title: 'Customer Service',
        paragraphs: [
          'Sellers should respond to legitimate customer inquiries and disputes within a reasonable period.',
        ],
      },
      {
        id: '7.12',
        title: 'Reviews',
        paragraphs: [
          'Sellers may encourage genuine reviews but may not purchase, fabricate, manipulate, threaten users over, or condition refunds on reviews.',
        ],
      },
      {
        id: '7.13',
        title: 'Off-Platform Transactions',
        paragraphs: [
          'Bazaara may restrict attempts to move transactions outside the platform when the primary purpose is to avoid fees, buyer protection, fraud controls, or other Bazaara safeguards.',
        ],
      },
      {
        id: '7.14',
        title: 'Seller Performance',
        paragraphs: [
          'Bazaara may evaluate seller performance using factors such as order completion, delivery reliability, customer complaints, disputes, returns, product authenticity, and policy compliance.',
        ],
      },
      {
        id: '7.15',
        title: 'Seller Levels',
        paragraphs: [
          'Bazaara may introduce seller statuses, verification badges, or performance levels. Eligibility criteria may change.',
        ],
      },
      {
        id: '7.16',
        title: 'Seller Funds',
        paragraphs: [
          'Seller proceeds may be delayed when necessary to address disputes, fraud concerns, chargebacks, identity verification, or legal requirements.',
        ],
      },
      {
        id: '7.17',
        title: 'Enforcement',
        paragraphs: [
          'Seller violations may result in listing removal, warnings, reduced visibility, payment holds, feature restrictions, temporary suspension, or permanent termination.',
        ],
      },
    ],
  },
  {
    number: 8,
    slug: 'refund-return-cancellation',
    title: 'Bazaara Refund, Return and Cancellation Policy',
    summary: 'Returns, refunds, cancellations, digital products, and mandatory consumer rights.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '8.1',
        title: 'General Principle',
        paragraphs: [
          'Bazaara seeks to provide fair and transparent refund processes while respecting applicable consumer laws. This policy does not limit mandatory rights available under applicable law.',
        ],
      },
      {
        id: '8.2',
        title: 'Marketplace Purchases',
        paragraphs: [
          "For marketplace purchases from independent sellers, the seller's return policy may apply unless Bazaara Buyer Protection or applicable consumer law provides stronger protection.",
        ],
      },
      {
        id: '8.3',
        title: 'Incorrect Items',
        paragraphs: [
          'If a buyer receives an item materially different from the listing, the buyer may be eligible for a refund, replacement, or other remedy.',
        ],
      },
      {
        id: '8.4',
        title: 'Damaged Items',
        paragraphs: [
          'Buyers should report items that arrive damaged within the applicable claim period. Photographs or other evidence may be requested.',
        ],
      },
      {
        id: '8.5',
        title: 'Items Not Received',
        paragraphs: [
          'If tracking or other evidence does not confirm delivery, the buyer may qualify for a refund under Buyer Protection.',
        ],
      },
      {
        id: '8.6',
        title: 'Counterfeit Products',
        paragraphs: [
          'Confirmed counterfeit products may qualify for refunds and seller enforcement.',
        ],
      },
      {
        id: '8.7',
        title: 'Change-of-Mind Returns',
        paragraphs: [
          "Eligibility for change-of-mind returns depends on the seller's policy and applicable law.",
        ],
      },
      {
        id: '8.8',
        title: 'Non-Returnable Items',
        paragraphs: [
          'Certain categories may be non-returnable where legally permitted, including some personalized goods, perishable goods, sealed hygiene-sensitive products after opening, consumed digital content, or services already fully performed. Specific exclusions should be disclosed before purchase.',
        ],
      },
      {
        id: '8.9',
        title: 'Digital Products',
        paragraphs: [
          'Digital content may have different refund rules. Where legally permitted, refund eligibility may decrease after the digital content has been substantially accessed, downloaded, consumed, or used.',
        ],
      },
      {
        id: '8.10',
        title: 'Bazaara Subscriptions',
        paragraphs: [
          'Users may cancel eligible recurring subscriptions before their next billing date. Cancellation usually stops future billing. It does not necessarily create a refund for an already completed billing period unless required by law or stated otherwise.',
        ],
      },
      {
        id: '8.11',
        title: 'Duplicate Charges',
        paragraphs: ['Verified duplicate charges should normally be refunded.'],
      },
      {
        id: '8.12',
        title: 'Unauthorized Payments',
        paragraphs: [
          'Suspected unauthorized payments should be reported promptly. Bazaara may investigate before issuing a refund.',
        ],
      },
      {
        id: '8.13',
        title: 'Refund Method',
        paragraphs: [
          'Approved refunds are generally returned to the original payment method where technically possible.',
        ],
      },
      {
        id: '8.14',
        title: 'Refund Timing',
        paragraphs: [
          "Processing times depend on the payment method and financial institution. Bazaara may confirm that a refund has been issued even though the user's bank requires additional time to display it.",
        ],
      },
      {
        id: '8.15',
        title: 'Shipping Costs',
        paragraphs: [
          'Responsibility for return shipping may depend on the reason for return. For example, a seller may be responsible where the seller sent the wrong item. A buyer may be responsible for ordinary change-of-mind returns where permitted.',
        ],
      },
      {
        id: '8.16',
        title: 'Abuse of Refund Systems',
        paragraphs: [
          'Bazaara may restrict refund privileges where there is credible evidence of repeated fraudulent claims, false evidence, return manipulation, or other abuse. Legitimate consumer rights remain unaffected.',
        ],
      },
    ],
  },
  {
    number: 9,
    slug: 'account-enforcement-appeals',
    title: 'Bazaara Account Enforcement and Appeals Policy',
    summary: 'Account restrictions, notices, appeals, reviews, and enforcement records.',
    group: 'Platform & Legal',
    sections: [
      {
        id: '9.1',
        title: 'Purpose',
        paragraphs: [
          'Bazaara may enforce its rules to protect users, businesses, infrastructure, and the integrity of the ecosystem. Enforcement should be proportionate to the seriousness and context of a violation.',
        ],
      },
      {
        id: '9.2',
        title: 'Types of Enforcement',
        paragraphs: [
          'Depending on the circumstances, Bazaara may issue educational notices, warnings, remove content, reduce content distribution, restrict individual features, limit transactions, temporarily suspend accounts, permanently disable accounts, terminate developer access, suspend seller privileges, or take other proportionate action.',
        ],
      },
      {
        id: '9.3',
        title: 'Serious Violations',
        paragraphs: [
          'Some violations may result in immediate suspension without prior warning. Examples may include credible threats to user safety, significant fraud, large-scale scams, severe security abuse, malicious software, exploitation, deliberate payment abuse, serious illegal activity, or attempts to compromise Bazaara infrastructure.',
        ],
      },
      {
        id: '9.4',
        title: 'Repeated Violations',
        paragraphs: ['Repeated lower-level violations may result in stronger action over time.'],
      },
      {
        id: '9.5',
        title: 'Automated Detection',
        paragraphs: [
          'Bazaara may use automated systems to detect suspicious activity or policy violations. Automated decisions may be reviewed by human reviewers where appropriate and required.',
        ],
      },
      {
        id: '9.6',
        title: 'Notification',
        paragraphs: [
          'Where reasonably possible, Bazaara may inform users when content or account access has been restricted. The notice may explain the policy involved and whether an appeal is available.',
        ],
      },
      {
        id: '9.7',
        title: 'Emergency Restrictions',
        paragraphs: [
          'Bazaara may temporarily restrict an account without advance notice where immediate action is reasonably necessary to address security, fraud, legal, or safety risks.',
        ],
      },
      {
        id: '9.8',
        title: 'Account Compromise',
        paragraphs: [
          'Restrictions caused by suspected account takeover may be removed after successful identity or account verification.',
        ],
      },
      {
        id: '9.9',
        title: 'Appeals',
        paragraphs: [
          'Where available, users may appeal enforcement decisions. An appeal should identify the decision being challenged and explain why the user believes it should be reconsidered.',
        ],
      },
      {
        id: '9.10',
        title: 'Appeal Review',
        paragraphs: [
          'Appeals may be reviewed using information such as account history, relevant content, transaction records, technical evidence, previous enforcement decisions, and information submitted by the user.',
        ],
      },
      {
        id: '9.11',
        title: 'Appeal Outcomes',
        paragraphs: [
          'Bazaara may uphold the original decision, modify the restriction, restore content or features, or reverse the enforcement action.',
        ],
      },
      {
        id: '9.12',
        title: 'Repeated Appeals',
        paragraphs: [
          'Submitting repeated appeals containing no new information may not result in additional review.',
        ],
      },
      {
        id: '9.13',
        title: 'Evasion',
        paragraphs: [
          'Users may not create additional accounts to intentionally bypass an active suspension or permanent ban. Accounts created primarily for enforcement evasion may also be restricted.',
        ],
      },
      {
        id: '9.14',
        title: 'Preservation of Records',
        paragraphs: [
          'Bazaara may retain information relating to enforcement decisions for fraud prevention, safety, legal compliance, dispute resolution, and platform integrity, subject to the Privacy Policy.',
        ],
      },
    ],
  },
  {
    number: 10,
    slug: 'prohibited-restricted-products',
    title: 'Bazaara Prohibited and Restricted Products Policy',
    summary: 'Prohibited products, restricted categories, and additional safeguards.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '10',
        title: 'Prohibited and Restricted Products',
        paragraphs: [
          'Products or services may be prohibited where they are illegal, unsafe, fraudulent, exploitative, counterfeit, stolen, or otherwise inconsistent with Bazaara policies. Some lawful products may still be restricted.',
          'Categories may include regulated weapons, explosives, illegal drugs, stolen property, counterfeit goods, certain financial products, unlawful medical products, hazardous materials, protected wildlife products, malware, fraudulent documents, illegal surveillance products, and other restricted categories.',
          'Age-restricted products may require additional safeguards. Bazaara may update the restricted-products list as laws, safety requirements, and platform risks evolve.',
        ],
      },
    ],
  },
  {
    number: 11,
    slug: 'subscription-terms',
    title: 'Bazaara Subscription Terms',
    summary: 'Paid plans, automatic renewal, price changes, cancellation, and remedies.',
    group: 'Commerce & Payments',
    sections: [
      {
        id: '11',
        title: 'Subscriptions',
        paragraphs: [
          'Paid Bazaara plans may provide additional features, increased storage, greater AI usage, business tools, premium support, additional API capacity, reduced advertising, or other benefits. The exact features included in each plan will be displayed before purchase.',
          'Unless otherwise stated, recurring plans automatically renew at the end of each billing period until cancelled. Users authorize Bazaara or its payment provider to charge the applicable payment method.',
          'If pricing changes, Bazaara will provide notice where legally required before the new price applies. Users may cancel through account settings or another provided method. Cancellation generally prevents the next renewal.',
          'Bazaara may terminate a subscription for payment failure, abuse, fraud, or serious violations of the Terms. Where Bazaara discontinues a paid service before the end of a prepaid period, affected users may receive an appropriate credit, refund, replacement service, or other remedy where required.',
        ],
      },
    ],
  },
  {
    number: 12,
    slug: 'software-terms',
    title: 'Bazaara Software Terms',
    summary: 'Software licensing, ownership, use restrictions, and automatic updates.',
    group: 'AI & Technology',
    sections: [
      {
        id: '12',
        title: 'Software',
        paragraphs: [
          'Bazaara may provide applications for phones, tablets, computers, televisions, vehicles, wearable devices, browsers, or other platforms. Bazaara grants users a limited, revocable, non-exclusive, non-transferable license to use Bazaara software for its intended purpose.',
          'Users do not acquire ownership of Bazaara software by downloading it. Users may not unlawfully copy, modify, distribute, sell, rent, sublicense, decompile, reverse engineer, or attempt to derive source code from proprietary Bazaara software except where such restriction is prohibited by applicable law.',
          'Software may download and install updates automatically where the user has enabled or accepted such functionality.',
        ],
      },
    ],
  },
  {
    number: 13,
    slug: 'third-party-services',
    title: 'Bazaara Third-Party Services Policy',
    summary: 'External service integrations and the terms that apply to their use.',
    group: 'AI & Technology',
    sections: [
      {
        id: '13',
        title: 'Third-Party Services',
        paragraphs: [
          'Bazaara may integrate external services such as payment networks, transportation providers, hotel platforms, mapping providers, telecommunications services, retailers, cloud services, social networks, authentication services, and other third-party products.',
          "A third-party service remains responsible for its own products and policies. When a user leaves Bazaara or authorizes an external service, that provider's terms may apply. Bazaara may remove or discontinue third-party integrations at any time.",
        ],
      },
    ],
  },
  {
    number: 14,
    slug: 'general-disclaimer',
    title: 'Bazaara General Disclaimer',
    summary: 'Service reliability, information accuracy, and protections under applicable law.',
    group: 'Platform & Legal',
    sections: [
      {
        id: '14',
        title: 'General Disclaimer',
        paragraphs: [
          'Bazaara aims to provide reliable services but does not guarantee uninterrupted or error-free operation. Information provided through Bazaara may occasionally be inaccurate or incomplete.',
          "Users remain responsible for evaluating information before making important decisions. Nothing in Bazaara's policies excludes rights or protections that cannot lawfully be excluded.",
        ],
      },
    ],
  },
  {
    number: 15,
    slug: 'governing-law-disputes',
    title: 'Bazaara Governing Law and Disputes',
    summary: 'Draft guidance for the operating company, governing law, and dispute procedures.',
    group: 'Platform & Legal',
    sections: [
      {
        id: '15',
        title: 'Governing Law and Disputes',
        paragraphs: [
          'The final version should identify the actual legal company operating Bazaara.',
          'Suggested wording: These Terms and your relationship with Bazaara are governed by the laws applicable to the Bazaara legal entity providing your services, except where mandatory consumer law requires otherwise.',
          'Users should first contact Bazaara Support when a dispute arises. Bazaara may provide internal complaint and mediation procedures. The final legal document should specify whether unresolved disputes go to courts, arbitration, mediation, or another dispute-resolution mechanism.',
          'Do not finalize any arbitration clause until a qualified lawyer has reviewed it for the countries in which Bazaara intends to operate.',
        ],
      },
    ],
  },
  {
    number: 16,
    slug: 'policy-changes',
    title: 'Policy Changes',
    summary: 'Policy updates, effective dates, and notice of material changes.',
    group: 'Platform & Legal',
    sections: [
      {
        id: '16',
        title: 'Policy Changes',
        paragraphs: [
          'Bazaara may update its policies to reflect changes in services, technology, security practices, laws, regulatory requirements, business models, or platform risks.',
          'The latest version should always display an updated date. Where changes materially affect user rights or obligations, Bazaara should provide reasonable advance notice where required. Continued use after the effective date may constitute acceptance where permitted by law.',
        ],
      },
    ],
  },
  {
    number: 17,
    slug: 'legal-contact-directory',
    title: 'Legal Contact Directory',
    summary: 'Suggested contact addresses requiring domain ownership and response workflows.',
    group: 'Platform & Legal',
    sections: [
      {
        id: '17',
        title: 'Legal Contact Directory',
        paragraphs: [
          'For the production website, Bazaara may create dedicated addresses such as:',
          'General Support: support@bazaara.com',
          'Legal: legal@bazaara.com',
          'Privacy: privacy@bazaara.com',
          'Security: security@bazaara.com',
          'Copyright: copyright@bazaara.com',
          'Marketplace: marketplace@bazaara.com',
          'Seller Support: sellers@bazaara.com',
          'Payments: payments@bazaara.com',
          'Advertising: ads@bazaara.com',
          'Business: business@bazaara.com',
          'Developers: developers@bazaara.com',
          'Press: press@bazaara.com',
          'Accessibility: accessibility@bazaara.com',
          'Do not publish or advertise these addresses until Bazaara controls the relevant domain and has operational systems for monitoring and responding to them.',
        ],
      },
    ],
  },
];

export const legalPublicationChecklist = [
  'Confirm the exact legal entity name and registered address.',
  'Confirm the countries or regions in which Bazaara will launch.',
  'Define the minimum account age and any parental-consent rules.',
  'Decide whether Bazaara directly processes or holds funds, or uses licensed payment partners.',
  'Define marketplace buyer and seller protection rules, claim windows, and evidence requirements.',
  'Finalize refund periods and exclusions by jurisdiction.',
  'Publish a complete Privacy Policy and Cookie Policy consistent with actual technical data flows.',
  'Define the prohibited and restricted products list in operational detail.',
  'Create enforcement, appeals, copyright, and security reporting workflows.',
  'Have qualified counsel review consumer, privacy, payments, advertising, minors, and dispute-resolution clauses before launch.',
];

export const legalCenterRecommendations = {
  introduction:
    'For the public website, the main footer can remain compact while linking to a dedicated Legal Center containing the full policy set.',
  footerLinks: ['About', 'Advertising', 'Business', 'Developers', 'Help', 'Safety', 'Privacy', 'Terms'],
  pages: [
    'Terms of Service',
    'Privacy Policy',
    'Cookie Policy',
    'Community Guidelines',
    'AI Terms',
    'Marketplace Terms',
    'Seller Policy',
    'Buyer Protection',
    'Refund & Cancellation Policy',
    'Bazaara Pay Terms',
    'Business Terms',
    'Developer/API Terms',
    'Advertising Policy',
    'Subscription Terms',
    'Account Enforcement & Appeals',
    'Intellectual Property Policy',
    'Prohibited Products Policy',
    'Accessibility Statement',
    'Security Policy',
  ],
};

export function getLegalPolicy(slug: string): LegalPolicy | undefined {
  return legalPolicies.find((policy) => policy.slug === slug);
}
