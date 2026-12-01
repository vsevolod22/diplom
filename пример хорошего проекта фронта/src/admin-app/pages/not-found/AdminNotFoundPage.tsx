import { Button } from '@/shared/ui';
import { Link } from 'react-router-dom';
import { ADMIN_APP_ROUTE_PATHS } from '../../shared/config/route-paths';
import { AdminAppFrame } from '../../shared/ui/AdminAppFrame';

const AdminNotFoundPage = () => {
  return (
    <AdminAppFrame
      title="Страница не найдена"
      description="Такой страницы нет. Вернитесь к обзору или откройте раздел через sidebar."
    >
      <Button asChild variant="outline" size="default" className="w-fit">
        <Link to={ADMIN_APP_ROUTE_PATHS.overview}>Вернуться к обзору</Link>
      </Button>
    </AdminAppFrame>
  );
};

export default AdminNotFoundPage;
