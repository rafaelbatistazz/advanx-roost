import { useEffect, useState } from 'react';
import { APP_CONFIG } from '@/config/app';
import {
    BookOpen,
    Home,
    Users,
    MessageSquare,
    Calendar,
    Trophy,
    Settings,
    Bell,
    PenSquare,
    ChevronRight,
    CheckCircle,
    Sparkles,
    ZoomIn,
    X,
} from 'lucide-react';
import { t } from '@/i18n';

// Step type with optional screenshot
interface GuideStep {
    title: string;
    description: string;
    tips: string[];
    screenshot?: {
        src: string;
        alt: string;
    };
}

interface GuideSection {
    id: string;
    title: string;
    icon: typeof Home;
    description: string;
    steps: GuideStep[];
}

// Guide section data with screenshots embedded in relevant steps
const guideSections: GuideSection[] = [
    {
        id: 'getting-started',
        title: t('pages.Guide.gettingStarted'),
        icon: Sparkles,
        description: t('pages.Guide.learnBasicsNavigatingUsingPlatform'),
        steps: [
            {
                title: t('pages.Guide.setUpProfile'),
                description: t('pages.Guide.afterSigningClickAvatarTop'),
                tips: [t('pages.Guide.tipPhoto'), t('pages.Guide.tipBio'), t('pages.Guide.tipLocation')],
                screenshot: { src: '/guide-screenshots/settings.png', alt: t('pages.Guide.altProfileSettings') },
            },
            {
                title: t('pages.Guide.exploreHomeFeed'),
                description: t('pages.Guide.homeFeedShowsAllCommunity'),
                tips: [t('pages.Guide.tipCategoryFilters'), t('pages.Guide.tipSidebarContributors'), t('pages.Guide.tipAvatars')],
                screenshot: { src: '/guide-screenshots/home-feed.png', alt: t('pages.Guide.altHomeFeed') },
            },
            {
                title: t('pages.Guide.joinClassrooms'),
                description: t('pages.Guide.classroomsSpecializedGroupsFocusedSpecific'),
                tips: [t('pages.Guide.tipClassroomFeed'), t('pages.Guide.tipClassroomApproval'), t('pages.Guide.tipLeaveClassroom')],
                screenshot: { src: '/guide-screenshots/classrooms.png', alt: t('pages.Guide.altClassrooms') },
            },
        ],
    },
    {
        id: 'creating-posts',
        title: t('pages.Guide.creatingPosts'),
        icon: PenSquare,
        description: t('pages.Guide.shareThoughtsQuestionsAchievementsCommunity'),
        steps: [
            {
                title: t('pages.Guide.startNewPost'),
                description: t('pages.Guide.clickCreatePostButtonPost'),
                tips: [t('pages.Guide.tipCategory'), t('pages.Guide.tipTitles'), t('pages.Guide.tipWhereToPost')],
                screenshot: { src: '/guide-screenshots/home-feed.png', alt: t('pages.Guide.altPostComposer') },
            },
            {
                title: t('pages.Guide.addRichContent'),
                description: t('pages.Guide.useRichTextEditorFormat'),
                tips: [t('pages.Guide.tipDragImages'), t('pages.Guide.tipEmbeds'), t('pages.Guide.tipCodeBlocks')],
            },
            {
                title: t('pages.Guide.engageComments'),
                description: t('pages.Guide.afterPostingStayEngagedResponding'),
                tips: [t('pages.Guide.tipReply'), t('pages.Guide.tipMentions'), t('pages.Guide.tipPin')],
            },
        ],
    },
    {
        id: 'messaging',
        title: t('pages.Guide.directMessaging'),
        icon: MessageSquare,
        description: t('pages.Guide.connectPrivatelyOtherCommunityMembers'),
        steps: [
            {
                title: t('pages.Guide.startConversation'),
                description: t('pages.Guide.clickMessagesIconNavigationBar'),
                tips: [t('pages.Guide.tipRecentConversations'), t('pages.Guide.tipUnreadBadge'), t('pages.Guide.tipSendFiles')],
                screenshot: { src: '/guide-screenshots/messages.png', alt: t('pages.Guide.altMessages') },
            },
            {
                title: t('pages.Guide.messageFeatures'),
                description: t('pages.Guide.messagesSupportRealTimeDelivery'),
                tips: [t('pages.Guide.tipReadReceipts'), t('pages.Guide.tipEnter'), t('pages.Guide.tipAttach')],
            },
        ],
    },
    {
        id: 'events-calendar',
        title: t('pages.Guide.eventsCalendar'),
        icon: Calendar,
        description: t('pages.Guide.discoverParticipateCommunityEvents'),
        steps: [
            {
                title: t('pages.Guide.browseEvents'),
                description: t('pages.Guide.accessCalendarFromNavigationBar'),
                tips: [t('pages.Guide.tipClickDate'), t('pages.Guide.tipFilterClassroom'), t('pages.Guide.tipUpcomingSidebar')],
                screenshot: { src: '/guide-screenshots/calendar.png', alt: t('pages.Guide.altCalendar') },
            },
            {
                title: t('pages.Guide.rsvpEvents'),
                description: t('pages.Guide.clickEventSeeItsDetails'),
                tips: [t('pages.Guide.tipReminders'), t('pages.Guide.tipAttendees'), t('pages.Guide.tipPersonalCalendar')],
            },
            {
                title: t('pages.Guide.createEventsModerators'),
                description: t('pages.Guide.ifReClassroomModeratorAdmin'),
                tips: [t('pages.Guide.tipEventTitles'), t('pages.Guide.tipEventDetails'), t('pages.Guide.tipRecurring')],
            },
        ],
    },
    {
        id: 'leaderboard',
        title: t('pages.Guide.leaderboardPoints'),
        icon: Trophy,
        description: t('pages.Guide.trackContributionsCompeteOtherMembers'),
        steps: [
            {
                title: t('pages.Guide.earningPoints'),
                description: t('pages.Guide.earnPointsVariousActivitiesCommunity'),
                tips: [t('pages.Guide.tipPointsPosts'), t('pages.Guide.tipPointsComments'), t('pages.Guide.tipPointsReactions'), t('pages.Guide.tipPointsEvents')],
            },
            {
                title: t('pages.Guide.climbingLeaderboard'),
                description: t('pages.Guide.leaderboardShowsTopContributorsPast'),
                tips: [t('pages.Guide.tipRankProfile'), t('pages.Guide.tipFullLeaderboard'), t('pages.Guide.tipClassroomLeaderboard')],
                screenshot: { src: '/guide-screenshots/leaderboard.png', alt: t('pages.Guide.altLeaderboard') },
            },
        ],
    },
    {
        id: 'notifications',
        title: t('pages.Guide.notifications'),
        icon: Bell,
        description: t('pages.Guide.stayUpdatedActivityMatters'),
        steps: [
            {
                title: t('pages.Guide.notificationTypes'),
                description: t('pages.Guide.llReceiveNotificationsVariousActivities'),
                tips: [t('pages.Guide.tipBell'), t('pages.Guide.tipRedBadge'), t('pages.Guide.tipGoToContent')],
            },
            {
                title: t('pages.Guide.managingNotifications'),
                description: t('pages.Guide.markNotificationsAsReadIndividually'),
                tips: [t('pages.Guide.tipMarkRead'), t('pages.Guide.tipMarkAllRead'), t('pages.Guide.tipPreferences')],
                screenshot: { src: '/guide-screenshots/settings.png', alt: t('pages.Guide.altNotificationSettings') },
            },
        ],
    },
    {
        id: 'members',
        title: t('pages.Guide.memberDirectory'),
        icon: Users,
        description: t('pages.Guide.discoverConnectCommunityMembers'),
        steps: [
            {
                title: t('pages.Guide.browseMembers'),
                description: t('pages.Guide.accessMembersDirectoryFromNavigation'),
                tips: [t('pages.Guide.tipGreenDot'), t('pages.Guide.tipSearchMembers'), t('pages.Guide.tipFilterOnline')],
                screenshot: { src: '/guide-screenshots/members.png', alt: t('pages.Guide.altMembers') },
            },
            {
                title: t('pages.Guide.memberProfiles'),
                description: t('pages.Guide.clickAnyMemberViewTheir'),
                tips: [t('pages.Guide.tipRecentPosts'), t('pages.Guide.tipPointsRank'), t('pages.Guide.tipQuickMessage')],
                screenshot: { src: '/guide-screenshots/profile.png', alt: t('pages.Guide.altMemberProfile') },
            },
        ],
    },
];

