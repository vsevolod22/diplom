import { Button } from '@/shared/ui';
import { ArrowDown } from 'lucide-react';
import { Link } from 'react-router-dom';

const ARROW_ITEMS = Array.from({ length: 3 });

const ErrorPageAsync = () => {
  return (
    <main className="grid min-h-screen place-content-center bg-background px-12 py-24 text-text-tertiary">
      <div className="mx-auto mb-30 flex w-full max-w-[1000px] flex-col gap-[50px] xl:gap-[70px]">
        <h2 className="block text-pretty text-3xl font-medium leading-[1.4] uppercase xl:hidden">
          Something went wrong :(
        </h2>
        <div className="flex flex-col gap-5 xl:flex-row">
          <h1 className="text-[64px] leading-[1.1] md:text-[160px]">500 ERROR</h1>
          <div className="flex flex-col justify-between">
            <h2 className="hidden text-pretty text-lg font-medium leading-[1.4] uppercase md:text-3xl xl:block">
              Something went wrong :(
            </h2>
            <div className="flex gap-4 text-text-tertiary">
              {ARROW_ITEMS.map((_, index) => (
                <ArrowDown key={index} className="size-[48px] md:size-[130px]" strokeWidth={1.6} />
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-center">
          <Button
            asChild
            className="h-[50px] rounded-[54px] px-5 py-4 text-base font-medium uppercase tracking-wide md:h-[58px] md:text-2xl"
          >
            <Link to="/" aria-label="Back to home">
              Back to home
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
};

export default ErrorPageAsync;
