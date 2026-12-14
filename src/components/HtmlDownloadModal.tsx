import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FolderDown,
  Share2,
  X,
} from 'lucide-react';
import {
  canShareHtmlOnDevice,
  canUseFilePicker,
  type HtmlExportResult,
  saveHtmlWithPicker,
  shareHtmlOnDevice,
  triggerHtmlDownload,
} from '../utils/htmlExport';

interface HtmlDownloadModalProps {
  result: HtmlExportResult | null;
  companyName: string;
  onClose: () => void;
}

export const HtmlDownloadModal: React.FC<HtmlDownloadModalProps> = ({
  result,
  companyName,
  onClose,
}) => {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!result) return;
    setStatusMsg(`Download started for ${result.filename} (${result.sizeKb} KB).`);
    setCopied(false);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [result, onClose]);

  if (!result) return null;

  const pickerAvailable = canUseFilePicker();
  const shareAvailable = canShareHtmlOnDevice(result.filename);

  const handleSaveToFolder = async () => {
    const outcome = await saveHtmlWithPicker(result.html, result.filename);
    if (outcome === 'saved') {
      setStatusMsg(`Saved ${result.filename} directly to your chosen folder on this device.`);
    } else if (outcome === 'unsupported') {
      triggerHtmlDownload(result.html, result.filename);
      setStatusMsg(
        `Folder picker is restricted in embedded view; downloaded ${result.filename} to your browser Downloads folder.`
      );
    }
  };

  const handleShareToDevice = async () => {
    const outcome = await shareHtmlOnDevice(
      result.html,
      result.filename,
      `${companyName} — Standalone HTML App`
    );
    if (outcome === 'shared') {
      setStatusMsg(`Sent ${result.filename} to your device share / Save to Files sheet.`);
    } else if (outcome === 'unsupported') {
      triggerHtmlDownload(result.html, result.filename);
      setStatusMsg(`Downloaded ${result.filename} to your device Downloads folder.`);
    }
  };

  const handleCopyHtml = async () => {
    try {
      await navigator.clipboard.writeText(result.html);
      setCopied(true);
      setStatusMsg('Copied complete standalone HTML source to clipboard.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatusMsg('Clipboard access was blocked by the browser. Use Download .html File instead.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="html-download-modal-title"
    >
      <div className="bg-white border border-[#DDE3EC] rounded-xl w-full max-w-lg overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-[#EEF2F6] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode2 className="w-5 h-5 text-[#2E8B84] shrink-0" />
            <div className="min-w-0">
              <h2
                id="html-download-modal-title"
                className="text-base font-semibold text-[#10233F] truncate"
              >
                Save Application on This Device (HTML)
              </h2>
              <p className="text-xs text-[#5A6B82]">
                Self-contained offline web app · Opens directly in Chrome, Safari, or Edge
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#5A6B82] hover:text-[#10233F] rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-[#F8FAFC] border border-[#DDE3EC] rounded-lg p-3.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#5A6B82]">File Name</span>
              <span className="font-mono font-semibold text-[#10233F] truncate max-w-[290px]">
                {result.filename}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#5A6B82]">Included Scope</span>
              <span className="font-mono tabular-nums text-[#33465E]">
                {result.regionCount} region{result.regionCount === 1 ? '' : 's'} ·{' '}
                {result.branchCount} branch{result.branchCount === 1 ? '' : 'es'} · {result.sizeKb} KB
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#5A6B82]">Generated</span>
              <span className="text-[#33465E]">{result.generatedAt}</span>
            </div>
          </div>

          {statusMsg && (
            <p className="text-xs text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] rounded-lg px-3 py-2">
              {statusMsg}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                triggerHtmlDownload(result.html, result.filename);
                setStatusMsg(`Triggered download for ${result.filename} to your Downloads folder.`);
              }}
              className="min-h-[44px] px-4 bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4 text-[#5EEAD4]" />
              <span>Download .html File</span>
            </button>

            {pickerAvailable && (
              <button
                type="button"
                onClick={handleSaveToFolder}
                className="min-h-[44px] px-4 bg-[#2E8B84] hover:bg-[#24726C] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <FolderDown className="w-4 h-4" />
                <span>Choose Save Folder</span>
              </button>
            )}

            {shareAvailable && (
              <button
                type="button"
                onClick={handleShareToDevice}
                className="min-h-[44px] px-4 bg-[#2E8B84] hover:bg-[#24726C] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>Save / Share on Device</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyHtml}
              className={`min-h-[44px] px-4 bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#10233F] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                !pickerAvailable && !shareAvailable ? '' : 'sm:col-span-2'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-[#15803D]" />
                  <span>Copied HTML Source</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#5A6B82]" />
                  <span>Copy Full HTML Code</span>
                </>
              )}
            </button>
          </div>

          <p className="text-[11px] text-[#5A6B82] leading-relaxed">
            To open on this device: open your <span className="font-medium text-[#10233F]">Downloads</span> or{' '}
            <span className="font-medium text-[#10233F]">Files</span> app and tap{' '}
            <span className="font-mono text-[#10233F]">{result.filename}</span>. No internet
            connection or login is required for offline review.
          </p>
        </div>
      </div>
    </div>
  );
};
