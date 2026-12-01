import { useIsMobile } from '@/shared/hooks';
import { Controller, useForm } from 'react-hook-form';
import { SegmentedTabs, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import {
  adminAppCompaniesRegistryFiltersSchema,
  type AdminAppCompaniesRegistryFilters,
} from '../../model/form/schema';

const COMPANY_STATUS_TABS: { label: string; value: AdminAppCompaniesRegistryFilters['status'] }[] = [
  { label: 'Действительные', value: 'active' },
  { label: 'Замороженные', value: 'frozen' },
  { label: 'Все', value: 'all' },
];

interface AdminCompaniesFiltersFormProps {
  isPending?: boolean;
  onStatusChange: (status: string) => void;
  value: AdminAppCompaniesRegistryFilters;
}

export const AdminCompaniesFiltersForm = ({
  onStatusChange,
  value,
}: AdminCompaniesFiltersFormProps) => {
  const isMobile = useIsMobile();
  const form = useForm<AdminAppCompaniesRegistryFilters>({
    defaultValues: value,
  });
  const { control } = form;

  return (
    <div className="w-full">
      {isMobile ? (
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <Select value={field.value} onValueChange={(v) => { field.onChange(v); onStatusChange(v); }}>
              <SelectTrigger className="border border-fill-quaternary bg-fill-secondary">
                <SelectValue placeholder="Выберите статус" />
              </SelectTrigger>
              <SelectContent>
                {COMPANY_STATUS_TABS.map((tab) => (
                  <SelectItem key={tab.value} value={tab.value}>
                    {tab.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      ) : (
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <SegmentedTabs
              activeValue={field.value}
              items={COMPANY_STATUS_TABS}
              onValueChange={(v) => { field.onChange(v); onStatusChange(v); }}
            />
          )}
        />
      )}
    </div>
  );
};
