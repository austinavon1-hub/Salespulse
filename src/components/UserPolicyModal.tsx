import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ShieldCheck, X } from 'lucide-react';
import {
  buildUserPolicySections,
  formatUserPolicyAsText,
  USER_POLICY_EFFECTIVE_DATE,
} from '../data/userPolicy';

interface UserPolicyModalProps {
  open: boolean;
  organizationName?: string;
  onClose: () => void;
}

export const UserPolicyModal: React.FC<UserPolicyModalProps> = ({
  open,
  organizationName,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const sections = useMemo(
    () => buildUserPolicySections(organizationName),
    [organizationName]
  );

  if (!open) return null;

  const displayOrg = organizationName?.trim() || 'Salespulse';

  const handleCopy = async () => {
    const text = formatUserPolicyAsText(organizationName);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const handleDownloadTxt = () => {
    const text = formatUserPolicyAsText(organizationName);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = displayOrg
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${slug || 'salespulse'}-user-policy.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-policy-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
    >
      <div className="bg-white border border-[#DDE3EC] rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#DDE3EC] flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[#10233F]">
              <ShieldCheck className="w-4 h-4 text-[#2E8B84] shrink-0" />
              <h2 id="user-policy-title" className="text-base sm:text-lg font-semibold">
                User Access, Acceptable Use &amp; Data Policy
              </h2>
            </div>
            <p className="text-xs text-[#5A6B82] mt-1">
              {displayOrg} · Effective {USER_POLICY_EFFECTIVE_DATE} · Applies to all workspace
              members
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close user policy"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#DDE3EC] text-[#5A6B82] hover:text-[#10233F] hover:bg-[#F8FAFC] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Policy Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {sections.map((section) => (
            <section
              key={section.id}
              className="pb-5 border-b border-[#EDF1F5] last:border-b-0 last:pb-0 space-y-2.5"
            >
              <div>
                <h3 className="text-sm font-semibold text-[#10233F]">
                  {section.number}. {section.title}
                </h3>
                <p className="text-xs text-[#5A6B82] mt-0.5">{section.summary}</p>
              </div>
              <ul className="space-y-1.5 text-xs sm:text-sm text-[#33465E] leading-relaxed list-disc pl-5">
                {section.clauses.map((clause, idx) => (
                  <li key={idx}>{clause}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-[#DDE3EC] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[40px] px-3.5 bg-white hover:bg-[#EDF1F5] border border-[#CBD5E1] text-[#10233F] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#0F766E]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#5A6B82]" />
              )}
              <span>{copied ? 'Policy Copied' : 'Copy Policy Text'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadTxt}
              className="min-h-[40px] px-3.5 bg-white hover:bg-[#EDF1F5] border border-[#CBD5E1] text-[#10233F] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#2E8B84]" />
              <span>Download (.txt)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
