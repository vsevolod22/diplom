import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/shared/ui';
import { getInitials } from '@/shared/utils';
import { Calendar } from 'lucide-react';
import type { AdminCompanyCardData } from './company-presentation';

interface AdminCompanyCardProps {
  company: AdminCompanyCardData;
  isDeletePending?: boolean;
  onClick?: () => void;
  onDelete?: (companyId: string) => Promise<boolean>;
}

const STATUS_CLASS_NAMES: Record<AdminCompanyCardData['status'], string> = {
  active: 'bg-status-active text-white',
  deleted: 'bg-rose-500/15 text-rose-200',
  frozen: 'bg-status-frozen text-status-frozen-text',
};

export const AdminCompanyCard = ({
  company,
  isDeletePending = false,
  onClick,
}: AdminCompanyCardProps) => {
  return (
    <article
      onClick={isDeletePending ? undefined : onClick}
      className={[
        'flex h-40 min-w-64 flex-col justify-between gap-3 overflow-hidden rounded-xl border border-border p-3 transition-colors',
        isDeletePending
          ? 'cursor-progress bg-fill-secondary opacity-60'
          : 'cursor-pointer bg-fill-secondary hover:bg-fill-tertiary light:bg-white light:hover:bg-gray-100',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3.5">
        <div className="flex flex-1 flex-col gap-2.5">
          <div
            className={`inline-flex w-fit items-center gap-[3px] rounded-lg px-2 py-1.5 text-xs font-bold ${STATUS_CLASS_NAMES[company.status]}`}
          >
            {company.statusLabel}
          </div>
          <div className="font-bold text-base text-text-quaternary">{company.title}</div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-[3px] rounded-lg p-1.5 outline outline-1 outline-fill-quaternary outline-offset-[-1px]">
          <Calendar className="h-3 w-3 text-text-tertiary" strokeWidth={2} />
          <div className="text-xs font-medium text-text-tertiary">{company.createdAtLabel}</div>
        </div>

        <div className="flex items-center gap-1">
          <div className="-space-x-2 flex items-center">
            {company.teamMembers.slice(0, 4).map((member, index) => (
              <Avatar key={`${member.id}-${index}`}>
                {member.avatar ? <AvatarImage src={member.avatar} alt={member.name || 'Member'} /> : null}
                <AvatarFallback className="rounded-full bg-fill-quaternary text-[10px] font-semibold text-text-secondary">
                  {getInitials(member.name)}
                </AvatarFallback>
              </Avatar>
            ))}
          </div>
          {company.additionalMembersCount > 0 ? (
            <div className="font-bold text-[10px] text-text-quaternary">+{company.additionalMembersCount}</div>
          ) : null}
        </div>
      </div>
    </article>
  );
};
