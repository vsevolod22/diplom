import { Button } from '@/shared/ui';
import { ArrowDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const arrowItems = Array.from({ length: 3 });

const NotFoundPageAsync = () => {
  const { t } = useTranslation('not-found');

  return (
    <main className="min-h-screen grid place-content-center bg-background px-4 py-14 text-text-tertiary px-12 py-24">
      <div className="mx-auto mb-30 flex w-full max-w-[1000px] flex-col gap-[50px] xl:gap-[70px]">
        <h2 className="text-pretty font-medium text-3xl uppercase leading-[1.4] block xl:hidden">
          {t('temporary_unavailable')}
        </h2>
        <div className="flex flex-col gap-5 xl:flex-row">
          <h1 className="text-[64px] md:text-[160px] leading-[1.1]">{t('code_title')}</h1>
          <div className="flex flex-col justify-between">
            <h2 className="hidden text-pretty font-medium text-lg md:text-3xl uppercase leading-[1.4] xl:block">
              {t('temporary_unavailable')}
            </h2>
            <div className="flex gap-4 text-text-tertiary">
              {arrowItems.map((_, index) => (
                <ArrowDown key={index} className="size-[48px] md:size-[130px]" strokeWidth={1.6} />
              ))}
            </div>
          </div>
        </div>
        {/* Component: Action */}
        <div className="flex justify-center">
          <Button
            asChild
            className="h-[50px] rounded-[54px] px-5 py-4 font-medium text-base uppercase tracking-wide md:h-[58px] md:text-2xl"
          >
            <Link to="/" aria-label={t('actions.back_home')}>
              {t('actions.back_home')}
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
};

export default NotFoundPageAsync;
