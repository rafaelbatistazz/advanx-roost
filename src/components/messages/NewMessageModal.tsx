import { useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import UserSearchInput from './UserSearchInput';
import type { Profile } from '../../types/database';
import { t } from '@/i18n';

interface NewMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUserSelect: (user: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url' | 'is_online' | 'membership_type'>) => void;
}

export default function NewMessageModal({ isOpen, onClose, onUserSelect }: NewMessageModalProps) {
  const titleId = useId();
  const searchId = useId();
  if (!isOpen) return null;

  const handleUserSelect = (user: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url' | 'is_online' | 'membership_type'>) => {
    onUserSelect(user);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative bg-white dark:bg-surface-900 rounded-2xl shadow-xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-surface-200 dark:border-surface-700">
          <h2 id={titleId} className="text-lg font-semibold text-surface-900 dark:text-surface-100">{t('components.messages.NewMessageModal.newMessage')}</h2>
          <button
            onClick={onClose}
            aria-label={t('components.messages.NewMessageModal.closeNewMessage')}
            className="p-1 text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4">
          <label htmlFor={searchId} className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
            {t('components.messages.NewMessageModal.searchUserMessage')}
          </label>
          <UserSearchInput
            id={searchId}
            onUserSelect={handleUserSelect}
            placeholder={t('components.messages.NewMessageModal.searchNameUsername')}
          />
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800 rounded-b-2xl">
          <p className="text-xs text-surface-500 dark:text-surface-400 text-center">
            {t('components.messages.NewMessageModal.startTypingSearchUsersCommunity')}
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
