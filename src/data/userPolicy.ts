export interface PolicySection {
  id: string;
  number: string;
  title: string;
  summary: string;
  clauses: string[];
}

export const USER_POLICY_EFFECTIVE_DATE = 'December 2026';
export const CURRENT_POLICY_VERSION = '2026.12';

export function buildUserPolicySections(organizationName?: string): PolicySection[] {
  const org = organizationName?.trim() || 'your organization';

  return [
    {
      id: 'purpose',
      number: '01',
      title: 'Purpose & Scope',
      summary:
        'Defines who may access the platform and the standards expected of all users operating within a tenant workspace.',
      clauses: [
        `This User Policy governs access to and use of Salespulse on behalf of ${org}, including web dashboards, daily field sales logs, acquisition pipelines, MIS reporting, and offline exports.`,
        'It applies to all provisioned and self-registered users across every access tier: Company Admins, Regional Heads, Branch/Field Users, and Platform Administrators.',
        'By signing in, verifying a mobile number via OTP, or accepting an employee invite link, you agree to comply with these rules and your organization’s internal confidentiality standards.',
      ],
    },
    {
      id: 'accounts',
      number: '02',
      title: 'Account Eligibility, Credentials & 2FA',
      summary:
        'Covers authentic identity verification, credential hygiene, and mandatory OTP security controls.',
      clauses: [
        'Each user must register with an accurate full name, work email address, and active mobile number. Shared or generic credentials are prohibited outside temporary sandbox demo accounts.',
        'Passwords must be at least 6 characters long and kept confidential. Never share your password, session token, or 6-digit SMS/2FA verification codes with colleagues or third parties.',
        'New-device logins and accounts with Two-Factor Authentication (2FA) enabled require OTP verification. Users are encouraged to keep 2FA enabled in Profile & Security.',
        'Company Admins must promptly deactivate accounts of departing employees or reassign their branch scope.',
      ],
    },
    {
      id: 'rbac',
      number: '03',
      title: 'Role-Based Access & Multi-Tenant Isolation',
      summary:
        'Ensures strict boundaries between organizations, regions, and branch teams.',
      clauses: [
        'Access to targets, client revenues, lost accounts, and pipeline deals is strictly scoped by role (Company Admin, Regional Head, or Branch User) and isolated per tenant organization.',
        'Users must not attempt to bypass regional/branch permissions, inspect another tenant’s data, or manipulate request headers or API endpoints outside authorized UI workflows.',
        'Actions such as approvals, target edits, deal updates, and subscription changes are recorded in the organization’s audit activity log with user attribution and timestamps.',
      ],
    },
    {
      id: 'data-integrity',
      number: '04',
      title: 'Sales Data Integrity, CSV Imports & Field Reporting',
      summary:
        'Establishes accuracy standards for daily entries, pipeline probabilities, and bulk uploads.',
      clauses: [
        'Daily revenue logs, collection figures, client visits, and lost-client remarks must reflect truthful, verifiable commercial activity.',
        'When bulk-importing leads via the Acquisition Pipeline CSV importer, users must verify column mappings, customer consent, and absence of duplicate or fabricated records before submission.',
        'Pending daily submissions remain subject to Regional Head or Company Admin review and approval before being treated as finalized MIS figures.',
      ],
    },
    {
      id: 'exports',
      number: '05',
      title: 'Confidentiality & Data Exports (PDF, Excel, Offline HTML)',
      summary:
        'Protects customer lists, pricing, and revenue forecasts downloaded to local devices.',
      clauses: [
        'All client names, GST numbers, revenue targets, collection balances, and recovery plans inside the workspace are confidential business records belonging to your organization.',
        'PDF reports, Excel workbooks, and standalone offline HTML snapshots downloaded onto a personal or company device must be stored securely, never uploaded to public repositories, and deleted when no longer required for business duties.',
      ],
    },
    {
      id: 'ai-notifications',
      number: '06',
      title: 'AI Revenue Advisor & Automated Notifications',
      summary:
        'Sets responsible boundaries for AI-assisted insights and outbound alerts.',
      clauses: [
        'Outputs from the AI Revenue & Risk Advisor are decision-support summaries derived from your workspace metrics and must be reviewed by a manager before making binding financial or HR decisions.',
        'Do not paste sensitive personal identifiers (such as Aadhaar/PAN numbers, bank credentials, or payment card details) into AI chat prompts or free-text note fields.',
        'Email, WhatsApp, and SMS alert channels must be used strictly for operational notifications, approval reminders, and collection follow-ups—never unsolicited marketing.',
      ],
    },
    {
      id: 'trials-billing',
      number: '07',
      title: '7-Day Free Trials, Subscriptions & Enforcement',
      summary:
        'Outlines trial eligibility, plan quotas, and consequences of policy violations.',
      clauses: [
        'Each newly registered company is eligible for one 7-day free trial on its selected plan (Basic, Professional, or Enterprise), unlocking custom company branding and plan quotas during the trial window.',
        'Abusive sign-ups, automated scraping, repeated rate-limit evasion, or security probing may result in immediate workspace suspension or account deactivation.',
        'Violations of this policy may lead to role restriction, account suspension by a Company Admin, and disciplinary action under your employer’s internal code of conduct.',
      ],
    },
  ];
}

export function formatUserPolicyAsText(organizationName?: string): string {
  const titleOrg = organizationName?.trim() || 'Salespulse';
  const sections = buildUserPolicySections(organizationName);
  const lines: string[] = [
    `${titleOrg} — User Access, Acceptable Use & Data Policy`,
    `Effective Date: ${USER_POLICY_EFFECTIVE_DATE}`,
    '',
  ];

  for (const sec of sections) {
    lines.push(`${sec.number}. ${sec.title}`);
    lines.push(sec.summary);
    for (const clause of sec.clauses) {
      lines.push(`- ${clause}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
