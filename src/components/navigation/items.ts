import { Home, Users, BookOpen, Calendar, Trophy, HelpCircle, MessageSquare, Rocket, Key, Lightbulb, Compass, Radio, type LucideIcon } from 'lucide-react';
import { APP_CONFIG } from '@/config/app';
import { t } from '@/i18n';
import type { FeatureAccess } from '@/contexts/SiteSettingsContext';

type FeatureKey = 'live_room' | 'activations' | 'roadmap' | 'showcase';
interface NavItem {
    name: string;
    href: string;
    icon: LucideIcon;
    premiumOnly?: boolean;
    featureKey?: FeatureKey;
}

const items: NavItem[] = [
    { name: t('components.navigation.items.home'), href: '/', icon: Home },
    { name: t('components.navigation.items.explore'), href: '/explore', icon: Compass },
    { name: t('components.navigation.items.classrooms'), href: '/classrooms', icon: BookOpen },
    { name: t('components.navigation.items.showcase'), href: '/showcase', icon: Rocket, featureKey: 'showcase' },
    { name: t('components.navigation.items.calendar'), href: '/calendar', icon: Calendar, premiumOnly: true },
    { name: t('components.navigation.items.members'), href: '/members', icon: Users },
    { name: t('components.navigation.items.leaderboard'), href: '/leaderboard', icon: Trophy },
    { name: t('components.navigation.items.messages'), href: '/messages', icon: MessageSquare, premiumOnly: true },
    { name: t('components.navigation.items.liveRoom'), href: '/live', icon: Radio, premiumOnly: true, featureKey: 'live_room' },
    { name: t('components.navigation.items.activations'), href: '/activations', icon: Key, premiumOnly: true, featureKey: 'activations' },
    { name: t('components.navigation.items.roadmapIssues'), href: '/roadmap', icon: Lightbulb, featureKey: 'roadmap' },
    { name: t('components.navigation.items.guide'), href: '/guide', icon: HelpCircle },
];

// Both menus use the same feature and membership rules, without changing the source items.
export function getNavigationItems(getFeatureAccess: (feature: FeatureKey) => FeatureAccess): NavItem[] {
    return items.flatMap(item => {
        if (item.href === '/leaderboard' && !APP_CONFIG.features.leaderboard) return [];
        if (!item.featureKey) return [{ ...item }];
        const access = getFeatureAccess(item.featureKey);
        return access === 'disabled' ? [] : [{ ...item, premiumOnly: access === 'premium_only' }];
    });
}
