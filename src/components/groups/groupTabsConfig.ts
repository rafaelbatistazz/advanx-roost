import { BookOpen, FileText, Video } from 'lucide-react';
import type { TabValue } from './GroupTabs';
import { t } from '@/i18n';

export interface Tab {
    value: TabValue;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
}

export const groupTabs: Tab[] = [
    { value: 'feed', label: t('components.groups.groupTabsConfig.feed'), icon: BookOpen },
    { value: 'assets', label: t('components.groups.groupTabsConfig.assets'), icon: FileText },
    { value: 'recordings', label: t('components.groups.groupTabsConfig.recordings'), icon: Video },
];
