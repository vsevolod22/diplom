import { useParams } from 'react-router-dom';
import { AdminCompanyDetailsFeature } from '../../../features/companies';

const AdminCompanyDetailsPage = () => {
  const { companyId } = useParams();

  return <AdminCompanyDetailsFeature companyId={companyId} />;
};

export default AdminCompanyDetailsPage;
