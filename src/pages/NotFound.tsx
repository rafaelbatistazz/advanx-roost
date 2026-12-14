import { Link } from 'react-router-dom';
import { t } from '@/i18n';

export default function NotFound() {
    return (
        <main className="min-h-screen grid place-items-center p-6 bg-surface-50 dark:bg-surface-950">
            <div className="text-center">
                <p className="text-sm font-semibold text-primary-600">404</p>
                <h1 className="mt-2 text-3xl font-bold text-surface-900 dark:text-white">{t('pages.NotFound.pageNotFound')}</h1>
                <p className="mt-3 text-surface-500">{t('pages.NotFound.pageMayHaveMovedNo')}</p>
                <Link to="/" className="btn-primary inline-flex mt-6">{t('pages.NotFound.returnHome')}</Link>
            </div>
        </main>
    );
}
