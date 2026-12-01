import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Command } from '../Command';
import { CommandInput } from '../Command';
import { Loader } from '../Loader/Loader';

interface User {
  id: string;
  name: string;
  post?: string;
  email?: string;
  role?: string;
}

interface UserSearchDropdownProps {
  value: string;
  onValueChange: (value: string) => void;
  users: User[];
  isLoading?: boolean;
  onSelectUser: (user: User) => void;
  placeholder?: string;
  emptyMessage?: string;
  noResultsMessage?: string;
}

/**
 * Переиспользуемый компонент поиска пользователей с выпадающим списком
 * Используется для добавления участников в проект/команду
 */
export const UserSearchDropdown = ({
  value,
  onValueChange,
  users,
  isLoading = false,
  onSelectUser,
  placeholder,
  emptyMessage,
  noResultsMessage,
}: UserSearchDropdownProps) => {
  const { t } = useTranslation('global');

  const resolvedPlaceholder = placeholder ?? t('user_search.placeholder');
  const resolvedEmptyMessage = emptyMessage ?? t('user_search.empty');
  const resolvedNoResultsMessage = noResultsMessage ?? t('user_search.no_results');
  const [isOpen, setIsOpen] = useState(false);

  const handleValueChange = (newValue: string) => {
    onValueChange(newValue);
    setIsOpen(newValue.length > 0);
  };

  const handleSelectUser = (user: User) => {
    onSelectUser(user);
    onValueChange('');
    setIsOpen(false);
  };

  return (
    <div className="relative self-stretch">
      <Command className="relative">
        <CommandInput placeholder={resolvedPlaceholder} value={value} onValueChange={handleValueChange} />
      </Command>

      {/* Выпадающий список */}
      {isOpen && value && (
        <div className="absolute top-full right-0 left-0 z-50 mt-2">
          <div className="-outline-offset-1 rounded-xl bg-fill-secondary shadow-lg outline-1 outline-fill-quaternary">
            <div className="max-h-[300px] overflow-y-auto p-2">
              {isLoading ? (
                <div className="flex justify-center py-6">
                  <Loader />
                </div>
              ) : users.length === 0 ? (
                <div className="py-6 text-center text-sm text-text-secondary">
                  {value ? resolvedNoResultsMessage : resolvedEmptyMessage}
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {users.map((user) => (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => handleSelectUser(user)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleSelectUser(user);
                        }
                      }}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 transition-colors hover:bg-fill-tertiary"
                    >
                      <div className="h-8 w-8 rounded-lg bg-fill-tertiary" />
                      <div className="flex flex-col text-left">
                        <span className="font-inter font-medium text-sm text-text-tertiary">{user.name}</span>
                        {user.post && (
                          <span className="font-inter text-text-secondary text-xs">{user.post}</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
