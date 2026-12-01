import { useCallback, useState } from 'react';
import type { ProjectInfoFormValues } from '../../../model/form/project-info-form.control';
import type { CreateProjectStep } from '../types/create-project-dialog.types';

export const useCreateProjectSteps = () => {
  const [currentStep, setCurrentStep] = useState<CreateProjectStep>('info');
  const [projectInfo, setProjectInfo] = useState<ProjectInfoFormValues | null>(null);

  const handleInfoNext = useCallback((data: ProjectInfoFormValues) => {
    setProjectInfo(data);
    setCurrentStep('members');
  }, []);

  const handleMembersBack = useCallback(() => {
    setCurrentStep('info');
  }, []);

  const handleMembersNext = useCallback(() => {
    setCurrentStep('integrations');
  }, []);

  const handleIntegrationsBack = useCallback(() => {
    setCurrentStep('members');
  }, []);

  const resetStepState = useCallback(() => {
    setCurrentStep('info');
    setProjectInfo(null);
  }, []);

  return {
    currentStep,
    projectInfo,
    handleInfoNext,
    handleMembersBack,
    handleMembersNext,
    handleIntegrationsBack,
    resetStepState,
  };
};
