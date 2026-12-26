import {
  ArrowRight,
  ChevronDown,
  LockKeyhole,
  LogOut,
  MonitorSmartphone,
  ScanLine,
  Settings2,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AccountBudgetPanel } from '@/features/auth/ui/AccountBudgetPanel/AccountBudgetPanel';
import { ChatConsentPanel } from '@/features/auth/ui/ChatConsentPanel/ChatConsentPanel';
import {
  ReportPreferencesPanel,
  ReportPreferencesPreview,
} from '@/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel';
import type { DemoUser } from '@/shared/api/auth/demoAuth';
import { Button } from '@/shared/ui/actions/Button';
import { ButtonLink } from '@/shared/ui/actions/ButtonLink';
import type { useAccountReports } from '../../useAccountReports';
import type { useAccountSecurity } from '../../useAccountSecurity';
import type { useAccountView } from '../../useAccountView';
import type { PendingAccountAction } from '../../useAuthOperation';
import { AccountSecurityForm } from '../AccountSecurityForm/AccountSecurityForm';

type Props = {
  user: DemoUser;
  sessionKey: string;
  busy: boolean;
  pendingAction: PendingAccountAction;
  budgetDetails: ReturnType<typeof useAccountView>['budgetDetails'];
  security: ReturnType<typeof useAccountSecurity>;
  reports: ReturnType<typeof useAccountReports>;
  onLogout: () => void;
};

function AccountOverview({
  user,
  sessionKey,
  budgetDetails,
}: Pick<Props, 'user' | 'sessionKey' | 'budgetDetails'>) {
  return (
    <div className="demo-auth__overview">
      <section className="demo-auth__panel demo-auth__identity" aria-labelledby="account-identity-title">
        <div className="demo-auth__identity-copy">
          <span className="demo-auth__avatar" aria-hidden="true">
            <UserRound size={28} />
          </span>
          <div>
            <h2 id="account-identity-title">Email</h2>
            <p className="demo-auth__email">{user.email}</p>
          </div>
        </div>
        <div className="demo-auth__scan-actions">
          <ButtonLink variant="account-primary" to="/scans/new">
            <ScanLine size={19} aria-hidden="true" /> Проверить образ{' '}
            <ArrowRight size={18} aria-hidden="true" />
          </ButtonLink>
        </div>
      </section>
      <AccountBudgetPanel key={sessionKey} subject={user.id} detailsRef={budgetDetails} />
    </div>
  );
}

function AccountReports({
  subject,
  busy,
  loggingOut,
  reports,
}: {
  subject: string;
  busy: boolean;
  loggingOut: boolean;
  reports: Props['reports'];
}) {
  return (
    <section
      className="demo-auth__panel demo-auth__settings"
      aria-labelledby="account-preferences-title"
      onClickCapture={reports.guardClick}
    >
      <div className="demo-auth__section-heading">
        <span className="demo-auth__section-icon" aria-hidden="true">
          <Settings2 size={21} />
        </span>
        <h2 id="account-preferences-title">Отчёты</h2>
      </div>

      <details className="demo-auth__preferences" key={subject} open={reports.open}>
        <summary id="account-report-preferences" className="demo-auth__disclosure" onClick={reports.toggle}>
          <Settings2 size={21} aria-hidden="true" />
          <span>
            <span className="demo-auth__disclosure-title">Настройки отчётов</span>
            {!reports.open && reports.preferences.suspension.current !== 'stale' ? (
              <ReportPreferencesPreview />
            ) : null}
          </span>
          <ChevronDown className="demo-auth__chevron" size={20} aria-hidden="true" />
        </summary>
        {!loggingOut ? (
          <ReportPreferencesPanel
            key={subject}
            subject={subject}
            visible={reports.open}
            disabled={busy}
            {...reports.preferences}
          />
        ) : null}
      </details>
      <ChatConsentPanel subject={subject} disabled={busy} {...reports.chat} />
    </section>
  );
}

function LogoutSection({
  busy,
  loggingOut,
  onLogout,
}: {
  busy: boolean;
  loggingOut: boolean;
  onLogout: () => void;
}) {
  return (
    <section className="demo-auth__panel demo-auth__session" aria-labelledby="account-session-title">
      <div className="demo-auth__section-heading">
        <span className="demo-auth__section-icon" aria-hidden="true">
          <MonitorSmartphone size={21} />
        </span>
        <h2 id="account-session-title">Сеанс</h2>
      </div>
      <div className="demo-auth__logout">
        <Button
          variant="account-secondary"
          type="button"
          aria-describedby="account-logout-effect"
          onClick={onLogout}
          disabled={busy}
        >
          <LogOut size={17} aria-hidden="true" /> {loggingOut ? 'Выходим…' : 'Выйти из аккаунта'}
        </Button>
        <details className="demo-auth__action-help">
          <summary>Выход с этого устройства</summary>
          <p id="account-logout-effect">На других устройствах вход сохранится.</p>
        </details>
      </div>
    </section>
  );
}

export function PrivateAccount({
  user,
  sessionKey,
  busy,
  pendingAction,
  budgetDetails,
  security,
  reports,
  onLogout,
}: Props) {
  const loggingOut = pendingAction === 'logout';

  return (
    <>
      <AccountOverview user={user} sessionKey={sessionKey} budgetDetails={budgetDetails} />
      <div className="demo-auth__account-layout">
        <section
          className="demo-auth__panel demo-auth__account-settings"
          aria-labelledby="account-settings-title"
        >
          <div className="demo-auth__section-heading">
            <span className="demo-auth__section-icon" aria-hidden="true">
              <LockKeyhole size={21} />
            </span>
            <h2 id="account-settings-title">Безопасность</h2>
          </div>
          <AccountSecurityForm key={user.id} disabled={busy} pendingAction={pendingAction} {...security} />
        </section>
        <AccountReports subject={user.id} busy={busy} loggingOut={loggingOut} reports={reports} />
      </div>
      <LogoutSection busy={busy} loggingOut={loggingOut} onLogout={onLogout} />
      <Link className="demo-auth__text-link demo-auth__account-demo" to="/demo/scans">
        Открыть демо
      </Link>
    </>
  );
}
