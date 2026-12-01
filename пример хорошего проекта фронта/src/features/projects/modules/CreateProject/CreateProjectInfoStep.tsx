import type { ProjectInfoFormValues } from '../../model/form/project-info-form.control';
import { ProjectInfoForm } from './ProjectInfoForm';

interface CreateProjectInfoStepProps {
  projectInfo: ProjectInfoFormValues | null;
  onNext: (data: ProjectInfoFormValues) => void;
}

export const CreateProjectInfoStep = ({ projectInfo, onNext }: CreateProjectInfoStepProps) => {
  return <ProjectInfoForm isDialog={true} initialValues={projectInfo} onNext={onNext} />;
};
