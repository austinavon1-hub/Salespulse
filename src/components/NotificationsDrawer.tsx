import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Info,
  Mail,
  MessageCircle,
  Smartphone,
  X,
} from 'lucide-react';
import { AppAlert, CompanyRecord, NotificationChannel, NotificationDeliveryRecord } from '../types/sales';

interface NotificationsDrawerProps {
  open: boolean;
  alerts: AppAlert[];
  readIds: string[];
  company?: CompanyRecord;
  deliveries?: NotificationDeliveryRecord[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onNavigateAlert: (alert: AppAlert) => void;
  onDispatchChannel: (channel: NotificationChannel, alert: AppAlert) => Promise<void>;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  alerts,
  readIds,
  company,
  deliveries = [],
  onClose,
  onMarkAllRead,
  onNavigateAlert,
  onDispatchChannel,
}) => {
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);

  if (!open) return null;

  const iconFor = (severity: AppAlert['severity']) => {
    switch (severity) {
      case 'critical':
        return <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />;
      case 'warning':
        return <Clock className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />;
      case 'success':
        return <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />;
      default:
        return <Info className="w-4 h-4 text-[#2E8B84] shrink-0 mt-0.5" />;
    }
  };

  const handleDispatch = async (channel: NotificationChannel, alert: AppAlert) => {
    setDispatchingId(`${alert.id}-${channel}`);
    try {
      await onDispatchChannel(channel, alert);
      setDispatchNotice(`Dispatched "${alert.title}" via ${channel.toUpperCase()}.`);
      setTimeout(() => setDispatchNotice(null), 2600);
    } finally {
      setDispatchingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        className="w-full max-w-md bg-white h-full border-l border-[#DDE3EC] flex flex-col"
        role="dialog"
        aria-label="Notifications and Multi-Channel Alerts"
      >
        <div className="px-5 py-4 border-b border-[#DDE3EC] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#10233F]" />
            <div>
              <h2 className="text-base font-semibold text-[#10233F]">
                Alerts &amp; Multi-Channel Dispatch
              </h2>
              <p className="text-[11px] text-[#5A6B82]">
                App · {company?.notifyEmail !== false ? 'Email On' : 'Email Off'} ·{' '}
                {company?.notifyWhatsapp !== false ? 'WhatsApp On' : 'WhatsApp Off'} ·{' '}
                {company?.notifySms !== false ? 'SMS On' : 'SMS Off'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] cursor-pointer"
            >
              Mark read
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alerts"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#F3F5F7] cursor-pointer"
            >
              <X className="w-4 h-4 text-[#33465E]" />
            </button>
          </div>
        </div>

        {dispatchNotice && (
          <div className="mx-5 mt-3 bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs px-3 py-2 rounded-lg">
            {dispatchNotice}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[#EEF2F6] px-5 thin-scroll">
          {alerts.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#5A6B82]">
              All regional metrics and submissions are nominal.
            </div>
          ) : (
            alerts.map((al) => {
              const isRead = readIds.includes(al.id);
              return (
                <div
                  key={al.id}
                  className={`py-4 space-y-2 ${isRead ? 'opacity-70' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onNavigateAlert(al)}
                    className="w-full text-left flex items-start gap-3 hover:bg-[#F8FAFC] -mx-2 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                  >
                    {iconFor(al.severity)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6B82]">
                          {al.category} · {al.regionName}
                        </span>
                        {!isRead && (
                          <span className="text-[11px] font-semibold text-[#2E8B84]">Unread</span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[#10233F] mt-0.5">{al.title}</p>
                      <p className="text-xs text-[#5A6B82] mt-0.5 leading-relaxed">{al.message}</p>
                    </div>
                  </button>

                  <div className="pl-7 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={dispatchingId === `${al.id}-email`}
                      onClick={() => handleDispatch('email', al)}
                      className="min-h-[28px] px-2 text-[11px] font-medium border border-[#DDE3EC] hover:border-[#2E8B84] rounded text-[#33465E] flex items-center gap-1 cursor-pointer"
                    >
                      <Mail className="w-3 h-3" />
                      <span>Email</span>
                    </button>
                    <button
                      type="button"
                      disabled={dispatchingId === `${al.id}-whatsapp`}
                      onClick={() => handleDispatch('whatsapp', al)}
                      className="min-h-[28px] px-2 text-[11px] font-medium border border-[#DDE3EC] hover:border-[#2E8B84] rounded text-[#33465E] flex items-center gap-1 cursor-pointer"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      disabled={dispatchingId === `${al.id}-sms`}
                      onClick={() => handleDispatch('sms', al)}
                      className="min-h-[28px] px-2 text-[11px] font-medium border border-[#DDE3EC] hover:border-[#2E8B84] rounded text-[#33465E] flex items-center gap-1 cursor-pointer"
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>SMS</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {deliveries.length > 0 && (
            <div className="py-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5A6B82]">
                Recent Outbound Dispatches ({deliveries.length})
              </p>
              <div className="space-y-1.5">
                {deliveries.slice(0, 6).map((d) => (
                  <div
                    key={d.id}
                    className="text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2"
                  >
                    <p className="font-medium text-[#10233F]">
                      {d.channel.toUpperCase()} · {d.title}
                    </p>
                    <p className="text-[11px] text-[#6B7C93]">
                      To {d.recipient} · {d.status}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
