import { useTranslation } from 'react-i18next';

import { useVersionCheck } from '@/shared/hooks/useVersionCheck';

/** Rendered by Settings for the "about" tab: our own name, version and license. */
export default function AboutTab() {
  const { t } = useTranslation('settings');
  const { currentVersion } = useVersionCheck();

  return (
    <div className="space-y-6">
      {/* Logo + name + version */}
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-primary/90 shadow-sm">
          <img src="/cc-icon.png" alt="" className="h-7 w-7 rounded-lg" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold text-foreground">CC 桌面端</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              v{currentVersion || '—'}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">{t('about.tagline')}</p>
        </div>
      </div>

      {/* License */}
      <div className="border-t border-border/50 pt-4">
        <p className="text-xs text-muted-foreground/60">{t('about.licensed')}</p>
      </div>
    </div>
  );
}
