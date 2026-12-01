interface AuthNavLinkProps {
  text: string;
  linkText: string;
  onClick: () => void;
}

/**
 * Показывает текстовую ссылку для перехода между auth-формами.
 * @param text Статический поясняющий текст перед ссылкой.
 * @param linkText Текст кнопки перехода.
 * @param onClick Коллбек перехода на другой auth-экран.
 * @returns Строку навигации между auth-сценариями.
 */
export const AuthNavLink = ({ text, linkText, onClick }: AuthNavLinkProps) => {
  return (
    <div className="flex items-start gap-2">
      <span className="font-inter font-normal text-base text-text-secondary leading-snug">{text}</span>
      <button
        type="button"
        onClick={onClick}
        className="cursor-pointer font-inter font-normal text-base text-primary leading-snug hover:underline"
      >
        {linkText}
      </button>
    </div>
  );
};