// Feature card component
function FeatureCard({ icon: Icon, title, description }: { icon: typeof Home; title: string; description: string }) {
    return (
        <div className="bg-white dark:bg-surface-800 rounded-xl p-6 border border-surface-200 dark:border-surface-700 hover:border-primary-300 dark:hover:border-primary-700 transition-colors">
            <div className="w-12 h-12 bg-primary-100 dark:bg-primary-900/30 rounded-xl flex items-center justify-center mb-4">
                <Icon className="w-6 h-6 text-primary-600 dark:text-primary-400" />
            </div>
            <h3 className="font-semibold text-surface-900 dark:text-surface-100 mb-2">{title}</h3>
            <p className="text-sm text-surface-600 dark:text-surface-400">{description}</p>
        </div>
    );
}

// Screenshot lightbox state manager
function useScreenshotLightbox() {
    const [selectedImage, setSelectedImage] = useState<string | null>(null);
    return { selectedImage, setSelectedImage };
}

// Inline screenshot component
function InlineScreenshot({
    screenshot,
    onZoom
}: {
    screenshot: { src: string; alt: string };
    onZoom: (src: string) => void;
}) {
    return (
        <button
            onClick={() => onZoom(screenshot.src)}
            className="group relative w-full mt-4 rounded-xl overflow-hidden border border-surface-200 dark:border-surface-700 hover:border-primary-300 dark:hover:border-primary-600 transition-all hover:shadow-lg"
        >
            <img
                src={screenshot.src}
                alt={screenshot.alt}
                className="w-full h-auto"
                loading="lazy"
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                <div className="opacity-0 group-hover:opacity-100 transition-opacity bg-white dark:bg-surface-800 rounded-full p-3 shadow-lg">
                    <ZoomIn className="w-5 h-5 text-surface-700 dark:text-surface-300" />
                </div>
            </div>
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-3">
                <p className="text-white text-sm font-medium">{screenshot.alt}</p>
            </div>
        </button>
    );
}

