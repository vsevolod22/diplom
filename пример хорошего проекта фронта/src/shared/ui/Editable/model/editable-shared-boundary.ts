import { VisuallyHiddenInput } from '@/shared/ui/VisuallyHiddenInput/VisuallyHiddenInput';
import { cn } from '@/shared/utils';
import { useComposedRefs } from '@/shared/utils/composeRefs/composeRefs';

export const resolveEditableClassName = cn;
export const useEditableComposedRefs = useComposedRefs;
export const EditableVisuallyHiddenInput = VisuallyHiddenInput;
