interface FormErrorProps {
  message?: string;
  className?: string;
}

/**
 * Компонент для отображения ошибок валидации формы
 * Используется во всех формах приложения для консистентного отображения ошибок
 */
export const FormError = ({ message, className = '' }: FormErrorProps) => {
  if (!message) return null;

  return <p className={`font-inter font-medium text-danger text-xs ${className}`}>{message}</p>;
};