// Step card component with integrated screenshot
function StepCard({
    step,
    index,
    onZoom
}: {
    step: GuideStep;
    index: number;
    onZoom: (src: string) => void;
}) {
    return (
        <div className="bg-surface-50 dark:bg-surface-800/50 rounded-xl p-6 border border-surface-200 dark:border-surface-700">
            <div className="flex items-start gap-4">
                <div className="w-8 h-8 bg-primary-700 rounded-full flex items-center justify-center flex-shrink-0">
                    <span className="text-white font-semibold text-sm">{index + 1}</span>
                </div>
                <div className="flex-1">
                    <h4 className="font-semibold text-surface-900 dark:text-surface-100 mb-2">{step.title}</h4>
                    <p className="text-surface-600 dark:text-surface-400 text-sm mb-4">{step.description}</p>
                    <div className="space-y-2">
                        {step.tips.map((tip, tipIndex) => (
                            <div key={tipIndex} className="flex items-start gap-2">
                                <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                                <span className="text-sm text-surface-600 dark:text-surface-400">{tip}</span>
                            </div>
                        ))}
                    </div>

                    {/* Inline screenshot for this step */}
                    {step.screenshot && (
                        <InlineScreenshot screenshot={step.screenshot} onZoom={onZoom} />
                    )}
                </div>
            </div>
        </div>
    );
}

// Lightbox component
function Lightbox({
    selectedImage,
    onClose
}: {
    selectedImage: string | null;
    onClose: () => void;
}) {
    useEffect(() => {
        if (!selectedImage) return;
        const closeWithEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', closeWithEscape);
        return () => document.removeEventListener('keydown', closeWithEscape);
    }, [selectedImage, onClose]);
    if (!selectedImage) return null;

    return (
        <div
            className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
            onClick={onClose}
        >
            <button
                onClick={onClose}
                aria-label={t('pages.Guide.closeScreenshotPreview')}
                className="absolute top-4 right-4 p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors"
            >
                <X className="w-6 h-6 text-white" />
            </button>
            <img
                src={selectedImage}
                alt={t('pages.Guide.screenshotPreview')}
                className="max-w-full max-h-[90vh] rounded-lg shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            />
        </div>
    );
}

