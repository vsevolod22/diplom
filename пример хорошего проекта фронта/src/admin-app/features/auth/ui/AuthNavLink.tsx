interface AuthNavLinkProps {
  text: string;
  linkText: string;
  onClick: () => void;
}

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
