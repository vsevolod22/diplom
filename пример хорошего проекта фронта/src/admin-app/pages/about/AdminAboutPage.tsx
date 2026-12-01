import Logo from '@/assets/icons/logo.svg?react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useState } from 'react';

const aboutTabs = [
  { value: 'purpose', label: 'Зачем панель' },
  { value: 'structure', label: 'Как устроена' },
  { value: 'operations', label: 'Операционная суть' },
] as const;

const AdminAboutPage = () => {
  const [activeTab, setActiveTab] = useState<(typeof aboutTabs)[number]['value']>('purpose');

  return (
    <main className="container mx-auto flex flex-col gap-6 px-5 py-6 lg:px-16 lg:py-19">
      <header className="flex flex-col gap-4 md:gap-7.5">
        <Logo className="size-10 lg:size-22" />
        <h1 className="font-semibold text-3xl leading-tight lg:text-4xl">О нас</h1>
        <p className="text-sm leading-6 text-text-secondary sm:text-base">
          Внутренняя админ-панель AutoBrief — это единый рабочий контур команды продукта, в котором объединены
          ежедневные операционные процессы: обзор состояния платформы, сопровождение компаний, обработка
          обращений и контроль ключевых рабочих сценариев.
        </p>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as (typeof aboutTabs)[number]['value'])}
      >
        <div className="flex flex-col gap-4 lg:gap-3">
          <TabsList className="flex gap-1 rounded-xl bg-fill-secondary p-1.25 light:bg-white">
            {aboutTabs.map((tab) => (
              <TabsTrigger
                key={tab.value}
                id={`admin-about-${tab.value}-tab`}
                value={tab.value}
                className={cn(
                  'rounded-lg px-4 py-1 text-text-secondary data-[state=active]:bg-fill-tertiary data-[state=active]:text-text-quaternary',
                  'border-none data-[state=active]:border-none dark:data-[state=active]:font-medium',
                )}
              >
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="purpose" id="admin-about-purpose-panel" className="mt-6 space-y-4">
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            Ключевая цель панели — убрать разрозненность данных и сценариев. Команда не должна искать метрики
            в одном сервисе, карточки компаний в другом, а обращения в третьем. Всё критичное для повседневной
            работы должно быть собрано в одной точке входа.
          </p>
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            При этом панель не заменяет всю инфраструктуру и не претендует на роль ERP. Это прикладной
            operational инструмент: быстро понять состояние платформы, перейти в нужный контекст компании и
            выполнить действия без лишних переходов.
          </p>
        </TabsContent>

        <TabsContent value="structure" id="admin-about-structure-panel" className="mt-6 space-y-4">
          <h2 className="font-semibold text-base text-text-quaternary">Приветственная страница</h2>
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            Дает краткий обзор по платформе и служит стартовой точкой для оператора.
          </p>
          <h2 className="font-semibold text-base text-text-quaternary">Компании</h2>
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            Центральный рабочий раздел: реестр компаний, карточка компании, управление участниками, аналитика
            и операционные действия.
          </p>
          <h2 className="font-semibold text-base text-text-quaternary">Поддержка</h2>
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            Единая очередь пользовательских обращений с детализацией, историей статусов и рабочими действиями.
          </p>
        </TabsContent>

        <TabsContent value="operations" id="admin-about-operations-panel" className="mt-6 space-y-4">
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            Панель проектируется как связанная система сценариев, а не набор независимых экранов. Переход от
            общего обзора к конкретной компании, от компании к обращениям и далее к технической аналитике
            должен быть прямым и предсказуемым.
          </p>
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            Создание компании рассматривается как старт жизненного цикла клиента. Управление участниками — как
            онбординг-процесс с проверками и статусами. Работа с обращениями — как контроль качества сервиса.
          </p>
          <p className="text-sm leading-6 text-text-secondary sm:text-base">
            В результате `admin-app` должен оставаться компактным, но полнофункциональным operational-центром
            для команды AutoBrief: быстрое понимание контекста, меньше ручной рутины и единая точка
            управления.
          </p>
        </TabsContent>
      </Tabs>
    </main>
  );
};

export default AdminAboutPage;