// Navigation sidebar for guide sections
function GuideSidebar({
    sections,
    activeSection,
    onSectionClick
}: {
    sections: GuideSection[];
    activeSection: string;
    onSectionClick: (id: string) => void;
}) {
    return (
        <nav className="space-y-1">
            {sections.map((section) => {
                const Icon = section.icon;
                const isActive = activeSection === section.id;
                return (
                    <button
                        key={section.id}
                        onClick={() => onSectionClick(section.id)}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-left transition-colors ${
                            isActive
                                ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400'
                                : 'hover:bg-surface-100 dark:hover:bg-surface-800 text-surface-700 dark:text-surface-300'
                        }`}
                    >
                        <Icon className={`w-5 h-5 ${isActive ? 'text-primary-600 dark:text-primary-400' : 'text-surface-400'}`} />
                        <span className="font-medium">{section.title}</span>
                        <ChevronRight className={`w-4 h-4 ml-auto transition-transform ${isActive ? 'rotate-90' : ''}`} />
                    </button>
                );
            })}
        </nav>
    );
}

export default function Guide() {
    const [activeSection, setActiveSection] = useState('getting-started');
    const { selectedImage, setSelectedImage } = useScreenshotLightbox();

    const currentSection = guideSections.find((s) => s.id === activeSection) || guideSections[0];
    const Icon = currentSection.icon;

    const scrollToSection = (id: string) => {
        setActiveSection(id);
        // Scroll to top of content on mobile
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {/* Header */}
            <div className="text-center mb-12">
                <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-100 dark:bg-primary-900/30 rounded-2xl mb-4">
                    <BookOpen className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                </div>
                <h1 className="text-3xl font-bold text-surface-900 dark:text-surface-100 mb-3">
                    {t('pages.Guide.platformGuide')}
                </h1>
                <p className="text-lg text-surface-600 dark:text-surface-400 max-w-2xl mx-auto">
                    {t('pages.Guide.everythingNeedKnowGetMost', { name: APP_CONFIG.name })}
                </p>
            </div>

            {/* Quick Features Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-12">
                <FeatureCard
                    icon={Home}
                    title={t('pages.Guide.communityFeed')}
                    description={t('pages.Guide.shareDiscoverPostsFromMembers')}
                />
                <FeatureCard
                    icon={Users}
                    title={t('pages.Guide.classrooms')}
                    description={t('pages.Guide.joinTopicFocusedGroups')}
                />
                <FeatureCard
                    icon={MessageSquare}
                    title={t('pages.Guide.directMessages')}
                    description={t('pages.Guide.privateConversationsMembers')}
                />
                <FeatureCard
                    icon={Calendar}
                    title={t('pages.Guide.events')}
                    description={t('pages.Guide.discoverJoinCommunityEvents')}
                />
            </div>

            {/* Main Content with Sidebar */}
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
                {/* Sidebar Navigation */}
                <div className="lg:col-span-1">
                    <div className="sticky top-24">
                        <h2 className="text-sm font-semibold text-surface-500 dark:text-surface-400 uppercase tracking-wider mb-4 px-4">
                            {t('pages.Guide.guideSections')}
                        </h2>
                        <GuideSidebar
                            sections={guideSections}
                            activeSection={activeSection}
                            onSectionClick={scrollToSection}
                        />
                    </div>
                </div>

                {/* Main Content Area */}
                <div className="lg:col-span-3">
                    <div className="bg-white dark:bg-surface-900 rounded-2xl border border-surface-200 dark:border-surface-700 overflow-hidden">
                        {/* Section Header */}
                        <div className="bg-gradient-to-r from-primary-500 to-primary-600 p-8 text-white">
                            <div className="flex items-center gap-4">
                                <div className="w-14 h-14 bg-white/20 rounded-xl flex items-center justify-center">
                                    <Icon className="w-7 h-7" />
                                </div>
                                <div>
                                    <h2 className="text-2xl font-bold">{currentSection.title}</h2>
                                    <p className="text-primary-100 mt-1">{currentSection.description}</p>
                                </div>
                            </div>
                        </div>

                        {/* Steps with inline screenshots */}
                        <div className="p-8 space-y-6">
                            {currentSection.steps.map((step, index) => (
                                <StepCard
                                    key={index}
                                    step={step}
                                    index={index}
                                    onZoom={setSelectedImage}
                                />
                            ))}
                        </div>

                        {/* Navigation Footer */}
                        <div className="border-t border-surface-200 dark:border-surface-700 p-6 flex justify-between">
                            {guideSections.findIndex((s) => s.id === activeSection) > 0 ? (
                                <button
                                    onClick={() => {
                                        const currentIndex = guideSections.findIndex((s) => s.id === activeSection);
                                        if (currentIndex > 0) {
                                            scrollToSection(guideSections[currentIndex - 1].id);
                                        }
                                    }}
                                    className="flex items-center gap-2 text-surface-600 dark:text-surface-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                                >
                                    <ChevronRight className="w-4 h-4 rotate-180" />
                                    {t('pages.Guide.previousSection')}
                                </button>
                            ) : (
                                <div />
                            )}
                            {guideSections.findIndex((s) => s.id === activeSection) < guideSections.length - 1 ? (
                                <button
                                    onClick={() => {
                                        const currentIndex = guideSections.findIndex((s) => s.id === activeSection);
                                        if (currentIndex < guideSections.length - 1) {
                                            scrollToSection(guideSections[currentIndex + 1].id);
                                        }
                                    }}
                                    className="flex items-center gap-2 text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 transition-colors font-medium"
                                >
                                    {t('pages.Guide.nextSection')}
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            ) : (
                                <div />
                            )}
                        </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="mt-8 bg-gradient-to-r from-surface-100 to-surface-50 dark:from-surface-800 dark:to-surface-900 rounded-2xl p-8 border border-surface-200 dark:border-surface-700">
                        <h3 className="text-lg font-semibold text-surface-900 dark:text-surface-100 mb-4">
                            {t('pages.Guide.quickActions')}
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <a
                                href="/"
                                className="flex items-center gap-3 p-4 bg-white dark:bg-surface-800 rounded-xl border border-surface-200 dark:border-surface-700 hover:border-primary-300 dark:hover:border-primary-700 transition-colors"
                            >
                                <Home className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                <span className="font-medium text-surface-900 dark:text-surface-100">{t('pages.Guide.goFeed')}</span>
                            </a>
                            <a
                                href="/classrooms"
                                className="flex items-center gap-3 p-4 bg-white dark:bg-surface-800 rounded-xl border border-surface-200 dark:border-surface-700 hover:border-primary-300 dark:hover:border-primary-700 transition-colors"
                            >
                                <Users className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                <span className="font-medium text-surface-900 dark:text-surface-100">{t('pages.Guide.browseClassrooms')}</span>
                            </a>
                            <a
                                href="/settings"
                                className="flex items-center gap-3 p-4 bg-white dark:bg-surface-800 rounded-xl border border-surface-200 dark:border-surface-700 hover:border-primary-300 dark:hover:border-primary-700 transition-colors"
                            >
                                <Settings className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                <span className="font-medium text-surface-900 dark:text-surface-100">{t('pages.Guide.editSettings')}</span>
                            </a>
                        </div>
                    </div>

                    {/* Need Help */}
                    <div className="mt-6 text-center">
                        <p className="text-surface-500 dark:text-surface-400">
                            {t('pages.Guide.stillHaveQuestions')}{' '}
                            <a href="/messages" className="text-primary-600 dark:text-primary-400 hover:underline">
                                {t('pages.Guide.sendUsMessage')}
                            </a>{' '}
                            {t('pages.Guide.weLlHappyHelp')}
                        </p>
                    </div>
                </div>
            </div>

            {/* Lightbox for zoomed screenshots */}
            <Lightbox selectedImage={selectedImage} onClose={() => setSelectedImage(null)} />
        </div>
    );
}
